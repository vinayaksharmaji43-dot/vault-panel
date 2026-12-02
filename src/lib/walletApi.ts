/**
 * Client-Side Wallet & Automated FamPay UPI API Helpers
 *
 * SECURITY:
 * Zero gateway API keys or secrets live here. All payment generation and verification
 * calls go exclusively through server-side `/api/payments/*` routes authenticated with
 * the user's Firebase ID token (`Authorization: Bearer <token>`).
 */

import { doc, getDoc, collection, query, where, getDocs, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase';
import { supabase } from './supabase';
import type { WalletDoc, TransactionDoc } from '../types/dashboard';
import type { PaymentDoc } from '../types/admin';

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
  // 1. Try Supabase admin_settings directly (fast & live across static/server deploys)
  try {
    const { data, error } = await supabase
      .from('admin_settings')
      .select('value')
      .eq('key', 'payment_settings')
      .maybeSingle();

    if (!error && data?.value) {
      const s = data.value as Partial<DepositGatewaySettings>;
      return {
        addFundsEnabled: s.addFundsEnabled ?? true,
        minDepositAmount: Number(s.minDepositAmount ?? 50),
        maxDepositAmount: Number(s.maxDepositAmount ?? 50000),
        gatewayName: s.gatewayName || 'FamPay Instant UPI',
      };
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
  const payload = {
    addFundsEnabled: settings.addFundsEnabled,
    minDepositAmount: settings.minDepositAmount,
    maxDepositAmount: settings.maxDepositAmount,
    gatewayName: settings.gatewayName || 'FamPay Instant UPI (Nobelots v3)',
    updatedAt: new Date().toISOString(),
  };

  // Save directly to Supabase admin_settings (always fast & reliable)
  const { error } = await supabase.from('admin_settings').upsert(
    {
      key: 'payment_settings',
      value: payload,
      updated_at: payload.updatedAt,
    },
    { onConflict: 'key' }
  );

  if (error) {
    throw new Error(error.message);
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

export async function fetchUserWalletAndTransactions(userId: string): Promise<{
  wallet: WalletDoc;
  transactions: TransactionDoc[];
}> {
  const fallbackWallet: WalletDoc = {
    userId,
    availableBalance: 0,
    totalDeposits: 0,
    totalSpending: 0,
    currency: 'INR',
  };

  const [sbWalletRes, sbTxRes, fsWalletSnap, fsTxSnap] = await Promise.all([
    Promise.resolve(
      supabase.from('wallets').select('*').eq('user_id', userId).maybeSingle()
    ).catch(() => ({ data: null })),
    Promise.resolve(
      supabase
        .from('transactions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50)
    ).catch(() => ({ data: null })),
    Promise.race([
      getDoc(doc(db, 'wallets', userId)),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
    ]).catch(() => null),
    Promise.race([
      getDocs(query(collection(db, 'transactions'), where('userId', '==', userId))),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
    ]).catch(() => null),
  ]);

  let wallet: WalletDoc = fallbackWallet;
  const sbW = (sbWalletRes as { data?: any })?.data;
  if (sbW) {
    wallet = {
      userId,
      availableBalance: Number(sbW.available_balance || 0),
      totalDeposits: Number(sbW.total_deposits || 0),
      totalSpending: Number(sbW.total_spending || 0),
      currency: sbW.currency || 'INR',
      updatedAt: sbW.updated_at || null,
    };
  } else if (fsWalletSnap && fsWalletSnap.exists()) {
    const fw = fsWalletSnap.data() as WalletDoc;
    wallet = {
      ...fw,
      currency: fw.currency || 'INR',
    };
  }

  const txMap = new Map<string, TransactionDoc>();
  const sbTxList = (sbTxRes as { data?: any[] })?.data || [];
  for (const row of sbTxList) {
    txMap.set(row.id, {
      id: row.id,
      transactionId: row.order_id || row.id,
      userId: row.user_id,
      type: row.type === 'Order' || row.type === 'Refund' ? row.type : 'Deposit',
      amount: Number(row.amount || 0),
      status:
        row.status === 'Completed' || row.status === 'Failed' ? row.status : 'Pending',
      description: row.description || undefined,
      orderId: row.order_id || undefined,
      createdAt: row.created_at || null,
    });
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

  const transactions = Array.from(txMap.values()).sort((a, b) => {
    const ta = typeof a.createdAt === 'string' ? new Date(a.createdAt).getTime() : 0;
    const tb = typeof b.createdAt === 'string' ? new Date(b.createdAt).getTime() : 0;
    return tb - ta;
  });

  return { wallet, transactions };
}

export async function fetchAllPaymentRecords(): Promise<PaymentDoc[]> {
  const map = new Map<string, PaymentDoc>();

  // 1. Supabase payment_gateway_ledger
  try {
    const { data, error } = await supabase
      .from('admin_settings')
      .select('value')
      .eq('key', 'payment_gateway_ledger')
      .maybeSingle();

    if (!error && data?.value) {
      const ledger = (data.value as { payments?: PaymentDoc[] })?.payments || [];
      for (const p of ledger) {
        map.set(p.gatewayOrderId || p.id, {
          ...p,
          currency: p.currency || 'INR',
        });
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
