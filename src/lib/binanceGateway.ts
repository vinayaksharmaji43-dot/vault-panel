/**
 * Server-Side Binance Read-Only API Verification Integration
 * Pure TypeScript (no DOM/browser/Node-only dependencies).
 * Works on both Node.js (server.mjs) and Cloudflare Workers (src/worker/index.ts).
 *
 * SECURITY:
 * - BINANCE_API_KEY and BINANCE_API_SECRET must NEVER be exposed to the browser.
 * - Uses HMAC-SHA256 via Web Crypto API (crypto.subtle) for signed Binance requests.
 * - Idempotent per referenceId (Binance Pay Order/Tx ID or On-Chain TxID).
 */

import {
  creditSupabaseWallet,
  getPaymentLedger,
  getPaymentSettings,
  readAdminSetting,
  upsertPaymentLedgerRecord,
  upsertSupabaseTransaction,
  writeAdminSetting,
  type FamPayEnv,
  type PaymentLedgerRecord,
} from './famappGateway.ts';

export interface BinanceEnv extends FamPayEnv {
  binanceApiKey?: string;
  binanceApiSecret?: string;
}

export interface BinanceSettings {
  enabled: boolean;
  payId: string;
  usdtTrc20Address: string;
  usdtBep20Address: string;
  usdtInrRate: number;
  minUsdtAmount: number;
  instructions?: string;
  updatedAt?: string;
}

export const DEFAULT_BINANCE_SETTINGS: BinanceSettings = {
  enabled: false,
  payId: '',
  usdtTrc20Address: '',
  usdtBep20Address: '',
  usdtInrRate: 88,
  minUsdtAmount: 1,
  instructions:
    'Send exact USDT to our Binance Pay ID or Wallet Address, then paste your Order ID / TxID below for instant verification.',
};

const BINANCE_SETTINGS_KEY = 'binance_payment_settings';
const BINANCE_API_BASES = [
  'https://api.binance.com',
  'https://api1.binance.com',
  'https://api2.binance.com',
  'https://api3.binance.com',
  'https://api4.binance.com',
];

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function signBinanceQuery(query: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(query));
  return toHex(sig);
}

async function callBinanceSigned<T>(
  env: BinanceEnv,
  path: string,
  params: Record<string, string | number> = {}
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const apiKey = (env.binanceApiKey || '').trim();
  const apiSecret = (env.binanceApiSecret || '').trim();
  if (!apiKey || !apiSecret) {
    return {
      ok: false,
      status: 503,
      data: null,
      error: 'Binance API credentials are not configured on the server.',
    };
  }

  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v) !== '') {
      sp.set(k, String(v));
    }
  }
  sp.set('recvWindow', '10000');
  sp.set('timestamp', String(Date.now()));

  const query = sp.toString();
  const signature = await signBinanceQuery(query, apiSecret);

  let lastError = 'Binance API request failed';
  let lastStatus = 502;

  for (const base of BINANCE_API_BASES) {
    const url = `${base}${path}?${query}&signature=${signature}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'X-MBX-APIKEY': apiKey,
          Accept: 'application/json',
          'User-Agent': 'VaultPanel-Gateway/1.0',
        },
        signal: controller.signal,
      });
      const text = await res.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }
      if (res.ok) {
        return { ok: true, status: res.status, data: parsed as T };
      }
      const binanceMsg =
        (parsed as { msg?: string; message?: string } | null)?.msg ||
        (parsed as { message?: string } | null)?.message ||
        `Binance API error (${res.status})`;
      lastStatus = res.status;
      lastError = binanceMsg;
      // Only retry next cluster on WAF/geo/edge 403/451/5xx; return immediately on 400/401 API key errors
      if (res.status !== 403 && res.status !== 451 && res.status < 500) {
        return { ok: false, status: res.status, data: null, error: binanceMsg };
      }
    } catch (err) {
      lastStatus = 502;
      lastError =
        (err as Error)?.name === 'AbortError'
          ? 'Binance API request timed out'
          : (err as Error)?.message || 'Network error';
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, status: lastStatus, data: null, error: lastError };
}

export async function getBinanceSettings(env: BinanceEnv): Promise<BinanceSettings> {
  try {
    const saved = await readAdminSetting<Partial<BinanceSettings>>(env, BINANCE_SETTINGS_KEY);
    if (saved) {
      return {
        enabled: Boolean(saved.enabled),
        payId: String(saved.payId || '').trim(),
        usdtTrc20Address: String(saved.usdtTrc20Address || '').trim(),
        usdtBep20Address: String(saved.usdtBep20Address || '').trim(),
        usdtInrRate: Math.max(1, Number(saved.usdtInrRate ?? 88)),
        minUsdtAmount: Math.max(0.1, Number(saved.minUsdtAmount ?? 1)),
        instructions:
          typeof saved.instructions === 'string' && saved.instructions.trim()
            ? saved.instructions.trim()
            : DEFAULT_BINANCE_SETTINGS.instructions,
        updatedAt: saved.updatedAt,
      };
    }
  } catch {
    // Fall back to defaults
  }
  return { ...DEFAULT_BINANCE_SETTINGS };
}

export async function saveBinanceSettings(
  env: BinanceEnv,
  input: Partial<BinanceSettings>
): Promise<BinanceSettings> {
  const current = await getBinanceSettings(env);
  const next: BinanceSettings = {
    enabled: input.enabled ?? current.enabled,
    payId: input.payId !== undefined ? String(input.payId).trim() : current.payId,
    usdtTrc20Address:
      input.usdtTrc20Address !== undefined
        ? String(input.usdtTrc20Address).trim()
        : current.usdtTrc20Address,
    usdtBep20Address:
      input.usdtBep20Address !== undefined
        ? String(input.usdtBep20Address).trim()
        : current.usdtBep20Address,
    usdtInrRate: Math.max(1, Math.min(1000, Number(input.usdtInrRate ?? current.usdtInrRate))),
    minUsdtAmount: Math.max(0.1, Math.min(10000, Number(input.minUsdtAmount ?? current.minUsdtAmount))),
    instructions:
      input.instructions !== undefined
        ? String(input.instructions).trim()
        : current.instructions,
    updatedAt: new Date().toISOString(),
  };
  await writeAdminSetting(env, BINANCE_SETTINGS_KEY, next);
  return next;
}

export async function checkBinanceHealth(env: BinanceEnv): Promise<{
  configured: boolean;
  reachable: boolean;
  message: string;
}> {
  const configured = Boolean(env.binanceApiKey?.trim() && env.binanceApiSecret?.trim());
  if (!configured) {
    return {
      configured: false,
      reachable: false,
      message: 'BINANCE_API_KEY / BINANCE_API_SECRET not set in server environment.',
    };
  }

  const probe = await callBinanceSigned<unknown[]>(env, '/sapi/v1/capital/deposit/hisrec', {
    limit: 1,
  });
  if (!probe.ok) {
    return {
      configured: true,
      reachable: false,
      message: probe.error || 'Failed to verify Binance Read-Only API credentials.',
    };
  }
  return {
    configured: true,
    reachable: true,
    message: 'Binance Read-Only API connected and verified.',
  };
}

interface BinancePayTx {
  orderType?: string;
  transactionId?: string;
  orderId?: string;
  transactionTime?: number;
  amount?: string;
  currency?: string;
}

interface BinancePayResponse {
  code?: string;
  message?: string;
  data?: BinancePayTx[];
}

interface BinanceDepositTx {
  id?: string;
  amount?: string;
  coin?: string;
  network?: string;
  status?: number;
  address?: string;
  txId?: string;
  insertTime?: number;
}

export async function verifyBinanceDeposit(
  env: BinanceEnv,
  params: {
    userId: string;
    userEmail?: string;
    mode: 'pay' | 'deposit';
    referenceId: string;
  }
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const settings = await getBinanceSettings(env);
  const paymentSettings = await getPaymentSettings(env);

  if (!paymentSettings.addFundsEnabled || !settings.enabled) {
    return {
      statusCode: 403,
      body: {
        status: 'error',
        error: 'Binance deposits are currently disabled by administrator.',
      },
    };
  }

  const refRaw = params.referenceId.trim();
  const refNorm = refRaw.toLowerCase();
  if (!refRaw || refRaw.length < 6) {
    return {
      statusCode: 400,
      body: {
        status: 'error',
        error: 'Please enter a valid Binance Order ID or Transaction Hash (TxID).',
      },
    };
  }

  // 1. Replay / Duplicate prevention across all users
  const ledger = await getPaymentLedger(env);
  const existing = ledger.find(
    (p) =>
      p.status === 'Success' &&
      ((p.gatewayPaymentId || '').toLowerCase() === refNorm ||
        (p.gatewayOrderId || '').toLowerCase() === refNorm)
  );
  if (existing) {
    if (existing.userId === params.userId) {
      return {
        statusCode: 200,
        body: {
          status: 'success',
          message: 'This Binance payment has already been credited to your wallet.',
          data: {
            status: 'Success',
            amountInr: existing.amount,
            referenceId: existing.gatewayPaymentId || existing.gatewayOrderId,
            transactionId: existing.id,
          },
        },
      };
    }
    return {
      statusCode: 409,
      body: {
        status: 'error',
        error: 'This Binance Order ID / TxID has already been claimed.',
      },
    };
  }

  // 2. Query Binance Read-Only API (last 7 days)
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  let matchedUsdt = 0;
  let matchedRef = refRaw;
  let matchedTime = new Date().toISOString();
  let matchedNetworkLabel = params.mode === 'pay' ? 'Binance Pay' : 'USDT On-Chain';

  if (params.mode === 'pay') {
    const res = await callBinanceSigned<BinancePayResponse>(env, '/sapi/v1/pay/transactions', {
      startTime: sevenDaysAgo,
      limit: 100,
    });
    if (!res.ok) {
      return {
        statusCode: res.status >= 400 ? res.status : 502,
        body: {
          status: 'error',
          error: res.error || 'Could not reach Binance Pay API.',
        },
      };
    }
    const list = Array.isArray(res.data?.data) ? res.data.data : [];
    const match = list.find((tx) => {
      const txId = (tx.transactionId || '').trim().toLowerCase();
      const orderId = (tx.orderId || '').trim().toLowerCase();
      const amount = Number(tx.amount || 0);
      const currency = (tx.currency || '').toUpperCase();
      // Positive amount = incoming receipt; accept USDT / USDC / BUSD
      return (
        amount > 0 &&
        ['USDT', 'USDC', 'BUSD'].includes(currency) &&
        (txId === refNorm || (orderId && orderId === refNorm))
      );
    });

    if (!match) {
      return {
        statusCode: 404,
        body: {
          status: 'error',
          error:
            'No matching incoming USDT Binance Pay transaction found in the last 7 days. Please double-check your Order/Transaction ID.',
        },
      };
    }

    matchedUsdt = Number(match.amount || 0);
    matchedRef = match.transactionId || match.orderId || refRaw;
    if (match.transactionTime) {
      matchedTime = new Date(match.transactionTime).toISOString();
    }
  } else {
    const res = await callBinanceSigned<BinanceDepositTx[]>(
      env,
      '/sapi/v1/capital/deposit/hisrec',
      {
        coin: 'USDT',
        status: 1, // 1 = Success
        startTime: sevenDaysAgo,
        limit: 100,
      }
    );
    if (!res.ok) {
      return {
        statusCode: res.status >= 400 ? res.status : 502,
        body: {
          status: 'error',
          error: res.error || 'Could not reach Binance Deposit API.',
        },
      };
    }
    const list = Array.isArray(res.data) ? res.data : [];
    const match = list.find((tx) => {
      const txHash = (tx.txId || '').trim().toLowerCase();
      const depId = (tx.id || '').trim().toLowerCase();
      return (
        tx.status === 1 &&
        Number(tx.amount || 0) > 0 &&
        (txHash === refNorm || depId === refNorm)
      );
    });

    if (!match) {
      return {
        statusCode: 404,
        body: {
          status: 'error',
          error:
            'No confirmed USDT deposit with this TxID found in the last 7 days. Wait for network confirmations and try again.',
        },
      };
    }

    matchedUsdt = Number(match.amount || 0);
    matchedRef = match.txId || match.id || refRaw;
    matchedNetworkLabel = `USDT (${match.network || 'Crypto'})`;
    if (match.insertTime) {
      matchedTime = new Date(match.insertTime).toISOString();
    }
  }

  if (matchedUsdt < settings.minUsdtAmount) {
    return {
      statusCode: 400,
      body: {
        status: 'error',
        error: `Deposit amount (${matchedUsdt} USDT) is below minimum (${settings.minUsdtAmount} USDT).`,
      },
    };
  }

  const inrAmount = round2(matchedUsdt * settings.usdtInrRate);
  if (inrAmount < paymentSettings.minDepositAmount || inrAmount > paymentSettings.maxDepositAmount) {
    return {
      statusCode: 400,
      body: {
        status: 'error',
        error: `Converted amount ₹${inrAmount} is outside allowed limits (₹${paymentSettings.minDepositAmount} – ₹${paymentSettings.maxDepositAmount}).`,
      },
    };
  }

  // 3. Deterministic ID for atomic idempotency in Supabase transactions table
  const safeSuffix = matchedRef.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 28);
  const txId = `BN-${safeSuffix}`;
  const orderId = `BNP-${safeSuffix}`;
  const nowIso = new Date().toISOString();

  await upsertSupabaseTransaction(env, {
    id: txId,
    userId: params.userId,
    amount: inrAmount,
    status: 'Pending',
    description: `Binance ${matchedNetworkLabel} (${matchedUsdt} USDT @ ₹${settings.usdtInrRate})`,
    orderId,
    createdAt: nowIso,
  });

  const updatedWallet = await creditSupabaseWallet(env, {
    userId: params.userId,
    amount: inrAmount,
    transactionId: txId,
    utr: matchedRef,
    description: `Binance ${matchedNetworkLabel} (${matchedUsdt} USDT @ ₹${settings.usdtInrRate})`,
  });

  const ledgerRecord: PaymentLedgerRecord = {
    id: txId,
    userId: params.userId,
    userEmail: params.userEmail,
    amount: inrAmount,
    currency: 'INR',
    gatewayOrderId: orderId,
    gatewayPaymentId: matchedRef,
    gatewayType: params.mode === 'pay' ? 'binance_pay' : 'binance_usdt',
    status: 'Success',
    webhookProcessed: false,
    paidAt: matchedTime,
    verifiedAt: nowIso,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await upsertPaymentLedgerRecord(env, ledgerRecord);

  return {
    statusCode: 200,
    body: {
      status: 'success',
      message: `Verified ${matchedUsdt} USDT! ₹${inrAmount.toFixed(2)} credited to your wallet.`,
      data: {
        status: 'Success',
        amountUsdt: matchedUsdt,
        amountInr: inrAmount,
        rate: settings.usdtInrRate,
        referenceId: matchedRef,
        transactionId: txId,
        newBalance: updatedWallet.available_balance,
      },
    },
  };
}
