/**
 * Client-Side Wallet & Automated FamPay UPI API Helpers
 *
 * SECURITY:
 * Zero gateway API keys or secrets live here. All payment generation and verification
 * calls go exclusively through server-side `/api/payments/*` routes authenticated with
 * the user's Firebase ID token (`Authorization: Bearer <token>`).
 */

import { doc, getDoc, collection, query, where, getDocs, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase';
import { supabase } from './supabase';
import type { WalletDoc, TransactionDoc, OrderDoc, UserProfile, OrderStatus } from '../types/dashboard';
import type { PaymentDoc, AdminWalletTransaction, AdminOrderDoc, AdminDashboardStats, AdminSupportTicket } from '../types/admin';

export interface DepositGatewaySettings {
  addFundsEnabled: boolean;
  minDepositAmount: number;
  maxDepositAmount: number;
  gatewayName?: string;
}

export interface FamPayHealthStatus {
  configured: boolean;
  gatewayReachable: boolean;
  gatewayStatus: string;
  gmailConnected: boolean;
  gmailMethod?: string;
  gmailEmail?: string;
  needsReconnect?: boolean;
  mongodb?: string;
  baseUrl?: string;
  timestamp?: string;
  backendAvailable: boolean;
  error?: string;
}

export interface CreatedDepositOrder {
  mode: 'qr' | 'invoice';
  transactionId: string;
  invoiceId?: string;
  qrImage?: string;
  upiUri?: string;
  paymentUrl?: string;
  amount: number;
  expiresInSeconds?: number;
  expiresAt?: string;
  createdAt?: string;
}

export interface VerifyDepositResponse {
  status: 'verified' | 'already_verified' | 'pending' | 'expired' | 'cancelled' | 'failed' | 'error';
  credited?: boolean;
  alreadyCredited?: boolean;
  amount?: number;
  utr?: string;
  transactionId?: string;
  wallet?: {
    available_balance: number;
    total_deposits: number;
    total_spending: number;
    currency: string;
  };
  message?: string;
  error?: string;
  code?: string;
}

const DEFAULT_WORKER_API_BASE = 'https://vault-panel.successblueprint.workers.dev';

export function getApiBase(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;

  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    // Same-origin works directly on local Node server or Cloudflare Workers
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.workers.dev')
    ) {
      return '';
    }
    // Static hosting (e.g., onrender.com, github.io) routes /api/* to the live Worker backend
    return DEFAULT_WORKER_API_BASE;
  }

  return '';
}

async function getIdTokenOrThrow(): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in again to manage wallet deposits.');
  }
  return currentUser.getIdToken();
}

async function callPaymentApi<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; requireAuth?: boolean } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.requireAuth !== false) {
    const token = await getIdTokenOrThrow();
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${getApiBase()}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      'Payment automation API (/api/payments/*) requires a Node.js (server.mjs) or Cloudflare Worker backend. Static hosting alone cannot run gateway verification securely.'
    );
  }

  const data = await res.json();
  if (!res.ok) {
    throw new Error(
      data?.error || data?.message || `Payment gateway error (HTTP ${res.status})`
    );
  }

  return data as T;
}

export async function fetchFamPayHealth(): Promise<FamPayHealthStatus> {
  try {
    const data = await callPaymentApi<Omit<FamPayHealthStatus, 'backendAvailable'>>(
      '/api/payments/health',
      { method: 'GET', requireAuth: false }
    );
    return { ...data, backendAvailable: true };
  } catch (err) {
    return {
      configured: false,
      gatewayReachable: false,
      gatewayStatus: 'backend_unavailable',
      gmailConnected: false,
      backendAvailable: false,
      error: (err as Error)?.message || 'Payment backend unreachable',
    };
  }
}

export async function fetchDepositSettings(): Promise<DepositGatewaySettings> {
  // 1. Try authenticated/public backend API (/api/payments/settings)
  try {
    const res = await fetch(`${getApiBase()}/api/payments/settings`).catch(() => null);
    if (res?.ok) {
      const json = (await res.json().catch(() => null)) as {
        data?: Partial<DepositGatewaySettings>;
      } | null;
      if (json?.data) {
        const s = json.data;
        return {
          addFundsEnabled: s.addFundsEnabled ?? true,
          minDepositAmount: Number(s.minDepositAmount ?? 50),
          maxDepositAmount: Number(s.maxDepositAmount ?? 50000),
          gatewayName: s.gatewayName || 'FamPay Instant UPI',
        };
      }
    }
  } catch {
    // Fall back below
  }

  // 2. Fallback to Firestore settings/general with timeout
  try {
    const snap = await Promise.race([
      getDoc(doc(db, 'settings', 'general')),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
    ]);
    if (snap && snap.exists()) {
      const d = snap.data() as Partial<DepositGatewaySettings>;
      return {
        addFundsEnabled: d.addFundsEnabled ?? true,
        minDepositAmount: Number(d.minDepositAmount ?? 50),
        maxDepositAmount: Number(d.maxDepositAmount ?? 50000),
      };
    }
  } catch {
    // Ignore
  }

  return {
    addFundsEnabled: true,
    minDepositAmount: 50,
    maxDepositAmount: 50000,
    gatewayName: 'FamPay Instant UPI',
  };
}

export async function saveDepositSettings(
  settings: DepositGatewaySettings
): Promise<void> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (!idToken) {
    throw new Error('Authentication required. Please sign in as admin.');
  }

  const res = await fetch(`${getApiBase()}/api/payments/settings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      addFundsEnabled: settings.addFundsEnabled,
      minDepositAmount: settings.minDepositAmount,
      maxDepositAmount: settings.maxDepositAmount,
      gatewayName: settings.gatewayName || 'FamPay Instant UPI (Nobelots v3)',
    }),
  });

  const json = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) {
    throw new Error(json?.error || `Failed to save settings (HTTP ${res.status})`);
  }

  // Best-effort sync to Firestore settings/general (non-blocking if Firestore disabled)
  Promise.race([
    setDoc(
      doc(db, 'settings', 'general'),
      {
        addFundsEnabled: settings.addFundsEnabled,
        minDepositAmount: settings.minDepositAmount,
        maxDepositAmount: settings.maxDepositAmount,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    ),
    new Promise((resolve) => setTimeout(resolve, 2500)),
  ]).catch(() => undefined);
}

function normalizeTxType(raw: unknown, description?: string): TransactionDoc['type'] {
  const v = String(raw || '').toLowerCase();
  if (v === 'order') return 'Order';
  if (v === 'refund') return 'Refund';
  if (v === 'adjustment' && String(description || '').toLowerCase().includes('debit')) {
    return 'Order';
  }
  return 'Deposit';
}

export function toTimestampMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'string') {
    const ms = new Date(value).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof (value as any)?.toDate === 'function') {
    return (value as any).toDate().getTime();
  }
  if (typeof (value as any)?.seconds === 'number') {
    return (value as any).seconds * 1000;
  }
  return 0;
}

function extractBalanceAfter(description?: string | null): number | undefined {
  if (!description) return undefined;
  const match = description.match(/(?:Updated\s+Balance|Balance)\s*:\s*₹\s*([0-9]+(?:\.[0-9]+)?)/i);
  if (!match) return undefined;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function fetchUserWalletAndTransactions(userId: string): Promise<{
  wallet: WalletDoc;
  transactions: TransactionDoc[];
  payments: PaymentDoc[];
  orders: OrderDoc[];
}> {
  const fallbackWallet: WalletDoc = {
    userId,
    availableBalance: 0,
    totalDeposits: 0,
    totalSpending: 0,
    currency: 'INR',
  };

  // Query server-mediated /api/me/* endpoints first (required when RLS is locked to service_role)
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  let sbW: any = null;
  let sbTxRows: any[] = [];
  let sbOrderRows: any[] = [];

  if (idToken) {
    const base = getApiBase();
    const authHeaders = { Authorization: `Bearer ${idToken}` };
    const [wRes, txRes, ordRes] = await Promise.all([
      fetch(`${base}/api/me/wallet`, { headers: authHeaders }).catch(() => null),
      fetch(`${base}/api/me/transactions`, { headers: authHeaders }).catch(() => null),
      fetch(`${base}/api/me/orders`, { headers: authHeaders }).catch(() => null),
    ]);
    if (wRes?.ok) {
      const j = await wRes.json().catch(() => null);
      sbW = j?.data || null;
    }
    if (txRes?.ok) {
      const j = await txRes.json().catch(() => null);
      sbTxRows = Array.isArray(j?.data) ? j.data : [];
    }
    if (ordRes?.ok) {
      const j = await ordRes.json().catch(() => null);
      sbOrderRows = Array.isArray(j?.data) ? j.data : [];
    }
  }

  // Fallback to direct Supabase REST only if API endpoints were unavailable
  const [sbWalletRes, sbTxRes, sbOrdersRes, sbLedgerRes, sbOtpOrdersRes] = await Promise.all([
    sbW
      ? Promise.resolve({ data: sbW })
      : Promise.resolve(
          supabase.from('wallets').select('*').eq('user_id', userId).maybeSingle()
        ).catch(() => ({ data: null })),
    sbTxRows.length > 0
      ? Promise.resolve({ data: sbTxRows })
      : Promise.resolve(
          supabase
            .from('transactions')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(100)
        ).catch(() => ({ data: null })),
    sbOrderRows.length > 0
      ? Promise.resolve({ data: sbOrderRows })
      : Promise.resolve(
          supabase
            .from('orders')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(100)
        ).catch(() => ({ data: null })),
    Promise.resolve(
      supabase
        .from('admin_settings')
        .select('value')
        .eq('key', 'payment_gateway_ledger')
        .maybeSingle()
    ).catch(() => ({ data: null })),
    Promise.resolve(
      supabase
        .from('admin_settings')
        .select('value')
        .eq('key', 'sastasms_otp_orders')
        .maybeSingle()
    ).catch(() => ({ data: null })),
  ]);

  let wallet: WalletDoc = fallbackWallet;
  sbW = (sbWalletRes as { data?: any })?.data;
  if (sbW) {
    wallet = {
      userId,
      availableBalance: Number(sbW.available_balance || 0),
      totalDeposits: Number(sbW.total_deposits || 0),
      totalSpending: Number(sbW.total_spending || 0),
      currency: sbW.currency || 'INR',
      updatedAt: sbW.updated_at || null,
    };
  }

  // Only probe legacy Firestore quickly (max 700ms) if Supabase wallet doesn't exist yet
  let fsTxSnap: any = null;
  let fsOrdersSnap: any = null;
  if (!sbW) {
    const [fsWalletSnap, fsTx, fsOrd] = await Promise.all([
      Promise.race([
        getDoc(doc(db, 'wallets', userId)),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 700)),
      ]).catch(() => null),
      Promise.race([
        getDocs(query(collection(db, 'transactions'), where('userId', '==', userId))),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 700)),
      ]).catch(() => null),
      Promise.race([
        getDocs(query(collection(db, 'orders'), where('userId', '==', userId))),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 700)),
      ]).catch(() => null),
    ]);
    if (fsWalletSnap && (fsWalletSnap as any).exists?.()) {
      const fw = (fsWalletSnap as any).data() as WalletDoc;
      wallet = {
        ...fw,
        currency: fw.currency || 'INR',
      };
    }
    fsTxSnap = fsTx;
    fsOrdersSnap = fsOrd;
  }

  // Merge user gateway payment records
  const allLedger = ((sbLedgerRes as { data?: { value?: { payments?: any[] } } })?.data?.value
    ?.payments || []) as Array<
    PaymentDoc & {
      gatewayType?: 'qr' | 'invoice';
      paidAt?: string;
      verifiedAt?: string;
    }
  >;
  const userPayments = allLedger.filter((p) => p.userId === userId);
  const paymentByOrderId = new Map(userPayments.map((p) => [p.gatewayOrderId || p.id, p]));

  // Index OTP order statuses so unfinished/cancelled OTP orders never falsely show as Completed
  const otpItems = ((sbOtpOrdersRes as { data?: { value?: { items?: Array<{ id: string; userId: string; status: string }> } } })?.data?.value?.items || [])
    .filter((o) => o.userId === userId);
  const otpStatusById = new Map(otpItems.map((o) => [o.id, o.status]));

  // Merge transactions from Supabase transactions + gateway ledger + Firestore
  const txMap = new Map<string, TransactionDoc>();
  const sbTxList = (sbTxRes as { data?: any[] })?.data || [];
  for (const row of sbTxList) {
    const txType = normalizeTxType(row.type, row.description);
    const mapKey = txType === 'Deposit' ? (row.order_id || row.id) : row.id;
    const gwMeta = txType === 'Deposit' ? paymentByOrderId.get(row.order_id || row.id) : undefined;

    let txStatus: TransactionDoc['status'] =
      row.status === 'Completed' || row.status === 'Failed' ? row.status : 'Pending';
    if (txType === 'Order' && row.order_id && otpStatusById.has(row.order_id)) {
      const otpStatus = otpStatusById.get(row.order_id);
      if (otpStatus === 'received' || otpStatus === 'completed') {
        txStatus = 'Completed';
      } else if (otpStatus === 'cancelled' || otpStatus === 'expired') {
        txStatus = 'Failed';
      } else {
        txStatus = 'Pending';
      }
    }

    txMap.set(mapKey, {
      id: row.id,
      transactionId: row.order_id || row.id,
      userId: row.user_id,
      type: txType,
      amount: Number(row.amount || 0),
      status: txStatus,
      description: row.description || undefined,
      orderId: row.order_id || undefined,
      utr: gwMeta?.gatewayPaymentId,
      gatewayType: gwMeta?.gatewayType,
      paidAt: gwMeta?.paidAt || null,
      verifiedAt: gwMeta?.verifiedAt || null,
      balanceAfter: extractBalanceAfter(row.description),
      createdAt: row.created_at || null,
    });
  }

  // Ensure every gateway payment record (completed, pending, or failed) appears in history
  for (const p of userPayments) {
    const key = p.gatewayOrderId || p.id;
    const mappedStatus: TransactionDoc['status'] =
      p.status === 'Success' ? 'Completed' : p.status === 'Failed' ? 'Failed' : 'Pending';
    const existing = txMap.get(key);
    if (!existing) {
      txMap.set(key, {
        id: key,
        transactionId: key,
        userId: p.userId,
        type: 'Deposit',
        amount: Number(p.amount || 0),
        status: mappedStatus,
        description: p.gatewayPaymentId
          ? `FamPay ${p.gatewayType === 'invoice' ? 'Payment Link' : 'UPI QR'} Deposit • UTR ${p.gatewayPaymentId}`
          : `FamPay ${p.gatewayType === 'invoice' ? 'Payment Link' : 'UPI QR'} Deposit`,
        orderId: key,
        utr: p.gatewayPaymentId,
        gatewayType: p.gatewayType,
        paidAt: p.paidAt || null,
        verifiedAt: p.verifiedAt || null,
        createdAt: p.verifiedAt || p.createdAt || null,
      });
    } else {
      existing.utr = existing.utr || p.gatewayPaymentId;
      existing.gatewayType = existing.gatewayType || p.gatewayType;
      existing.paidAt = existing.paidAt || p.paidAt || null;
      existing.verifiedAt = existing.verifiedAt || p.verifiedAt || null;
    }
  }

  // Merge orders so users also see when & which service order spent wallet balance
  const orderMap = new Map<string, OrderDoc>();
  const sbOrders = (sbOrdersRes as { data?: any[] })?.data || [];
  for (const row of sbOrders) {
    orderMap.set(row.id, {
      id: row.id,
      orderId: row.id,
      userId: row.user_id,
      serviceId: row.service_id,
      serviceName: row.service_name,
      category: row.category || 'SMM',
      target: row.target,
      quantity: Number(row.quantity || 0),
      totalAmount: Number(row.total_amount || 0),
      status: row.status || 'Pending',
      createdAt: row.created_at || null,
      updatedAt: row.updated_at || null,
    });
  }

  if (fsOrdersSnap && fsOrdersSnap.docs) {
    for (const d of fsOrdersSnap.docs) {
      const data = d.data() as Omit<OrderDoc, 'id'>;
      const key = data.orderId || d.id;
      if (!orderMap.has(key)) {
        orderMap.set(key, { id: d.id, ...data });
      }
    }
  }

  const orders = Array.from(orderMap.values()).sort(
    (a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
  );

  for (const ord of orders) {
    const key = ord.orderId || ord.id;
    const orderTxStatus: TransactionDoc['status'] =
      ord.status === 'Failed' || ord.status === 'Cancelled' || ord.status === 'Refunded'
        ? 'Failed'
        : ord.status === 'Pending' || ord.status === 'Processing'
        ? 'Pending'
        : 'Completed';

    let hasTx = false;
    for (const t of txMap.values()) {
      if ((t.orderId === key || t.transactionId === key) && t.type === 'Order') {
        hasTx = true;
        if (orderTxStatus !== 'Completed') {
          t.status = orderTxStatus;
        }
      }
    }

    if (!hasTx) {
      txMap.set(`ORD-${key}`, {
        id: `ORD-${key}`,
        transactionId: key,
        userId: ord.userId,
        type: 'Order',
        amount: Number(ord.totalAmount || 0),
        status: orderTxStatus,
        description: `${ord.serviceName} × ${Number(ord.quantity || 0).toLocaleString()}`,
        orderId: key,
        createdAt: ord.createdAt || null,
      });
    }
  }

  if (fsTxSnap && fsTxSnap.docs) {
    for (const d of fsTxSnap.docs) {
      const data = d.data() as Omit<TransactionDoc, 'id'>;
      const key = data.transactionId || d.id;
      if (!txMap.has(key)) {
        txMap.set(key, { id: d.id, ...data });
      }
    }
  }

  const transactions = Array.from(txMap.values()).sort(
    (a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
  );

  return { wallet, transactions, payments: userPayments, orders };
}

export async function fetchAllPaymentRecords(): Promise<PaymentDoc[]> {
  const map = new Map<string, PaymentDoc>();

  // 1. Fetch from server-side /api/payments/list?scope=all (bypasses RLS via service_role)
  try {
    const idToken = await auth.currentUser?.getIdToken().catch(() => null);
    if (idToken) {
      const res = await fetch(`${getApiBase()}/api/payments/list?scope=all`, {
        headers: { Authorization: `Bearer ${idToken}` },
      }).catch(() => null);
      if (res?.ok) {
        const json = (await res.json().catch(() => null)) as { data?: PaymentDoc[] } | null;
        for (const p of json?.data || []) {
          map.set(p.gatewayOrderId || p.id, {
            ...p,
            currency: p.currency || 'INR',
          });
        }
      }
    }
  } catch {
    // ignore
  }

  // 2. Fallback/merge Firestore payments collection with timeout
  try {
    const snap = await Promise.race([
      getDocs(collection(db, 'payments')),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
    ]);
    if (snap && snap.docs) {
      for (const d of snap.docs) {
        const p = { id: d.id, ...(d.data() as Omit<PaymentDoc, 'id'>) } as PaymentDoc;
        if (!map.has(p.gatewayOrderId || p.id)) {
          map.set(p.gatewayOrderId || p.id, p);
        }
      }
    }
  } catch {
    // ignore
  }

  return Array.from(map.values()).sort((a, b) => {
    const ta =
      typeof a.createdAt === 'string'
        ? new Date(a.createdAt).getTime()
        : ((a.createdAt as any)?.seconds || 0) * 1000;
    const tb =
      typeof b.createdAt === 'string'
        ? new Date(b.createdAt).getTime()
        : ((b.createdAt as any)?.seconds || 0) * 1000;
    return tb - ta;
  });
}

export async function createDepositOrder(params: {
  amount: number;
  mode?: 'qr' | 'invoice';
  customerName?: string;
}): Promise<CreatedDepositOrder> {
  const res = await callPaymentApi<{
    status: string;
    mode: 'qr' | 'invoice';
    data: Omit<CreatedDepositOrder, 'mode'>;
  }>('/api/payments/create', {
    method: 'POST',
    body: params,
  });

  return {
    mode: res.mode,
    ...res.data,
  };
}

export async function verifyDepositPayment(params: {
  utr?: string;
  transactionId?: string;
  invoiceId?: string;
}): Promise<VerifyDepositResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${await getIdTokenOrThrow()}`,
  };

  const res = await fetch(`${getApiBase()}/api/payments/verify`, {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      'Payment verification backend (/api/payments/verify) is unavailable on static hosting.'
    );
  }

  return (await res.json()) as VerifyDepositResponse;
}

export async function pollDepositStatus(params: {
  transactionId?: string;
  invoiceId?: string;
}): Promise<VerifyDepositResponse> {
  const qs = new URLSearchParams();
  if (params.transactionId) qs.set('transactionId', params.transactionId);
  if (params.invoiceId) qs.set('invoiceId', params.invoiceId);

  const res = await fetch(`${getApiBase()}/api/payments/status?${qs.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${await getIdTokenOrThrow()}`,
    },
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('Payment status API unavailable.');
  }

  return (await res.json()) as VerifyDepositResponse;
}

export interface AdminWalletSummary {
  userId: string;
  userName: string;
  userEmail: string;
  availableBalance: number;
  totalDeposits: number;
  totalSpending: number;
  updatedAt?: string;
}

export interface DirectoryUserRecord {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  registered?: boolean;
  registeredAt?: string;
  lastSeenAt?: string;
}

export async function syncUserToDirectory(params: {
  uid: string;
  email?: string | null;
  displayName?: string | null;
}): Promise<void> {
  if (!params.uid || !params.email) return;
  try {
    const { data } = await supabase
      .from('admin_settings')
      .select('value')
      .eq('key', 'user_directory')
      .maybeSingle();

    const current = ((data?.value as Record<string, DirectoryUserRecord>) || {}) as Record<
      string,
      DirectoryUserRecord
    >;
    const existing = current[params.uid];
    const cleanEmail = params.email.trim();
    const cleanName = (params.displayName || existing?.displayName || cleanEmail.split('@')[0]).trim();

    if (
      existing &&
      existing.email === cleanEmail &&
      existing.displayName === cleanName
    ) {
      return;
    }

    const updated = {
      ...current,
      [params.uid]: {
        ...existing,
        uid: params.uid,
        email: cleanEmail,
        displayName: cleanName,
        lastSeenAt: new Date().toISOString(),
      },
    };

    await supabase.from('admin_settings').upsert(
      {
        key: 'user_directory',
        value: updated,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );
  } catch {
    // Non-blocking directory sync
  }
}

const REGISTERED_DEVICE_KEY = 'vp_has_registered_account';

export function markRegisteredOnDevice(): void {
  try {
    localStorage.setItem(REGISTERED_DEVICE_KEY, '1');
  } catch {
    // ignore storage restriction
  }
}

export function hasRegisteredOnDevice(): boolean {
  try {
    if (localStorage.getItem(REGISTERED_DEVICE_KEY) === '1') {
      return true;
    }
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('vp_reg_') && localStorage.getItem(k) === '1') {
        localStorage.setItem(REGISTERED_DEVICE_KEY, '1');
        return true;
      }
    }
  } catch {
    // ignore
  }
  return false;
}

export async function checkUserRegistrationStatus(
  uid: string,
  email?: string | null
): Promise<boolean> {
  if (!uid) return false;
  if (email && email.toLowerCase() === 'vinayaksharmaji43@gmail.com') {
    try {
      localStorage.setItem(`vp_reg_${uid}`, '1');
    } catch {
      // ignore
    }
    markRegisteredOnDevice();
    return true;
  }

  try {
    if (localStorage.getItem(`vp_reg_${uid}`) === '1') {
      markRegisteredOnDevice();
      return true;
    }
  } catch {
    // ignore
  }

  try {
    const idToken = await auth.currentUser?.getIdToken().catch(() => null);
    if (idToken) {
      const apiRes = await fetch(`${getApiBase()}/api/me/registration-status`, {
        headers: { Authorization: `Bearer ${idToken}` },
      }).catch(() => null);
      if (apiRes?.ok) {
        const json = (await apiRes.json().catch(() => null)) as { registered?: boolean } | null;
        if (json?.registered === true) {
          try {
            localStorage.setItem(`vp_reg_${uid}`, '1');
          } catch {
            // ignore
          }
          markRegisteredOnDevice();
          return true;
        }
      }
    }

    const [{ data: dirData }, { data: walletData }] = await Promise.all([
      supabase
        .from('admin_settings')
        .select('value')
        .eq('key', 'user_directory')
        .maybeSingle(),
      supabase.from('wallets').select('user_id').eq('user_id', uid).maybeSingle(),
    ]);

    const dirMap = (dirData?.value as Record<string, DirectoryUserRecord>) || {};
    const entry = dirMap[uid];

    if (entry?.registered === true || Boolean(walletData?.user_id)) {
      try {
        localStorage.setItem(`vp_reg_${uid}`, '1');
      } catch {
        // ignore
      }
      markRegisteredOnDevice();
      return true;
    }
  } catch {
    // ignore transient lookup failure
  }

  // Fallback check Firestore users doc if configured
  try {
    const snap = await Promise.race([
      getDoc(doc(db, 'users', uid)),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    if (snap && snap.exists() && (snap.data() as { registered?: boolean })?.registered === true) {
      try {
        localStorage.setItem(`vp_reg_${uid}`, '1');
      } catch {
        // ignore
      }
      markRegisteredOnDevice();
      return true;
    }
  } catch {
    // ignore
  }

  return false;
}

export async function completeGoogleRegistration(params: {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  const cleanEmail = params.email.trim();
  const cleanName = params.displayName.trim() || cleanEmail.split('@')[0];
  const cleanPhone = (params.phone || '').trim();

  // 1. Register via authenticated server endpoint (/api/me/register)
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  let serverRegistered = false;
  if (idToken) {
    const apiRes = await fetch(`${getApiBase()}/api/me/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ displayName: cleanName }),
    }).catch(() => null);
    if (apiRes) {
      const ct = apiRes.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const payload = (await apiRes.json().catch(() => null)) as { error?: string } | null;
        if (!apiRes.ok) {
          throw new Error(payload?.error || 'Failed to complete registration');
        }
        serverRegistered = true;
      }
    }
  }

  // Fallback to direct Supabase only if no API server is available
  if (!serverRegistered) {
    const { data } = await supabase
      .from('admin_settings')
      .select('value')
      .eq('key', 'user_directory')
      .maybeSingle();

    const current = ((data?.value as Record<string, DirectoryUserRecord>) || {}) as Record<
      string,
      DirectoryUserRecord
    >;

    const nextDir = {
      ...current,
      [params.uid]: {
        ...(current[params.uid] || {}),
        uid: params.uid,
        email: cleanEmail,
        displayName: cleanName,
        phone: cleanPhone,
        registered: true,
        registeredAt: current[params.uid]?.registeredAt || nowIso,
        lastSeenAt: nowIso,
      },
    };

    const { error: dirErr } = await supabase.from('admin_settings').upsert(
      {
        key: 'user_directory',
        value: nextDir,
        updated_at: nowIso,
      },
      { onConflict: 'key' }
    );

    if (dirErr) {
      throw new Error(dirErr.message);
    }

    await supabase.from('wallets').upsert(
      {
        user_id: params.uid,
        available_balance: 0,
        total_deposits: 0,
        total_spending: 0,
        currency: 'INR',
        updated_at: nowIso,
      },
      { onConflict: 'user_id', ignoreDuplicates: true }
    );
  }

  // 3. Cache locally so future loads are instant & stay logged in
  try {
    localStorage.setItem(`vp_reg_${params.uid}`, '1');
  } catch {
    // ignore
  }
  markRegisteredOnDevice();

  // 4. Best-effort Firestore profile sync (non-blocking)
  Promise.race([
    setDoc(
      doc(db, 'users', params.uid),
      {
        uid: params.uid,
        email: cleanEmail,
        displayName: cleanName,
        phone: cleanPhone,
        registered: true,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    ),
    new Promise((resolve) => setTimeout(resolve, 2000)),
  ]).catch(() => undefined);
}

export async function fetchAllWalletsForAdmin(): Promise<AdminWalletSummary[]> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (idToken) {
    const [wRes, uRes] = await Promise.all([
      fetch(`${getApiBase()}/api/admin/data/wallets`, {
        headers: { Authorization: `Bearer ${idToken}` },
      }).catch(() => null),
      fetch(`${getApiBase()}/api/admin/data/users`, {
        headers: { Authorization: `Bearer ${idToken}` },
      }).catch(() => null),
    ]);
    if (wRes?.ok) {
      const wJson = (await wRes.json().catch(() => null)) as { data?: any[] } | null;
      const uJson = uRes?.ok
        ? ((await uRes.json().catch(() => null)) as { data?: any[] } | null)
        : null;
      const userMap = new Map<string, { name: string; email: string }>();
      for (const u of uJson?.data || []) {
        if (u?.uid) {
          userMap.set(u.uid, {
            name: u.displayName || 'Vault User',
            email: u.email || u.uid,
          });
        }
      }
      const walletMap = new Map<string, AdminWalletSummary>();
      for (const w of wJson?.data || []) {
        const info = userMap.get(w.user_id);
        walletMap.set(w.user_id, {
          userId: w.user_id,
          userName: info?.name || 'Vault User',
          userEmail: info?.email || w.user_id,
          availableBalance: Number(w.available_balance || 0),
          totalDeposits: Number(w.total_deposits || 0),
          totalSpending: Number(w.total_spending || 0),
          updatedAt: w.updated_at || undefined,
        });
      }
      for (const [uid, info] of userMap.entries()) {
        if (!walletMap.has(uid)) {
          walletMap.set(uid, {
            userId: uid,
            userName: info.name,
            userEmail: info.email,
            availableBalance: 0,
            totalDeposits: 0,
            totalSpending: 0,
          });
        }
      }
      return Array.from(walletMap.values()).sort(
        (a, b) => b.availableBalance - a.availableBalance || b.totalDeposits - a.totalDeposits
      );
    }
  }

  const [sbWalletsRes, sbLedgerRes, sbDirRes, fsUsersSnap, fsWalletsSnap] = await Promise.all([
    Promise.resolve(supabase.from('wallets').select('*')).catch(() => ({ data: null })),
    Promise.resolve(
      supabase
        .from('admin_settings')
        .select('value')
        .eq('key', 'payment_gateway_ledger')
        .maybeSingle()
    ).catch(() => ({ data: null })),
    Promise.resolve(
      supabase
        .from('admin_settings')
        .select('value')
        .eq('key', 'user_directory')
        .maybeSingle()
    ).catch(() => ({ data: null })),
    Promise.race([
      getDocs(collection(db, 'users')),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
    ]).catch(() => null),
    Promise.race([
      getDocs(collection(db, 'wallets')),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
    ]).catch(() => null),
  ]);

  const userInfo = new Map<string, { name: string; email: string }>();

  const dirMap = ((sbDirRes as { data?: { value?: Record<string, DirectoryUserRecord> } })?.data
    ?.value || {}) as Record<string, DirectoryUserRecord>;
  for (const entry of Object.values(dirMap)) {
    if (entry?.uid) {
      userInfo.set(entry.uid, {
        name: entry.displayName || 'Vault User',
        email: entry.email || 'N/A',
      });
    }
  }

  if (fsUsersSnap && fsUsersSnap.docs) {
    for (const d of fsUsersSnap.docs) {
      const u = d.data() as UserProfile;
      userInfo.set(d.id, {
        name: u.displayName || 'Vault User',
        email: u.email || 'N/A',
      });
    }
  }

  const ledgerPayments = ((sbLedgerRes as { data?: { value?: { payments?: PaymentDoc[] } } })
    ?.data?.value?.payments || []) as PaymentDoc[];
  for (const p of ledgerPayments) {
    if (p.userId && p.userEmail && !userInfo.has(p.userId)) {
      userInfo.set(p.userId, {
        name: p.userEmail.split('@')[0],
        email: p.userEmail,
      });
    }
  }

  const walletMap = new Map<string, AdminWalletSummary>();

  const sbWallets = ((sbWalletsRes as { data?: any[] })?.data || []) as any[];
  for (const w of sbWallets) {
    const info = userInfo.get(w.user_id);
    walletMap.set(w.user_id, {
      userId: w.user_id,
      userName: info?.name || (info?.email ? info.email.split('@')[0] : 'Vault User'),
      userEmail: info?.email || w.user_id,
      availableBalance: Number(w.available_balance || 0),
      totalDeposits: Number(w.total_deposits || 0),
      totalSpending: Number(w.total_spending || 0),
      updatedAt: w.updated_at || undefined,
    });
  }

  if (fsWalletsSnap && fsWalletsSnap.docs) {
    for (const d of fsWalletsSnap.docs) {
      if (!walletMap.has(d.id)) {
        const fw = d.data() as WalletDoc;
        const info = userInfo.get(d.id);
        walletMap.set(d.id, {
          userId: d.id,
          userName: info?.name || 'Vault User',
          userEmail: info?.email || d.id,
          availableBalance: Number(fw.availableBalance || 0),
          totalDeposits: Number(fw.totalDeposits || 0),
          totalSpending: Number(fw.totalSpending || 0),
        });
      }
    }
  }

  for (const [uid, info] of userInfo.entries()) {
    if (!walletMap.has(uid)) {
      walletMap.set(uid, {
        userId: uid,
        userName: info.name,
        userEmail: info.email,
        availableBalance: 0,
        totalDeposits: 0,
        totalSpending: 0,
      });
    }
  }

  return Array.from(walletMap.values()).sort(
    (a, b) => b.availableBalance - a.availableBalance || b.totalDeposits - a.totalDeposits
  );
}

export async function fetchUserTransactionsForAdmin(
  userId: string
): Promise<AdminWalletTransaction[]> {
  const { transactions } = await fetchUserWalletAndTransactions(userId);
  return transactions.map((tx) => ({
    id: tx.id,
    transactionId: tx.transactionId,
    userId: tx.userId,
    type: tx.type,
    amount: tx.amount,
    status: tx.status,
    description: tx.description,
    orderId: tx.orderId,
    createdAt: tx.createdAt,
  }));
}

export async function resolveTargetUserId(identifier: string): Promise<{
  uid: string;
  email?: string;
  displayName?: string;
}> {
  const raw = identifier.trim();
  if (!raw) {
    throw new Error('Please enter a User UID or Email address.');
  }

  if (!raw.includes('@')) {
    return { uid: raw };
  }

  const targetEmail = raw.toLowerCase();
  const allWallets = await fetchAllWalletsForAdmin();
  const matchedWallet = allWallets.find(
    (w) => (w.userEmail || '').toLowerCase() === targetEmail
  );
  if (matchedWallet) {
    return {
      uid: matchedWallet.userId,
      email: matchedWallet.userEmail,
      displayName: matchedWallet.userName,
    };
  }

  throw new Error(
    `No user found with email "${raw}". Have the user sign in once or paste their exact User UID.`
  );
}

export async function executeAdminWalletAdjustment(params: {
  userId: string;
  adjustType: 'credit' | 'debit';
  amount: number;
  reason?: string;
  adminEmail: string;
}): Promise<{ newBalance: number; resolvedUserId: string }> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (idToken) {
    const res = await fetch(`${getApiBase()}/api/admin/wallets/adjust`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        userId: params.userId,
        adjustType: params.adjustType,
        amount: params.amount,
        reason: params.reason,
      }),
    });
    const json = (await res.json().catch(() => null)) as {
      newBalance?: number;
      resolvedUserId?: string;
      error?: string;
    } | null;
    if (!res.ok) {
      throw new Error(json?.error || 'Failed to adjust wallet balance');
    }
    return {
      newBalance: Number(json?.newBalance || 0),
      resolvedUserId: String(json?.resolvedUserId || params.userId),
    };
  }

  const resolved = await resolveTargetUserId(params.userId);
  const targetUid = resolved.uid;

  const { data: existing } = await supabase
    .from('wallets')
    .select('*')
    .eq('user_id', targetUid)
    .maybeSingle();

  const curBal = Number(existing?.available_balance || 0);
  const curDeposits = Number(existing?.total_deposits || 0);
  const curSpending = Number(existing?.total_spending || 0);

  let newBal = curBal;
  let newDeposits = curDeposits;
  if (params.adjustType === 'credit') {
    newBal = Math.round((curBal + params.amount) * 100) / 100;
    newDeposits = Math.round((curDeposits + params.amount) * 100) / 100;
  } else {
    if (curBal < params.amount) {
      throw new Error(
        `Insufficient wallet balance. Current balance is ₹${curBal.toFixed(2)}.`
      );
    }
    newBal = Math.round((curBal - params.amount) * 100) / 100;
  }

  const nowIso = new Date().toISOString();
  const { error: walletErr } = await supabase.from('wallets').upsert(
    {
      user_id: targetUid,
      available_balance: newBal,
      total_deposits: newDeposits,
      total_spending: curSpending,
      currency: 'INR',
      updated_at: nowIso,
    },
    { onConflict: 'user_id' }
  );

  if (walletErr) {
    throw new Error(walletErr.message);
  }

  const cleanReason =
    (params.reason || '').trim() ||
    (params.adjustType === 'credit' ? 'Manual Admin Funds Added' : 'Manual Admin Deduction');

  const txId = `TX-ADJ-${Date.now().toString().slice(-6)}`;
  const { error: txErr } = await supabase.from('transactions').insert({
    id: txId,
    user_id: targetUid,
    type: 'adjustment',
    amount: params.amount,
    status: 'Completed',
    description: `Admin ${params.adjustType === 'credit' ? 'Manual Credit' : 'Manual Debit'} (${params.adminEmail}): ${cleanReason}`,
    order_id: txId,
    created_at: nowIso,
  });

  if (txErr) {
    throw new Error(txErr.message);
  }

  return { newBalance: newBal, resolvedUserId: targetUid };
}

export async function fetchAllOrdersForAdmin(): Promise<AdminOrderDoc[]> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (idToken) {
    const res = await fetch(`${getApiBase()}/api/admin/data/overview`, {
      headers: { Authorization: `Bearer ${idToken}` },
    }).catch(() => null);
    // Use dedicated orders endpoint or overview
    if (res?.ok) {
      const ordersRes = await fetch(`${getApiBase()}/api/admin/data/orders`, {
        headers: { Authorization: `Bearer ${idToken}` },
      }).catch(() => null);
      if (ordersRes?.ok) {
        const json = (await ordersRes.json().catch(() => null)) as { data?: any[] } | null;
        if (Array.isArray(json?.data)) {
          return json.data.map((row: any) => ({
            id: row.id,
            orderId: row.id,
            userId: row.user_id,
            serviceId: row.service_id,
            serviceName: row.service_name,
            category: row.category || 'General',
            target: row.target,
            quantity: Number(row.quantity || 0),
            totalAmount: Number(row.total_amount || 0),
            providerOrderId: row.provider_order_id || undefined,
            providerStatus: row.provider_status || undefined,
            status: (row.status || 'Pending') as OrderStatus,
            idempotencyKey: row.idempotency_key || undefined,
            createdAt: row.created_at || null,
            updatedAt: row.updated_at || null,
          }));
        }
      }
    }
  }

  const [sbOrdersRes, sbSettingsRes, fsOrdersSnap] = await Promise.all([
    Promise.resolve(
      supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(500)
    ).catch(() => ({ data: null })),
    Promise.resolve(
      supabase
        .from('admin_settings')
        .select('key,value')
        .in('key', ['user_directory', 'order_provider_meta'])
    ).catch(() => ({ data: null })),
    Promise.race([
      getDocs(collection(db, 'orders')),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]).catch(() => null),
  ]);

  const settingsRows = ((sbSettingsRes as { data?: Array<{ key: string; value: any }> })?.data ||
    []) as Array<{ key: string; value: any }>;
  const dirMap = (settingsRows.find((r) => r.key === 'user_directory')?.value ||
    {}) as Record<string, DirectoryUserRecord>;
  const providerMetaMap = (settingsRows.find((r) => r.key === 'order_provider_meta')?.value ||
    {}) as Record<string, Record<string, any>>;

  const orderMap = new Map<string, AdminOrderDoc>();
  const sbOrders = ((sbOrdersRes as { data?: any[] })?.data || []) as any[];
  for (const row of sbOrders) {
    const userRec = dirMap[row.user_id];
    const pMeta = providerMetaMap[row.id] || {};
    orderMap.set(row.id, {
      id: row.id,
      orderId: row.id,
      userId: row.user_id,
      userEmail: userRec?.email,
      userName: userRec?.displayName,
      serviceId: row.service_id,
      serviceName: row.service_name,
      category: row.category || 'General',
      target: row.target,
      quantity: Number(row.quantity || 0),
      totalAmount: Number(row.total_amount || 0),
      providerCost: typeof pMeta.providerCost === 'number' ? pMeta.providerCost : undefined,
      providerRateUSD:
        typeof pMeta.providerRateUSD === 'number' ? pMeta.providerRateUSD : undefined,
      exchangeRate: typeof pMeta.exchangeRate === 'number' ? pMeta.exchangeRate : undefined,
      expectedProfit:
        typeof pMeta.expectedProfit === 'number' ? pMeta.expectedProfit : undefined,
      markupPercent: typeof pMeta.markupPercent === 'number' ? pMeta.markupPercent : undefined,
      providerOrderId: pMeta.providerOrderId ? String(pMeta.providerOrderId) : undefined,
      providerKey: pMeta.providerKey,
      providerName: pMeta.providerName,
      providerStatus: pMeta.providerStatus,
      providerError: pMeta.providerError || undefined,
      startCount: pMeta.startCount,
      remains: pMeta.remains,
      dispatchedAt: pMeta.dispatchedAt,
      lastCheckedAt: pMeta.lastCheckedAt,
      providerCompletedAt: pMeta.providerCompletedAt,
      status: (row.status || 'Pending') as OrderStatus,
      idempotencyKey: row.idempotency_key || undefined,
      createdAt: row.created_at || null,
      updatedAt: row.updated_at || null,
    });
  }

  if (fsOrdersSnap && (fsOrdersSnap as any).docs) {
    for (const d of (fsOrdersSnap as any).docs) {
      const o = { id: d.id, ...(d.data() as Omit<AdminOrderDoc, 'id'>) } as AdminOrderDoc;
      if (!orderMap.has(o.orderId || o.id)) {
        orderMap.set(o.orderId || o.id, o);
      }
    }
  }

  return Array.from(orderMap.values()).sort(
    (a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
  );
}

export async function dispatchOrderToProviderApi(orderId: string): Promise<{
  success: boolean;
  alreadyDispatched?: boolean;
  orderId: string;
  providerOrderId?: string;
  providerKey?: 'notpanel' | 'primesmm' | 'smmvault' | 'manual';
  providerName?: string;
  providerStatus?: string;
  status?: OrderStatus;
  error?: string;
}> {
  return callPaymentApi('/api/admin/orders/dispatch', {
    method: 'POST',
    body: { orderId },
  });
}

export async function syncOrderStatusWithProviderApi(orderId: string): Promise<{
  success: boolean;
  orderId: string;
  providerOrderId?: string;
  providerStatus?: string;
  providerCompleted?: boolean;
  providerCompletedAt?: string;
  startCount?: string;
  remains?: string;
  lastCheckedAt?: string;
  status?: OrderStatus;
  error?: string;
}> {
  return callPaymentApi('/api/admin/orders/sync-status', {
    method: 'POST',
    body: { orderId },
  });
}

export async function syncAllOrderStatusesWithProviderApi(options?: {
  force?: boolean;
  limit?: number;
}): Promise<{
  success: boolean;
  checkedCount: number;
  updatedCount: number;
  completedOnProviderCount: number;
  updates: Array<{
    orderId: string;
    providerOrderId: string;
    providerStatus: string;
    providerCompleted: boolean;
    providerCompletedAt?: string;
    startCount?: string;
    remains?: string;
    lastCheckedAt: string;
  }>;
  error?: string;
}> {
  return callPaymentApi('/api/admin/orders/sync-all', {
    method: 'POST',
    body: options || {},
  });
}

export async function updateAdminOrderStatus(
  orderId: string,
  newStatus: OrderStatus
): Promise<void> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (idToken) {
    const res = await fetch(`${getApiBase()}/api/admin/orders/status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ orderId, status: newStatus }),
    });
    if (!res.ok) {
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(json?.error || 'Failed to update order status');
    }
    return;
  }

  const nowIso = new Date().toISOString();
  const dbStatus = newStatus === 'Refunded' ? 'Cancelled' : newStatus;
  const { error } = await supabase
    .from('orders')
    .update({ status: dbStatus, updated_at: nowIso })
    .eq('id', orderId);

  if (error) {
    throw new Error(error.message);
  }

  Promise.race([
    updateDoc(doc(db, 'orders', orderId), {
      status: newStatus,
      updatedAt: serverTimestamp(),
    }),
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ]).catch(() => undefined);
}

export async function fetchAllUsersForAdmin(): Promise<UserProfile[]> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (idToken) {
    const res = await fetch(`${getApiBase()}/api/admin/data/users`, {
      headers: { Authorization: `Bearer ${idToken}` },
    }).catch(() => null);
    if (res?.ok) {
      const json = (await res.json().catch(() => null)) as { data?: UserProfile[] } | null;
      if (Array.isArray(json?.data)) {
        return json.data;
      }
    }
  }

  const [sbDirRes, sbWalletsRes, sbLedgerRes, fsUsersSnap] = await Promise.all([
    Promise.resolve(
      supabase
        .from('admin_settings')
        .select('value')
        .eq('key', 'user_directory')
        .maybeSingle()
    ).catch(() => ({ data: null })),
    Promise.resolve(supabase.from('wallets').select('user_id,updated_at')).catch(() => ({
      data: null,
    })),
    Promise.resolve(
      supabase
        .from('admin_settings')
        .select('value')
        .eq('key', 'payment_gateway_ledger')
        .maybeSingle()
    ).catch(() => ({ data: null })),
    Promise.race([
      getDocs(collection(db, 'users')),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]).catch(() => null),
  ]);

  const userMap = new Map<string, UserProfile>();

  // 1. Firestore users (authoritative for role/status/photoURL when accessible)
  if (fsUsersSnap && (fsUsersSnap as any).docs) {
    for (const d of (fsUsersSnap as any).docs) {
      const data = d.data() as UserProfile;
      const uid = data.uid || d.id;
      userMap.set(uid, {
        uid,
        email: data.email || '',
        displayName: data.displayName || 'Vault User',
        photoURL: data.photoURL || '',
        role:
          data.email?.toLowerCase() === 'vinayaksharmaji43@gmail.com'
            ? 'super_admin'
            : data.role || 'user',
        status: data.status === 'suspended' ? 'suspended' : 'active',
        notificationsEnabled: data.notificationsEnabled ?? true,
        emailAlerts: data.emailAlerts ?? true,
        createdAt: data.createdAt || data.updatedAt || null,
        updatedAt: data.updatedAt || null,
      });
    }
  }

  // 2. Supabase user_directory (always populated on login/registration)
  const dirMap = ((sbDirRes as { data?: { value?: Record<string, DirectoryUserRecord> } })?.data
    ?.value || {}) as Record<string, DirectoryUserRecord>;
  for (const [uid, entry] of Object.entries(dirMap)) {
    const key = entry?.uid || uid;
    if (!key) continue;
    const existing = userMap.get(key);
    const email = existing?.email || entry.email || '';
    const isSuperAdmin = email.toLowerCase() === 'vinayaksharmaji43@gmail.com';
    if (existing) {
      if (!existing.createdAt && (entry.registeredAt || entry.lastSeenAt)) {
        existing.createdAt = entry.registeredAt || entry.lastSeenAt || null;
      }
      if (!existing.displayName && entry.displayName) {
        existing.displayName = entry.displayName;
      }
    } else {
      userMap.set(key, {
        uid: key,
        email: email || key,
        displayName: entry.displayName || (email ? email.split('@')[0] : 'Vault User'),
        photoURL: '',
        role: isSuperAdmin ? 'super_admin' : 'user',
        status: 'active',
        notificationsEnabled: true,
        emailAlerts: true,
        createdAt: entry.registeredAt || entry.lastSeenAt || null,
        updatedAt: entry.lastSeenAt || null,
      });
    }
  }

  // 3. Supabase payment ledger emails (for any depositor missing from directory)
  const ledgerPayments = ((sbLedgerRes as { data?: { value?: { payments?: PaymentDoc[] } } })
    ?.data?.value?.payments || []) as PaymentDoc[];
  for (const p of ledgerPayments) {
    if (p.userId && !userMap.has(p.userId)) {
      const email = p.userEmail || p.userId;
      userMap.set(p.userId, {
        uid: p.userId,
        email,
        displayName: p.userEmail ? p.userEmail.split('@')[0] : 'Vault User',
        photoURL: '',
        role: email.toLowerCase() === 'vinayaksharmaji43@gmail.com' ? 'super_admin' : 'user',
        status: 'active',
        notificationsEnabled: true,
        emailAlerts: true,
        createdAt: (p.createdAt as string) || null,
      });
    }
  }

  // 4. Supabase wallets (for any wallet owner missing from directory/Firestore)
  const sbWallets = ((sbWalletsRes as { data?: Array<{ user_id: string; updated_at?: string }> })
    ?.data || []) as Array<{ user_id: string; updated_at?: string }>;
  for (const w of sbWallets) {
    if (w.user_id && !userMap.has(w.user_id)) {
      userMap.set(w.user_id, {
        uid: w.user_id,
        email: w.user_id,
        displayName: 'Vault User',
        photoURL: '',
        role: 'user',
        status: 'active',
        notificationsEnabled: true,
        emailAlerts: true,
        createdAt: w.updated_at || null,
      });
    }
  }

  return Array.from(userMap.values()).sort(
    (a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
  );
}

export async function fetchAdminOverviewMetrics(): Promise<{
  stats: AdminDashboardStats;
  recentOrders: AdminOrderDoc[];
  recentUsers: UserProfile[];
  pendingApprovalsCount: number;
  pendingTickets: AdminSupportTicket[];
  recentActivity?: Array<{
    id: string;
    type: string;
    userEmail?: string;
    status: string;
    description: string;
    createdAt: string;
  }>;
}> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (idToken) {
    const res = await fetch(`${getApiBase()}/api/admin/data/overview`, {
      headers: { Authorization: `Bearer ${idToken}` },
    }).catch(() => null);
    if (res?.ok) {
      const json = (await res.json().catch(() => null)) as {
        status?: string;
        stats?: AdminDashboardStats;
        recentOrders?: AdminOrderDoc[];
        recentUsers?: UserProfile[];
        pendingApprovalsCount?: number;
        pendingTickets?: AdminSupportTicket[];
        recentActivity?: Array<{
          id: string;
          type: string;
          userEmail?: string;
          status: string;
          description: string;
          createdAt: string;
        }>;
      } | null;
      if (json?.status === 'success' && json.stats) {
        return {
          stats: json.stats,
          recentOrders: json.recentOrders || [],
          recentUsers: json.recentUsers || [],
          pendingApprovalsCount: Number(json.pendingApprovalsCount || 0),
          pendingTickets: json.pendingTickets || [],
          recentActivity: json.recentActivity || [],
        };
      }
    }
  }

  const [
    users,
    orders,
    wallets,
    sbPendingServicesRes,
    sbDepositTxRes,
    sbLedgerRes,
    fsImpRes,
    fsTicketsRes,
  ] = await Promise.all([
    fetchAllUsersForAdmin().catch(() => [] as UserProfile[]),
    fetchAllOrdersForAdmin().catch(() => [] as AdminOrderDoc[]),
    fetchAllWalletsForAdmin().catch(() => [] as AdminWalletSummary[]),
    Promise.resolve(
      supabase
        .from('services')
        .select('id', { count: 'exact', head: true })
        .eq('approved', false)
    ).catch(() => ({ count: 0 })),
    Promise.resolve(
      supabase
        .from('transactions')
        .select('amount,type,status')
        .in('type', ['deposit', 'adjustment'])
        .eq('status', 'Completed')
    ).catch(() => ({ data: null })),
    Promise.resolve(
      supabase
        .from('admin_settings')
        .select('value')
        .eq('key', 'payment_gateway_ledger')
        .maybeSingle()
    ).catch(() => ({ data: null })),
    Promise.race([
      getDocs(collection(db, 'importedServices')),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]).catch(() => null),
    Promise.race([
      getDocs(collection(db, 'supportTickets')),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]).catch(() => null),
  ]);

  const activeUsers = users.filter((u) => u.status === 'active').length;

  let pendingOrders = 0;
  let processingOrders = 0;
  let completedOrders = 0;
  let cancelledOrders = 0;
  let totalSales = 0;

  for (const o of orders) {
    const statusStr = String(o.status || 'Pending');
    if (statusStr === 'Pending') {
      pendingOrders++;
      totalSales += Number(o.totalAmount || 0);
    } else if (statusStr === 'Processing' || statusStr === 'In Progress') {
      processingOrders++;
      totalSales += Number(o.totalAmount || 0);
    } else if (statusStr === 'Completed') {
      completedOrders++;
      totalSales += Number(o.totalAmount || 0);
    } else if (statusStr === 'Cancelled' || statusStr === 'Failed' || statusStr === 'Refunded') {
      cancelledOrders++;
    }
  }

  let totalWalletBalance = 0;
  let walletDepositsSum = 0;
  for (const w of wallets) {
    totalWalletBalance += Math.max(0, Number(w.availableBalance || 0));
    walletDepositsSum += Math.max(0, Number(w.totalDeposits || 0));
  }

  // Cross-check verified deposits from Supabase transactions & gateway ledger so nothing is undercounted
  const sbTxList = ((sbDepositTxRes as { data?: Array<{ amount?: number; type?: string }> })?.data ||
    []) as Array<{ amount?: number; type?: string }>;
  const txDepositSum = sbTxList
    .filter((t) => t.type === 'deposit')
    .reduce((acc, t) => acc + Math.max(0, Number(t.amount || 0)), 0);

  const ledgerPayments = ((sbLedgerRes as { data?: { value?: { payments?: PaymentDoc[] } } })
    ?.data?.value?.payments || []) as PaymentDoc[];
  const ledgerSuccessSum = ledgerPayments
    .filter((p) => p.status === 'Success')
    .reduce((acc, p) => acc + Math.max(0, Number(p.amount || 0)), 0);

  const totalDeposits = Math.max(walletDepositsSum, txDepositSum, ledgerSuccessSum);

  let fsPendingApprovals = 0;
  if (fsImpRes && (fsImpRes as any).docs) {
    for (const d of (fsImpRes as any).docs) {
      if (d.data()?.status === 'Pending') fsPendingApprovals++;
    }
  }
  const sbPendingCount = Number((sbPendingServicesRes as { count?: number | null })?.count || 0);
  const pendingApprovalsCount = Math.max(sbPendingCount, fsPendingApprovals);

  const pendingTickets: AdminSupportTicket[] = [];
  if (fsTicketsRes && (fsTicketsRes as any).docs) {
    for (const d of (fsTicketsRes as any).docs) {
      const t = { id: d.id, ...d.data() } as AdminSupportTicket;
      if (t.status === 'Open' || t.status === 'In Progress') {
        pendingTickets.push(t);
      }
    }
    pendingTickets.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
  }

  return {
    stats: {
      totalUsers: users.length,
      activeUsers,
      totalOrders: orders.length,
      pendingOrders,
      processingOrders,
      completedOrders,
      cancelledOrders,
      totalDeposits: Math.round(totalDeposits * 100) / 100,
      totalWalletBalance: Math.round(totalWalletBalance * 100) / 100,
      totalSales: Math.round(totalSales * 100) / 100,
    },
    recentOrders: orders.slice(0, 5),
    recentUsers: users.slice(0, 5),
    pendingApprovalsCount,
    pendingTickets: pendingTickets.slice(0, 5),
  };
}

export interface PaymentMethodConfigItem {
  id: string;
  name: string;
  type: 'upi_qr' | 'upi_invoice' | 'bank_transfer' | 'manual_upi' | 'other';
  details?: string;
  minAmount: number;
  maxAmount: number;
  enabled: boolean;
}

export interface ActivityEventItem {
  id: string;
  type: string;
  userId?: string;
  userEmail?: string;
  status: 'Success' | 'Pending' | 'Failed' | 'Info';
  description: string;
  createdAt: string;
}

export async function fetchPaymentMethods(adminAll = false): Promise<PaymentMethodConfigItem[]> {
  const base = getApiBase();
  if (adminAll) {
    const idToken = await auth.currentUser?.getIdToken().catch(() => null);
    const res = await fetch(`${base}/api/admin/payment-methods`, {
      headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
    });
    const json = (await res.json().catch(() => null)) as { data?: PaymentMethodConfigItem[] } | null;
    if (!res.ok) throw new Error('Failed to load payment methods');
    return Array.isArray(json?.data) ? json.data : [];
  }
  const res = await fetch(`${base}/api/payment-methods`).catch(() => null);
  const json = res?.ok
    ? ((await res.json().catch(() => null)) as { data?: PaymentMethodConfigItem[] } | null)
    : null;
  return Array.isArray(json?.data) ? json.data : [];
}

export async function savePaymentMethods(
  methods: PaymentMethodConfigItem[]
): Promise<PaymentMethodConfigItem[]> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (!idToken) throw new Error('Authentication required');
  const res = await fetch(`${getApiBase()}/api/admin/payment-methods`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ methods }),
  });
  const json = (await res.json().catch(() => null)) as {
    data?: PaymentMethodConfigItem[];
    error?: string;
  } | null;
  if (!res.ok) throw new Error(json?.error || 'Failed to save payment methods');
  return Array.isArray(json?.data) ? json.data : methods;
}

export async function fetchAdminActivityEvents(): Promise<ActivityEventItem[]> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (!idToken) return [];
  const res = await fetch(`${getApiBase()}/api/admin/activity`, {
    headers: { Authorization: `Bearer ${idToken}` },
  }).catch(() => null);
  if (!res?.ok) return [];
  const json = (await res.json().catch(() => null)) as { data?: ActivityEventItem[] } | null;
  return Array.isArray(json?.data) ? json.data : [];
}

export interface BinanceGatewaySettings {
  enabled: boolean;
  payId: string;
  usdtTrc20Address: string;
  usdtBep20Address: string;
  usdtInrRate: number;
  minUsdtAmount: number;
  instructions?: string;
  updatedAt?: string;
  configured?: boolean;
}

export interface BinanceHealthStatus {
  configured: boolean;
  reachable: boolean;
  message: string;
}

export async function fetchBinanceSettings(): Promise<BinanceGatewaySettings> {
  const res = await fetch(`${getApiBase()}/api/payments/binance/settings`).catch(() => null);
  const json = res?.ok
    ? ((await res.json().catch(() => null)) as { data?: BinanceGatewaySettings } | null)
    : null;
  return (
    json?.data || {
      enabled: false,
      payId: '',
      usdtTrc20Address: '',
      usdtBep20Address: '',
      usdtInrRate: 88,
      minUsdtAmount: 1,
      configured: false,
    }
  );
}

export async function fetchBinanceHealth(): Promise<BinanceHealthStatus> {
  const res = await fetch(`${getApiBase()}/api/payments/binance/health`).catch(() => null);
  if (!res?.ok) {
    return {
      configured: false,
      reachable: false,
      message: 'Backend Binance route unreachable.',
    };
  }
  return (await res.json()) as BinanceHealthStatus;
}

export async function saveBinanceSettingsAdmin(
  payload: Partial<BinanceGatewaySettings>
): Promise<BinanceGatewaySettings> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (!idToken) throw new Error('Authentication required');
  const res = await fetch(`${getApiBase()}/api/payments/binance/settings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => null)) as {
    data?: BinanceGatewaySettings;
    error?: string;
  } | null;
  if (!res.ok) throw new Error(json?.error || 'Failed to save Binance settings');
  return json?.data as BinanceGatewaySettings;
}

export async function verifyBinanceDepositClient(params: {
  mode: 'pay' | 'deposit';
  referenceId: string;
  amountUsdt?: number;
}): Promise<{
  status: 'Success' | 'Pending' | 'Error';
  message: string;
  amountUsdt?: number;
  amountInr?: number;
  referenceId?: string;
  transactionId?: string;
  newBalance?: number;
}> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (!idToken) throw new Error('Please sign in again to verify your Binance deposit.');
  const res = await fetch(`${getApiBase()}/api/payments/binance/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(params),
  });
  const json = (await res.json().catch(() => null)) as {
    status?: string;
    message?: string;
    error?: string;
    data?: {
      status?: string;
      amountUsdt?: number;
      amountInr?: number;
      referenceId?: string;
      transactionId?: string;
      newBalance?: number;
    };
  } | null;
  if (!res.ok) {
    throw new Error(json?.error || 'Binance verification failed');
  }
  const isPending = json?.status === 'pending' || json?.data?.status === 'Pending';
  return {
    status: isPending ? 'Pending' : 'Success',
    message: json?.message || (isPending ? 'Submitted for Admin approval!' : 'Binance deposit verified!'),
    amountUsdt: json?.data?.amountUsdt,
    amountInr: json?.data?.amountInr,
    referenceId: json?.data?.referenceId,
    transactionId: json?.data?.transactionId,
    newBalance: json?.data?.newBalance,
  };
}

export async function adminActionBinanceDepositClient(params: {
  id: string;
  action: 'approve' | 'reject';
  amountUsdt?: number;
  reason?: string;
}): Promise<{ message: string }> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (!idToken) throw new Error('Authentication required');
  const res = await fetch(`${getApiBase()}/api/payments/binance/admin-action`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(params),
  });
  const json = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
  if (!res.ok) {
    throw new Error(json?.error || 'Failed to update Binance deposit');
  }
  return { message: json?.message || 'Updated successfully.' };
}
