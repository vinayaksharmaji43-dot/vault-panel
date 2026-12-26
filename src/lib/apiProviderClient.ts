/**
 * Client-Side Helpers for SMM Zone API Provider System
 * Authenticated via Firebase ID Token (`Authorization: Bearer <token>`).
 * Never stores or logs raw API keys.
 */

import { auth } from './firebase';
import { getApiBase } from './clientEnv';

async function authHeaders(hasBody = false): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in again.');
  const token = await user.getIdToken();
  const h: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (hasBody) h['Content-Type'] = 'application/json';
  return h;
}

async function apiFetch<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<T> {
  const hasBody = options.body !== undefined;
  const res = await fetch(`${getApiBase()}${path}`, {
    method: options.method || 'GET',
    headers: await authHeaders(hasBody),
    body: hasBody ? JSON.stringify(options.body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error || `Request failed (${res.status})`);
  }
  return json as T;
}

// ============================================================================
// USER API ACCESS
// ============================================================================

export interface UserApiAccessData {
  client: {
    id: string;
    user_id: string;
    client_name: string;
    username?: string | null;
    email: string;
    website_domain?: string | null;
    status: 'active' | 'suspended' | 'revoked';
    last_activity_at?: string | null;
    created_at: string;
  };
  wallet: {
    api_client_id: string;
    available_balance: number;
    total_deposits: number;
    total_spending: number;
    total_refunds: number;
    currency: string;
    updated_at?: string;
  };
  activeCredential: {
    id: string;
    key_prefix: string;
    status: string;
    last_used_at?: string | null;
    created_at: string;
  } | null;
  credentials: Array<{
    id: string;
    key_prefix: string;
    status: string;
    last_used_at?: string | null;
    created_at: string;
    revoked_at?: string | null;
  }>;
  transactions: Array<{
    id: string;
    reference_id: string;
    type: string;
    amount: number;
    balance_before: number;
    balance_after: number;
    status: string;
    description?: string | null;
    order_id?: string | null;
    payment_gateway?: string | null;
    created_at: string;
  }>;
  orders: Array<{
    id: string;
    client_order_id?: string | null;
    service_id: string;
    service_name: string;
    category?: string | null;
    target: string;
    quantity: number;
    total_amount: number;
    status: string;
    created_at: string;
    updated_at: string;
  }>;
  logs: Array<{
    id: string;
    action: string;
    method: string;
    endpoint: string;
    response_status: number;
    response_time_ms: number;
    request_ip?: string | null;
    error_code?: string | null;
    error_message?: string | null;
    created_at: string;
  }>;
  recharges: Array<{
    id: string;
    gateway: string;
    gateway_order_id: string;
    payment_reference?: string | null;
    amount: number;
    currency: string;
    status: string;
    verified_at?: string | null;
    created_at: string;
  }>;
}

export async function fetchUserApiAccessDashboard(): Promise<UserApiAccessData> {
  const res = await apiFetch<{ status: string; data: UserApiAccessData }>('/api/me/api-access');
  return res.data;
}

export async function updateUserApiProfile(input: {
  clientName?: string;
  websiteDomain?: string;
}) {
  return apiFetch<{ status: string; data: UserApiAccessData['client'] }>('/api/me/api-access/profile', {
    method: 'POST',
    body: input,
  });
}

export async function generateUserApiKey(websiteDomain?: string): Promise<{
  apiKey: string;
  keyPrefix: string;
  credentialId: string;
  createdAt: string;
  clientId: string;
}> {
  const res = await apiFetch<{ status: string; data: any }>('/api/me/api-access/key/generate', {
    method: 'POST',
    body: websiteDomain !== undefined ? { websiteDomain } : {},
  });
  return res.data;
}

export async function revokeUserApiKeyRequest() {
  return apiFetch<{ status: string; message: string }>('/api/me/api-access/key/revoke', {
    method: 'POST',
    body: {},
  });
}

// API Wallet Recharge (uses FamPay / Binance with walletScope: 'api')
export async function createApiWalletFamPayDeposit(input: {
  amount: number;
  mode: 'qr' | 'invoice';
  customerName?: string;
}) {
  return apiFetch<{
    status: string;
    mode: 'qr' | 'invoice';
    data: {
      transactionId: string;
      invoiceId?: string;
      qrImage?: string;
      upiUri?: string;
      paymentUrl?: string;
      amount: number;
      expiresAt?: string;
    };
  }>('/api/payments/create', {
    method: 'POST',
    body: { ...input, walletScope: 'api' },
  });
}

export async function verifyApiWalletFamPayDeposit(input: {
  utr?: string;
  transactionId?: string;
  invoiceId?: string;
}) {
  return apiFetch<{
    status: string;
    credited?: boolean;
    alreadyCredited?: boolean;
    amount?: number;
    message?: string;
    error?: string;
  }>('/api/payments/verify', {
    method: 'POST',
    body: { ...input, walletScope: 'api' },
  });
}

export async function verifyApiWalletBinanceDeposit(input: {
  mode: 'pay' | 'deposit';
  referenceId: string;
  amountUsdt?: number;
}) {
  return apiFetch<{
    status: string;
    message?: string;
    error?: string;
  }>('/api/payments/binance/verify', {
    method: 'POST',
    body: { ...input, walletScope: 'api' },
  });
}

// ============================================================================
// ADMIN API MANAGEMENT
// ============================================================================

export async function fetchAdminApiClients() {
  const res = await apiFetch<{ status: string; data: any[] }>('/api/admin/api-clients');
  return res.data || [];
}

export async function fetchAdminApiClientDetails(clientId: string) {
  const res = await apiFetch<{ status: string; data: any }>(
    `/api/admin/api-clients/details?clientId=${encodeURIComponent(clientId)}`
  );
  return res.data;
}

export async function updateAdminApiClientStatusApi(input: {
  clientId: string;
  status: 'active' | 'suspended' | 'revoked';
  reason?: string;
}) {
  return apiFetch<{ status: string; data: any }>('/api/admin/api-clients/status', {
    method: 'POST',
    body: input,
  });
}

export async function adjustAdminApiWalletApi(input: {
  apiClientId: string;
  amount: number;
  direction: 'add' | 'deduct';
  reason: string;
}) {
  return apiFetch<{ status: string; data: any }>('/api/admin/api-wallets/adjust', {
    method: 'POST',
    body: input,
  });
}

export async function fetchAdminApiOrders() {
  const res = await apiFetch<{ status: string; data: any[] }>('/api/admin/api-orders');
  return res.data || [];
}

export async function fetchAdminApiServices() {
  const res = await apiFetch<{ status: string; data: any[] }>('/api/admin/api-services');
  return res.data || [];
}

export async function saveAdminApiServiceSetting(input: {
  serviceId: string;
  apiEnabled: boolean;
  apiRatePer1000: number;
  apiMinQuantity: number;
  apiMaxQuantity: number;
  apiAvailable: boolean;
  refillSupported?: boolean;
  cancelSupported?: boolean;
}) {
  return apiFetch<{ status: string; data: any }>('/api/admin/api-services', {
    method: 'POST',
    body: input,
  });
}

export async function fetchAdminApiAnalytics() {
  const res = await apiFetch<{ status: string; data: any }>('/api/admin/api-analytics');
  return res.data;
}
