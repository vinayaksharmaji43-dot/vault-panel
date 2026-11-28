/**
 * NotPanel v3 SMM API Provider Integration for Vault Panel
 * API Endpoint: https://notpanel.com/api/v3
 */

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
  comments?: string; // Newline-separated comments for custom_comments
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

export const NOTPANEL_CONFIG = {
  name: 'NotPanel',
  defaultUrl: 'https://notpanel.com/api/v3',
  getUrl(): string {
    return import.meta.env.VITE_NOTPANEL_API_URL || this.defaultUrl;
  },
  getKey(): string {
    return import.meta.env.VITE_NOTPANEL_API_KEY || 'np_live_43a083ac782905471ac3698900e98a77';
  },
};

/**
 * Universal dispatcher for NotPanel requests
 */
async function callNotPanelApi<T>(formData: Record<string, string>): Promise<T> {
  const url = NOTPANEL_CONFIG.getUrl();
  const apiKey = NOTPANEL_CONFIG.getKey();

  const body = new URLSearchParams({
    key: apiKey,
    ...formData,
  });

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  if (!response.ok) {
    throw new Error(`NotPanel API HTTP error ${response.status}: ${response.statusText}`);
  }

  return response.json() as Promise<T>;
}

/**
 * Check provider account balance
 */
export async function fetchNotPanelBalance(): Promise<NotPanelBalanceResponse> {
  return callNotPanelApi<NotPanelBalanceResponse>({
    action: 'balance',
  });
}

/**
 * List all available services (with optional Hindi market-native names)
 * Localized responses include name, canonical_name, and name_language.
 */
export async function fetchNotPanelServices(
  language?: 'en' | 'hi'
): Promise<NotPanelService[]> {
  const params: Record<string, string> = {
    action: 'services',
  };
  if (language) {
    params.language = language;
  }
  return callNotPanelApi<NotPanelService[]>(params);
}

/**
 * Place a new order with NotPanel
 * Supports both default link+quantity and custom_comments
 */
export async function placeNotPanelOrder(
  req: NotPanelOrderRequest
): Promise<NotPanelOrderResponse> {
  const params: Record<string, string> = {
    action: 'add',
    service: String(req.service),
    link: req.link.trim(),
    quantity: String(req.quantity),
  };

  if (req.requestId) {
    params.request_id = req.requestId.trim();
  }

  if (req.comments && req.comments.trim()) {
    params.comments = req.comments.trim();
  }

  return callNotPanelApi<NotPanelOrderResponse>(params);
}

/**
 * Check real-time order status from NotPanel
 */
export async function checkNotPanelOrderStatus(
  orderId: string | number
): Promise<NotPanelStatusResponse> {
  return callNotPanelApi<NotPanelStatusResponse>({
    action: 'status',
    order: String(orderId),
  });
}

/**
 * Health check & latency test
 */
export async function testNotPanelConnection(): Promise<{
  connected: boolean;
  latencyMs: number;
  balance?: string;
  currency?: string;
  error?: string;
}> {
  const start = performance.now();
  try {
    const res = await fetchNotPanelBalance();
    const latencyMs = Math.round(performance.now() - start);
    if (res.balance !== undefined) {
      return {
        connected: true,
        latencyMs,
        balance: res.balance,
        currency: res.currency || 'USD',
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
