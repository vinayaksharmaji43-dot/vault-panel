/**
 * Server-Side Nobelots / FamPay Payment Gateway v3.0.0 Integration
 * Pure TypeScript (no DOM/browser/Firebase-client dependencies).
 * Safe for Node.js (server.mjs) and Cloudflare Workers (src/worker/index.ts).
 *
 * SECURITY:
 * - FAMPAY_API_KEY must NEVER be sent to or embedded in client-side code.
 * - Wallet crediting is strictly server-verified and idempotent per UTR / transaction ID.
 */

export interface FamPayEnv {
  fampayApiUrl?: string;
  fampayApiKey?: string;
  supabaseUrl?: string;
  supabaseKey?: string;
  vapidPublicKey?: string;
  vapidPrivateKey?: string;
  vapidSubject?: string;
}

import { emitAdminNotification } from './adminNotificationEngine.ts';
import {
  creditApiWalletFromVerifiedPayment,
  recordPendingApiWalletRecharge,
} from './apiProviderEngine.ts';

export interface PaymentGatewaySettings {
  addFundsEnabled: boolean;
  minDepositAmount: number;
  maxDepositAmount: number;
  gatewayName: string;
  updatedAt?: string;
}

export interface PaymentLedgerRecord {
  id: string;
  userId: string;
  userEmail?: string;
  amount: number;
  currency: string;
  gatewayOrderId: string;
  gatewayPaymentId?: string;
  gatewayType: 'qr' | 'invoice' | 'binance_pay' | 'binance_usdt';
  upiUri?: string;
  paymentUrl?: string;
  status: 'Pending' | 'Success' | 'Failed';
  walletScope?: 'user' | 'api';
  failureReason?: string;
  webhookProcessed: boolean;
  paidAt?: string;
  verifiedAt?: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupabaseWalletRow {
  user_id: string;
  available_balance: number;
  total_deposits: number;
  total_spending: number;
  currency: string;
  updated_at: string;
}

const DEFAULT_FAMPAY_URL = 'https://famapp.nobelots.cv';
const PAYMENT_SETTINGS_KEY = 'payment_settings';
const PAYMENT_LEDGER_KEY = 'payment_gateway_ledger';
const MAX_LEDGER_RECORDS = 1000;

export const DEFAULT_PAYMENT_SETTINGS: PaymentGatewaySettings = {
  addFundsEnabled: true,
  minDepositAmount: 50,
  maxDepositAmount: 50000,
  gatewayName: 'FamPay Instant UPI (Nobelots v3)',
};

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function getBaseUrl(env: FamPayEnv): string {
  return (env.fampayApiUrl || DEFAULT_FAMPAY_URL).replace(/\/+$/, '');
}

async function supabaseRest(
  env: FamPayEnv,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  if (!env.supabaseUrl || !env.supabaseKey) {
    throw new Error('Supabase credentials are not configured on the server.');
  }
  const baseUrl = env.supabaseUrl.replace(/\/+$/, '');
  const headers = new Headers(init.headers || {});
  headers.set('apikey', env.supabaseKey);
  if (!env.supabaseKey.startsWith('sb_')) {
    headers.set('Authorization', `Bearer ${env.supabaseKey}`);
  }
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  return fetch(`${baseUrl}/rest/v1/${path}`, {
    ...init,
    headers,
  });
}

export async function readAdminSetting<T>(env: FamPayEnv, key: string): Promise<T | null> {
  if (!env.supabaseUrl || !env.supabaseKey) return null;
  const res = await supabaseRest(
    env,
    `admin_settings?key=eq.${encodeURIComponent(key)}&select=value`
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as Array<{ value?: T }>;
  return rows?.[0]?.value ?? null;
}

export async function writeAdminSetting(env: FamPayEnv, key: string, value: unknown): Promise<void> {
  if (!env.supabaseUrl || !env.supabaseKey) return;
  const res = await supabaseRest(env, 'admin_settings?on_conflict=key', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([
      {
        key,
        value,
        updated_at: new Date().toISOString(),
      },
    ]),
  });
  if (!res.ok) {
    const msg = await res.text();
    throw new Error(`Failed saving ${key} to Supabase: ${msg}`);
  }
}

export async function getPaymentSettings(env: FamPayEnv): Promise<PaymentGatewaySettings> {
  try {
    const saved = await readAdminSetting<Partial<PaymentGatewaySettings>>(
      env,
      PAYMENT_SETTINGS_KEY
    );
    if (saved) {
      return {
        addFundsEnabled: saved.addFundsEnabled ?? true,
        minDepositAmount: Math.max(1, Number(saved.minDepositAmount ?? 50)),
        maxDepositAmount: Math.min(100000, Math.max(1, Number(saved.maxDepositAmount ?? 50000))),
        gatewayName: saved.gatewayName || DEFAULT_PAYMENT_SETTINGS.gatewayName,
        updatedAt: saved.updatedAt,
      };
    }
  } catch {
    // Fall back to defaults cleanly
  }
  return { ...DEFAULT_PAYMENT_SETTINGS };
}

export async function savePaymentSettings(
  env: FamPayEnv,
  input: Partial<PaymentGatewaySettings>
): Promise<PaymentGatewaySettings> {
  const min = Number(input.minDepositAmount ?? 50);
  const max = Number(input.maxDepositAmount ?? 50000);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 1 || max < min || max > 100000) {
    throw new Error('Deposit limits must be between ₹1 and ₹1,00,000 (with max >= min).');
  }
  const next: PaymentGatewaySettings = {
    addFundsEnabled: input.addFundsEnabled ?? true,
    minDepositAmount: round2(min),
    maxDepositAmount: round2(max),
    gatewayName: input.gatewayName || DEFAULT_PAYMENT_SETTINGS.gatewayName,
    updatedAt: new Date().toISOString(),
  };
  await writeAdminSetting(env, PAYMENT_SETTINGS_KEY, next);
  return next;
}

export async function getPaymentLedger(env: FamPayEnv): Promise<PaymentLedgerRecord[]> {
  try {
    const raw = await readAdminSetting<{ payments?: PaymentLedgerRecord[] } | PaymentLedgerRecord[]>(
      env,
      PAYMENT_LEDGER_KEY
    );
    if (Array.isArray(raw)) return raw;
    if (raw && Array.isArray(raw.payments)) return raw.payments;
  } catch {
    // ignore
  }
  return [];
}

export async function upsertPaymentLedgerRecord(
  env: FamPayEnv,
  record: PaymentLedgerRecord
): Promise<void> {
  const existing = await getPaymentLedger(env);
  const filtered = existing.filter(
    (p) => p.gatewayOrderId !== record.gatewayOrderId && p.id !== record.id
  );
  const next = [record, ...filtered].slice(0, MAX_LEDGER_RECORDS);
  await writeAdminSetting(env, PAYMENT_LEDGER_KEY, { payments: next });
}

export async function getSupabaseWallet(
  env: FamPayEnv,
  userId: string
): Promise<SupabaseWalletRow> {
  const nowIso = new Date().toISOString();
  if (!env.supabaseUrl || !env.supabaseKey) {
    return {
      user_id: userId,
      available_balance: 0,
      total_deposits: 0,
      total_spending: 0,
      currency: 'INR',
      updated_at: nowIso,
    };
  }

  const res = await supabaseRest(
    env,
    `wallets?user_id=eq.${encodeURIComponent(userId)}&select=*`
  );
  if (res.ok) {
    const rows = (await res.json()) as SupabaseWalletRow[];
    if (rows && rows.length > 0) {
      return {
        ...rows[0],
        available_balance: Number(rows[0].available_balance || 0),
        total_deposits: Number(rows[0].total_deposits || 0),
        total_spending: Number(rows[0].total_spending || 0),
        currency: rows[0].currency || 'INR',
      };
    }
  }

  return {
    user_id: userId,
    available_balance: 0,
    total_deposits: 0,
    total_spending: 0,
    currency: 'INR',
    updated_at: nowIso,
  };
}

export async function creditSupabaseWallet(
  env: FamPayEnv,
  params: {
    userId: string;
    amount: number;
    transactionId: string;
    utr: string;
    description: string;
  }
): Promise<SupabaseWalletRow> {
  const nowIso = new Date().toISOString();
  const txDescription = `${params.description} • Credited: ₹${round2(params.amount).toFixed(2)}`;

  // 1. Atomic idempotency claim on transactions row (prevents concurrent double-credit)
  const claimPatchRes = await supabaseRest(
    env,
    `transactions?id=eq.${encodeURIComponent(params.transactionId)}&status=eq.Pending`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        status: 'Completed',
        description: txDescription,
      }),
    }
  );
  if (!claimPatchRes.ok) {
    const errText = await claimPatchRes.text();
    throw new Error(`Failed claiming deposit transaction: ${errText}`);
  }
  const claimedRows = (await claimPatchRes.json()) as Array<{ id?: string }>;
  if (!Array.isArray(claimedRows) || claimedRows.length === 0) {
    // Check if already Completed by a concurrent request
    const existingRes = await supabaseRest(
      env,
      `transactions?id=eq.${encodeURIComponent(params.transactionId)}&select=id,status`,
      { method: 'GET' }
    );
    const existingRows = existingRes.ok
      ? ((await existingRes.json()) as Array<{ id?: string; status?: string }>)
      : [];
    if (existingRows.length > 0 && existingRows[0]?.status === 'Completed') {
      return getSupabaseWallet(env, params.userId);
    }
    // No prior Pending row existed (e.g. direct UTR verify): insert atomically with ignore-duplicates
    const insertClaimRes = await supabaseRest(env, 'transactions', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify([
        {
          id: params.transactionId,
          user_id: params.userId,
          type: 'deposit',
          amount: round2(params.amount),
          status: 'Completed',
          description: txDescription,
          order_id: params.transactionId,
          created_at: nowIso,
        },
      ]),
    });
    if (!insertClaimRes.ok) {
      const errText = await insertClaimRes.text();
      throw new Error(`Failed inserting deposit claim: ${errText}`);
    }
    const insertedRows = (await insertClaimRes.json()) as Array<{ id?: string }>;
    if (!Array.isArray(insertedRows) || insertedRows.length === 0) {
      return getSupabaseWallet(env, params.userId);
    }
  }

  // 2. Optimistic-locked wallet credit (retries if concurrent order/deposit modified balance)
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await getSupabaseWallet(env, params.userId);
    const nextBalance = round2(current.available_balance + params.amount);
    const nextDeposits = round2(current.total_deposits + params.amount);

    const checkWalletRes = await supabaseRest(
      env,
      `wallets?user_id=eq.${encodeURIComponent(params.userId)}&select=user_id`,
      { method: 'GET' }
    );
    const walletExists =
      checkWalletRes.ok &&
      ((await checkWalletRes.json()) as Array<{ user_id?: string }>).length > 0;

    if (!walletExists) {
      const createRes = await supabaseRest(env, 'wallets', {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
        body: JSON.stringify([
          {
            user_id: params.userId,
            available_balance: nextBalance,
            total_deposits: nextDeposits,
            total_spending: round2(current.total_spending),
            currency: 'INR',
            updated_at: nowIso,
          },
        ]),
      });
      if (createRes.ok) {
        const created = (await createRes.json()) as SupabaseWalletRow[];
        if (created.length > 0) return created[0];
      }
      continue;
    }

    const patchWalletRes = await supabaseRest(
      env,
      `wallets?user_id=eq.${encodeURIComponent(params.userId)}&available_balance=eq.${current.available_balance}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          available_balance: nextBalance,
          total_deposits: nextDeposits,
          updated_at: nowIso,
        }),
      }
    );
    if (patchWalletRes.ok) {
      const updated = (await patchWalletRes.json()) as SupabaseWalletRow[];
      if (updated.length > 0) return updated[0];
    }
  }

  throw new Error('Wallet balance update conflict after retries');
}

export async function upsertSupabaseTransaction(
  env: FamPayEnv,
  tx: {
    id: string;
    userId: string;
    amount: number;
    status: 'Pending' | 'Completed' | 'Failed';
    description: string;
    orderId: string;
    createdAt: string;
  }
): Promise<void> {
  if (!env.supabaseUrl || !env.supabaseKey) return;
  const res = await supabaseRest(env, 'transactions?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([
      {
        id: tx.id,
        user_id: tx.userId,
        type: 'deposit',
        amount: round2(tx.amount),
        status: tx.status,
        description: tx.description,
        order_id: tx.orderId,
        created_at: tx.createdAt,
      },
    ]),
  });
  if (!res.ok) {
    console.error('[SupabaseTx] Upsert error:', await res.text().catch(() => res.status));
  }
}

async function callFamPayUpstream<T>(
  env: FamPayEnv,
  path: string,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {}
): Promise<{ ok: boolean; httpStatus: number; data: T & { status?: string; code?: string; message?: string } }> {
  const apiKey = (env.fampayApiKey || '').trim();
  if (!apiKey) {
    throw new Error('FAMPAY_API_KEY is not configured on the server.');
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs ?? 38000);

  try {
    const res = await fetch(`${getBaseUrl(env)}${path}`, {
      method: options.method || 'GET',
      headers: {
        'x-api-key': apiKey,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({
      status: 'error',
      message: `Gateway HTTP ${res.status}`,
    }))) as T & { status?: string; code?: string; message?: string };

    return {
      ok: res.ok && data.status !== 'error',
      httpStatus: res.status,
      data,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function checkFamPayHealth(env: FamPayEnv): Promise<{
  configured: boolean;
  gatewayReachable: boolean;
  gatewayStatus: string;
  gmailConnected: boolean;
  gmailMethod?: string;
  gmailEmail?: string;
  needsReconnect?: boolean;
  mongodb?: string;
  baseUrl: string;
  timestamp: string;
  error?: string;
}> {
  const baseUrl = getBaseUrl(env);
  const configured = Boolean((env.fampayApiKey || '').trim());
  const timestamp = new Date().toISOString();

  try {
    const healthRes = await fetch(`${baseUrl}/health`);
    const healthData = (await healthRes.json().catch(() => ({}))) as {
      status?: string;
      gmail?: string;
      mongodb?: string;
    };

    let gmailConnected = healthData.gmail === 'enabled';
    let gmailMethod: string | undefined;
    let gmailEmail: string | undefined;
    let needsReconnect: boolean | undefined;

    if (configured) {
      try {
        const gmailRes = await callFamPayUpstream<{
          data?: {
            connected?: boolean;
            method?: string;
            email?: string;
            needs_reconnect?: boolean;
          };
        }>(env, '/api/gmail/status', { timeoutMs: 8000 });
        if (gmailRes.ok && gmailRes.data?.data) {
          gmailConnected = Boolean(gmailRes.data.data.connected);
          gmailMethod = gmailRes.data.data.method;
          gmailEmail = gmailRes.data.data.email;
          needsReconnect = Boolean(gmailRes.data.data.needs_reconnect);
        }
      } catch {
        // Keep base /health info if gmail check times out
      }
    }

    return {
      configured,
      gatewayReachable: healthRes.ok,
      gatewayStatus: healthData.status || (healthRes.ok ? 'ok' : 'error'),
      gmailConnected,
      gmailMethod,
      gmailEmail,
      needsReconnect,
      mongodb: healthData.mongodb,
      baseUrl,
      timestamp,
    };
  } catch (err) {
    return {
      configured,
      gatewayReachable: false,
      gatewayStatus: 'unreachable',
      gmailConnected: false,
      baseUrl,
      timestamp,
      error: (err as Error)?.message || 'Failed contacting payment gateway',
    };
  }
}

export async function createFamPayDeposit(
  env: FamPayEnv,
  params: {
    userId: string;
    userEmail?: string;
    amount: number;
    mode?: 'qr' | 'invoice';
    customerName?: string;
    walletScope?: 'user' | 'api';
  }
): Promise<{
  statusCode: number;
  body: Record<string, unknown>;
}> {
  const amount = round2(Number(params.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { statusCode: 400, body: { status: 'error', error: 'Please enter a valid deposit amount.' } };
  }

  const settings = await getPaymentSettings(env);
  if (!settings.addFundsEnabled) {
    return {
      statusCode: 403,
      body: { status: 'error', error: 'Add funds is currently paused by the administrator.' },
    };
  }

  if (amount < settings.minDepositAmount || amount > settings.maxDepositAmount) {
    return {
      statusCode: 400,
      body: {
        status: 'error',
        error: `Deposit amount must be between ₹${settings.minDepositAmount} and ₹${settings.maxDepositAmount}.`,
      },
    };
  }

  const mode = params.mode === 'invoice' ? 'invoice' : 'qr';
  const nowIso = new Date().toISOString();

  if (mode === 'invoice') {
    const res = await callFamPayUpstream<{
      data?: {
        invoice_id: string;
        url: string;
        amount: number;
        status: string;
        expires_at: string;
      };
    }>(env, '/api/invoices', {
      method: 'POST',
      body: {
        amount,
        description: 'Vault Panel Wallet Deposit',
        customer_name: (params.customerName || params.userEmail || 'Customer').slice(0, 80),
        expires_in_days: 1,
      },
    });

    if (!res.ok || !res.data?.data) {
      return {
        statusCode: res.httpStatus || 502,
        body: {
          status: 'error',
          code: res.data?.code,
          error: res.data?.message || 'Failed generating UPI invoice link.',
        },
      };
    }

    const inv = res.data.data;
    const walletScope = params.walletScope === 'api' ? 'api' : 'user';
    const record: PaymentLedgerRecord = {
      id: inv.invoice_id,
      userId: params.userId,
      userEmail: params.userEmail,
      amount: round2(inv.amount),
      currency: 'INR',
      gatewayOrderId: inv.invoice_id,
      gatewayType: 'invoice',
      paymentUrl: inv.url,
      status: 'Pending',
      walletScope,
      webhookProcessed: false,
      expiresAt: inv.expires_at,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await Promise.all([
      upsertPaymentLedgerRecord(env, record),
      walletScope === 'api'
        ? recordPendingApiWalletRecharge(env, {
            userId: params.userId,
            userEmail: params.userEmail || '',
            gateway: 'fampay_invoice',
            gatewayOrderId: inv.invoice_id,
            amount: round2(inv.amount),
          })
        : upsertSupabaseTransaction(env, {
            id: inv.invoice_id,
            userId: params.userId,
            amount: round2(inv.amount),
            status: 'Pending',
            description: `FamPay Invoice Deposit (${inv.invoice_id})`,
            orderId: inv.invoice_id,
            createdAt: nowIso,
          }),
    ]);

    return {
      statusCode: 200,
      body: {
        status: 'success',
        mode: 'invoice',
        data: {
          transactionId: inv.invoice_id,
          invoiceId: inv.invoice_id,
          paymentUrl: inv.url,
          amount: round2(inv.amount),
          expiresAt: inv.expires_at,
          createdAt: nowIso,
        },
      },
    };
  }

  // Default: Dynamic UPI QR code (/api/payment/generate)
  const res = await callFamPayUpstream<{
    data?: {
      transaction_id: string;
      qr_image: string;
      upi_uri: string;
      amount: number;
      expires_in_seconds: number;
      created_at: string;
    };
  }>(env, '/api/payment/generate', {
    method: 'POST',
    body: { amount },
  });

  if (!res.ok || !res.data?.data) {
    return {
      statusCode: res.httpStatus || 502,
      body: {
        status: 'error',
        code: res.data?.code,
        error: res.data?.message || 'Failed generating UPI payment QR code.',
      },
    };
  }

  const qr = res.data.data;
  const expiresInSec = Number(qr.expires_in_seconds || 600);
  const expiresAt = new Date(Date.now() + expiresInSec * 1000).toISOString();
  const walletScope = params.walletScope === 'api' ? 'api' : 'user';

  const record: PaymentLedgerRecord = {
    id: qr.transaction_id,
    userId: params.userId,
    userEmail: params.userEmail,
    amount: round2(qr.amount),
    currency: 'INR',
    gatewayOrderId: qr.transaction_id,
    gatewayType: 'qr',
    upiUri: qr.upi_uri,
    status: 'Pending',
    walletScope,
    webhookProcessed: false,
    expiresAt,
    createdAt: qr.created_at || nowIso,
    updatedAt: nowIso,
  };

  await Promise.all([
    upsertPaymentLedgerRecord(env, record),
    walletScope === 'api'
      ? recordPendingApiWalletRecharge(env, {
          userId: params.userId,
          userEmail: params.userEmail || '',
          gateway: 'fampay_qr',
          gatewayOrderId: qr.transaction_id,
          amount: round2(qr.amount),
        })
      : upsertSupabaseTransaction(env, {
          id: qr.transaction_id,
          userId: params.userId,
          amount: round2(qr.amount),
          status: 'Pending',
          description: `FamPay UPI QR Deposit (${qr.transaction_id})`,
          orderId: qr.transaction_id,
          createdAt: qr.created_at || nowIso,
        }),
  ]);

  void emitAdminNotification(env, {
    eventKey: `deposit_created:${qr.transaction_id}`,
    type: 'new_deposit',
    category: 'deposits',
    title: 'New Deposit Request',
    message: `${params.userEmail || 'User'} initiated ₹${round2(qr.amount).toFixed(2)} UPI deposit`,
    targetRoute: `/admin/payments?payment=${encodeURIComponent(qr.transaction_id)}`,
    entityId: qr.transaction_id,
  });

  return {
    statusCode: 200,
    body: {
      status: 'success',
      mode: 'qr',
      data: {
        transactionId: qr.transaction_id,
        qrImage: qr.qr_image,
        upiUri: qr.upi_uri,
        amount: round2(qr.amount),
        expiresInSeconds: expiresInSec,
        expiresAt,
        createdAt: qr.created_at || nowIso,
      },
    },
  };
}

export async function verifyFamPayDeposit(
  env: FamPayEnv,
  params: {
    userId: string;
    userEmail?: string;
    utr?: string;
    transactionId?: string;
    invoiceId?: string;
    walletScope?: 'user' | 'api';
  }
): Promise<{
  statusCode: number;
  body: Record<string, unknown>;
}> {
  const cleanUtr = (params.utr || '').trim();
  const targetOrderId = (params.transactionId || params.invoiceId || '').trim();

  if (!cleanUtr && !targetOrderId) {
    return {
      statusCode: 400,
      body: { status: 'error', error: 'Provide either a 12-digit UTR/FamPay ID or transaction ID.' },
    };
  }

  const ledger = await getPaymentLedger(env);
  const existingByOrder = targetOrderId
    ? ledger.find((p) => p.gatewayOrderId === targetOrderId)
    : undefined;
  const existingByUtr = cleanUtr
    ? ledger.find(
        (p) =>
          p.gatewayPaymentId &&
          p.gatewayPaymentId.toLowerCase() === cleanUtr.toLowerCase() &&
          p.status === 'Success'
      )
    : undefined;

  if (existingByOrder && existingByOrder.userId !== params.userId) {
    return {
      statusCode: 403,
      body: { status: 'error', error: 'This payment order does not belong to your account.' },
    };
  }

  if (existingByUtr) {
    if (existingByUtr.userId !== params.userId) {
      return {
        statusCode: 409,
        body: {
          status: 'error',
          code: 'ALREADY_VERIFIED',
          error: 'This UTR has already been redeemed.',
        },
      };
    }
    const wallet = await getSupabaseWallet(env, params.userId);
    return {
      statusCode: 200,
      body: {
        status: 'already_verified',
        credited: false,
        alreadyCredited: true,
        amount: existingByUtr.amount,
        utr: existingByUtr.gatewayPaymentId,
        transactionId: existingByUtr.gatewayOrderId,
        wallet,
        payment: existingByUtr,
        message: 'Payment already verified and credited to your wallet.',
      },
    };
  }

  if (existingByOrder && existingByOrder.status === 'Success') {
    const wallet = await getSupabaseWallet(env, params.userId);
    return {
      statusCode: 200,
      body: {
        status: 'already_verified',
        credited: false,
        alreadyCredited: true,
        amount: existingByOrder.amount,
        utr: existingByOrder.gatewayPaymentId,
        transactionId: existingByOrder.gatewayOrderId,
        wallet,
        payment: existingByOrder,
        message: 'Payment already verified and credited to your wallet.',
      },
    };
  }

  let verifiedAmount = 0;
  let verifiedUtr = cleanUtr;
  let verifiedTxnId = targetOrderId;
  let paidAt: string | undefined;
  let verifiedAt = new Date().toISOString();

  // Path 1: Explicit UTR or FamPay Txn ID verification via POST /api/payment/verify
  if (cleanUtr) {
    const verifyBody: Record<string, string> = { utr: cleanUtr };
    if (targetOrderId && targetOrderId.startsWith('TXN-')) {
      verifyBody.transaction_id = targetOrderId;
    }

    const res = await callFamPayUpstream<{
      data?: {
        transaction_id?: string;
        status?: string;
        utr?: string;
        amount?: number;
        paid_at?: string;
        verified_at?: string;
      };
    }>(env, '/api/payment/verify', {
      method: 'POST',
      body: verifyBody,
      timeoutMs: 38000, // FamPay checks Gmail up to 30s
    });

    if (!res.ok || !res.data?.data) {
      const code = res.data?.code || '';
      const message =
        res.data?.message ||
        'Payment confirmation email was not found yet. Wait a moment and retry with your exact 12-digit UTR.';

      if (existingByOrder && (code === 'TRANSACTION_EXPIRED' || code === 'AMOUNT_MISMATCH')) {
        await upsertPaymentLedgerRecord(env, {
          ...existingByOrder,
          status: 'Failed',
          failureReason: message,
          updatedAt: new Date().toISOString(),
        });
      }

      return {
        statusCode: res.httpStatus || 400,
        body: { status: 'error', code, error: message },
      };
    }

    const d = res.data.data;
    verifiedAmount = round2(Number(d.amount || existingByOrder?.amount || 0));
    verifiedUtr = String(d.utr || cleanUtr);
    verifiedTxnId = String(d.transaction_id || targetOrderId || `UTR-${verifiedUtr}`);
    paidAt = d.paid_at;
    verifiedAt = d.verified_at || verifiedAt;
  } else if (params.invoiceId || targetOrderId.startsWith('inv_')) {
    // Path 2: Invoice status poll via GET /api/invoices/:id
    const invId = params.invoiceId || targetOrderId;
    const res = await callFamPayUpstream<{
      data?: {
        invoice_id?: string;
        status?: string;
        amount?: number;
        paid_amount?: number;
        utr?: string;
        paid_at?: string;
      };
    }>(env, `/api/invoices/${encodeURIComponent(invId)}`, { timeoutMs: 12000 });

    if (!res.ok || !res.data?.data) {
      return {
        statusCode: res.httpStatus || 404,
        body: {
          status: 'error',
          code: res.data?.code,
          error: res.data?.message || 'Unable to fetch invoice status.',
        },
      };
    }

    const d = res.data.data;
    const st = (d.status || '').toLowerCase();
    if (st === 'expired' || st === 'cancelled') {
      if (existingByOrder) {
        await upsertPaymentLedgerRecord(env, {
          ...existingByOrder,
          status: 'Failed',
          failureReason: `Invoice ${st}`,
          updatedAt: new Date().toISOString(),
        });
      }
      return {
        statusCode: 200,
        body: { status: st, credited: false, invoiceStatus: st },
      };
    }

    if (st !== 'paid' && st !== 'verified' && st !== 'completed') {
      return {
        statusCode: 200,
        body: { status: 'pending', credited: false, invoiceStatus: st || 'pending' },
      };
    }

    verifiedAmount = round2(Number(d.paid_amount || d.amount || existingByOrder?.amount || 0));
    verifiedUtr = String(d.utr || invId);
    verifiedTxnId = String(d.invoice_id || invId);
    paidAt = d.paid_at;
  } else {
    // Path 3: QR transaction status poll via GET /api/transaction/:id
    const res = await callFamPayUpstream<{
      data?: {
        transaction_id?: string;
        status?: string;
        utr?: string;
        amount?: number;
        paid_at?: string;
        verified_at?: string;
      };
    }>(env, `/api/transaction/${encodeURIComponent(targetOrderId)}`, { timeoutMs: 12000 });

    if (!res.ok || !res.data?.data) {
      return {
        statusCode: res.httpStatus || 404,
        body: {
          status: 'error',
          code: res.data?.code,
          error: res.data?.message || 'Transaction not found on gateway.',
        },
      };
    }

    const d = res.data.data;
    const st = (d.status || '').toLowerCase();
    if (st === 'expired' || st === 'failed') {
      if (existingByOrder) {
        await upsertPaymentLedgerRecord(env, {
          ...existingByOrder,
          status: 'Failed',
          failureReason: `Payment ${st}`,
          updatedAt: new Date().toISOString(),
        });
      }
      return {
        statusCode: 200,
        body: { status: st, credited: false, transactionStatus: st },
      };
    }

    if (st !== 'completed' && st !== 'verified' && st !== 'paid') {
      return {
        statusCode: 200,
        body: { status: 'pending', credited: false, transactionStatus: st || 'pending' },
      };
    }

    verifiedAmount = round2(Number(d.amount || existingByOrder?.amount || 0));
    verifiedUtr = String(d.utr || targetOrderId);
    verifiedTxnId = String(d.transaction_id || targetOrderId);
    paidAt = d.paid_at;
    verifiedAt = d.verified_at || verifiedAt;
  }

  if (!Number.isFinite(verifiedAmount) || verifiedAmount <= 0) {
    return {
      statusCode: 400,
      body: { status: 'error', error: 'Verified payment amount is invalid.' },
    };
  }

  // Re-check idempotency immediately before wallet credit
  const freshLedger = await getPaymentLedger(env);
  const alreadyProcessed = freshLedger.find(
    (p) =>
      p.status === 'Success' &&
      (p.gatewayOrderId === verifiedTxnId ||
        (verifiedUtr &&
          p.gatewayPaymentId &&
          p.gatewayPaymentId.toLowerCase() === verifiedUtr.toLowerCase()))
  );
  if (alreadyProcessed) {
    const wallet = await getSupabaseWallet(env, params.userId);
    return {
      statusCode: 200,
      body: {
        status: 'already_verified',
        credited: false,
        alreadyCredited: true,
        amount: alreadyProcessed.amount,
        utr: alreadyProcessed.gatewayPaymentId,
        transactionId: alreadyProcessed.gatewayOrderId,
        wallet,
        payment: alreadyProcessed,
      },
    };
  }

  const nowIso = new Date().toISOString();
  const effectiveScope = existingByOrder?.walletScope || (params.walletScope === 'api' ? 'api' : 'user');
  let updatedWallet: unknown = null;

  if (effectiveScope === 'api') {
    const apiCredit = await creditApiWalletFromVerifiedPayment(env, {
      userId: params.userId,
      userEmail: params.userEmail || existingByOrder?.userEmail || '',
      amount: verifiedAmount,
      gateway: existingByOrder?.gatewayType === 'invoice' ? 'fampay_invoice' : 'fampay_qr',
      gatewayOrderId: verifiedTxnId,
      paymentReference: verifiedUtr,
    });
    if (!apiCredit.ok) {
      return {
        statusCode: 500,
        body: { status: 'error', error: apiCredit.error || 'Failed to credit API wallet' },
      };
    }
    updatedWallet = { available_balance: apiCredit.balanceAfter, currency: 'INR', scope: 'api' };
  } else {
    updatedWallet = await creditSupabaseWallet(env, {
      userId: params.userId,
      amount: verifiedAmount,
      transactionId: verifiedTxnId,
      utr: verifiedUtr,
      description: `FamPay UPI Deposit • UTR ${verifiedUtr}`,
    });
  }

  void emitAdminNotification(env, {
    eventKey: `deposit_verified:${verifiedTxnId}`,
    type: 'new_deposit',
    category: 'deposits',
    title: 'Deposit Verified',
    message: `${params.userEmail || 'User'} credited ₹${verifiedAmount.toFixed(2)} (UTR ${verifiedUtr})`,
    targetRoute: `/admin/payments?payment=${encodeURIComponent(verifiedTxnId)}`,
    entityId: verifiedTxnId,
  });

  const savedPayment: PaymentLedgerRecord = {
    id: verifiedTxnId,
    userId: params.userId,
    userEmail: params.userEmail || existingByOrder?.userEmail,
    amount: verifiedAmount,
    currency: 'INR',
    gatewayOrderId: verifiedTxnId,
    gatewayPaymentId: verifiedUtr,
    gatewayType:
      existingByOrder?.gatewayType || (verifiedTxnId.startsWith('inv_') ? 'invoice' : 'qr'),
    upiUri: existingByOrder?.upiUri,
    paymentUrl: existingByOrder?.paymentUrl,
    status: 'Success',
    walletScope: effectiveScope,
    webhookProcessed: true,
    paidAt,
    verifiedAt,
    expiresAt: existingByOrder?.expiresAt,
    createdAt: existingByOrder?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  await upsertPaymentLedgerRecord(env, savedPayment);

  return {
    statusCode: 200,
    body: {
      status: 'verified',
      credited: true,
      alreadyCredited: false,
      amount: verifiedAmount,
      utr: verifiedUtr,
      transactionId: verifiedTxnId,
      wallet: updatedWallet,
      payment: savedPayment,
      message: `₹${verifiedAmount.toFixed(2)} credited to your wallet automatically!`,
    },
  };
}
