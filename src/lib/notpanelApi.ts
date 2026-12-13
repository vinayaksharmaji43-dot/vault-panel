/**
 * NotPanel v3 SMM API Provider Integration (Client Wrapper)
 *
 * SECURITY:
 * Never embeds or exposes the NotPanel API key in client-side code.
 * All requests route exclusively through server-side proxy endpoints (/api/provider/*).
 */

import { getApiBase } from './walletApi';
import { auth } from './firebase';

export type ProviderKey = 'notpanel' | 'primesmm' | 'smmvault';

export interface NotPanelService {
  service: string;
  name: string;
  type: string;
  category: string;
  rate: string; // Rate per 1000 in USD
  min: string;
  max: string;
  refill: boolean;
  cancel: boolean;
  dripfeed?: boolean;
  type_key?: string;
  canonical_name?: string;
  name_language?: string;
  platform?: string;
  average_time_minutes?: number;
}

export interface NotPanelBalanceResponse {
  balance: string;
  currency: string;
  error?: string;
}

export interface NotPanelOrderRequest {
  service: string | number;
  link: string;
  quantity: number;
  requestId?: string;
  comments?: string;
}

export interface NotPanelOrderResponse {
  order?: number;
  error?: string;
  error_code?: string;
  retryable?: boolean;
}

export interface NotPanelStatusResponse {
  charge?: string;
  start_count?: string;
  status?: string;
  remains?: string;
  currency?: string;
  error?: string;
  error_code?: string;
}

async function callServerProviderProxy<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${getApiBase()}${path}`;
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  const headers: Record<string, string> = {
    ...((options.headers as Record<string, string> | undefined) || {}),
  };
  if (idToken && !headers.Authorization) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  const response = await fetch(url, {
    ...options,
    headers,
  });

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      'Server-side provider API proxy is unavailable on static hosting. Configure a Node/Worker backend with PROVIDER_API_KEY.'
    );
  }

  const data = await response.json();
  if (!response.ok) {
    throw new Error(
      (data as { error?: string })?.error ||
        `Provider API HTTP error ${response.status}: ${response.statusText}`
    );
  }

  return data as T;
}

/**
 * Check provider account balance via server-side proxy
 */
export async function fetchNotPanelBalance(
  provider: ProviderKey = 'notpanel'
): Promise<NotPanelBalanceResponse> {
  return callServerProviderProxy<NotPanelBalanceResponse>(
    `/api/provider/balance?provider=${encodeURIComponent(provider)}`,
    { method: 'GET' }
  );
}

/**
 * List all available services via server-side proxy (with optional Hindi localized names)
 */
export async function fetchNotPanelServices(
  language?: 'en' | 'hi',
  provider: ProviderKey = 'notpanel'
): Promise<NotPanelService[]> {
  const params = new URLSearchParams();
  params.set('provider', provider);
  if (language) params.set('language', language);
  return callServerProviderProxy<NotPanelService[]>(
    `/api/provider/services?${params.toString()}`,
    { method: 'GET' }
  );
}

/**
 * Place a new order via server-side proxy
 */
export async function placeNotPanelOrder(
  req: NotPanelOrderRequest,
  provider: ProviderKey = 'notpanel'
): Promise<NotPanelOrderResponse> {
  return callServerProviderProxy<NotPanelOrderResponse>('/api/provider/order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider,
      service: req.service,
      link: req.link.trim(),
      quantity: req.quantity,
      ...(req.requestId ? { requestId: req.requestId.trim() } : {}),
      ...(req.comments?.trim() ? { comments: req.comments.trim() } : {}),
    }),
  });
}

/**
 * Check real-time order status via server-side proxy
 */
export async function checkNotPanelOrderStatus(
  orderId: string | number,
  provider: ProviderKey = 'notpanel'
): Promise<NotPanelStatusResponse> {
  return callServerProviderProxy<NotPanelStatusResponse>(
    `/api/provider/status?order=${encodeURIComponent(String(orderId))}&provider=${encodeURIComponent(provider)}`,
    { method: 'GET' }
  );
}

/**
 * Health check & latency test
 */
export async function testNotPanelConnection(
  provider: ProviderKey = 'notpanel'
): Promise<{
  connected: boolean;
  latencyMs: number;
  balance?: string;
  currency?: string;
  error?: string;
}> {
  const start = performance.now();
  try {
    const res = await fetchNotPanelBalance(provider);
    const latencyMs = Math.round(performance.now() - start);
    if (res.balance !== undefined) {
      return {
        connected: true,
        latencyMs,
        balance: res.balance,
        currency:
          res.currency ||
          (provider === 'primesmm' || provider === 'smmvault' ? 'INR' : 'USD'),
      };
    }
    return {
      connected: false,
      latencyMs,
      error: res.error || 'Invalid response received',
    };
  } catch (err: any) {
    return {
      connected: false,
      latencyMs: Math.round(performance.now() - start),
      error: err.message || 'Connection failed',
    };
  }
}

export const testProviderConnection = testNotPanelConnection;
