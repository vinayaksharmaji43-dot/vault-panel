/**
 * SMM Zone — API Provider Engine
 * Pure TypeScript (compatible with Node.js server.mjs and Cloudflare Workers).
 *
 * Security & Financial Invariants:
 * - Cryptographically secure API keys (`crypto.getRandomValues`), stored ONLY as SHA-256 hashes.
 * - Complete API key is returned ONLY once upon generation/regeneration.
 * - Separate prepaid API client wallets (`api_wallets` & `api_wallet_transactions`),
 *   completely isolated from normal website user wallets (`wallets` & `transactions`).
 * - Atomic PostgreSQL RPCs (`api_wallet_place_order`, `api_wallet_credit`,
 *   `api_wallet_refund_order`, `api_wallet_admin_adjust`) prevent negative balances,
 *   concurrent double-spending, duplicate deductions, and double refunds.
 * - Strict client ownership checks on all order/wallet/log queries.
 * - Never exposes internal provider costs or plaintext API keys in logs or responses.
 */

import { emitAdminNotification } from './adminNotificationEngine.ts';

export interface ApiProviderEnv {
  supabaseUrl?: string;
  supabaseKey?: string;
  vapidPublicKey?: string;
  vapidPrivateKey?: string;
  vapidSubject?: string;
}

export interface ApiEngineResult {
  statusCode: number;
  body: Record<string, unknown> | Array<Record<string, unknown>>;
}

export interface ApiClientRecord {
  id: string;
  user_id: string;
  client_name: string;
  username?: string | null;
  email: string;
  website_domain?: string | null;
  status: 'active' | 'suspended' | 'revoked';
  last_activity_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApiWalletRecord {
  api_client_id: string;
  user_id: string;
  available_balance: number;
  total_deposits: number;
  total_spending: number;
  total_refunds: number;
  currency: string;
  updated_at: string;
}

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function round4(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 10000) / 10000;
}

function getSupabaseCfg(env: ApiProviderEnv): { baseUrl: string; headers: Record<string, string> } | null {
  const baseUrl = (env.supabaseUrl || '').trim().replace(/\/+$/, '');
  const key = (env.supabaseKey || '').trim();
  if (!baseUrl || !key) return null;
  const headers: Record<string, string> = {
    apikey: key,
    'Content-Type': 'application/json',
  };
  if (!key.startsWith('sb_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return { baseUrl, headers };
}

async function sbRest(
  env: ApiProviderEnv,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const cfg = getSupabaseCfg(env);
  if (!cfg) {
    throw new Error('Database service unavailable');
  }
  const headers = new Headers(cfg.headers);
  if (init.headers) {
    const extra = new Headers(init.headers);
    extra.forEach((v, k) => headers.set(k, v));
  }
  return fetch(`${cfg.baseUrl}/rest/v1/${path}`, { ...init, headers });
}

async function sbRpc<T = unknown>(
  env: ApiProviderEnv,
  fnName: string,
  params: Record<string, unknown>
): Promise<{ ok: boolean; data: T | null; error?: string }> {
  const cfg = getSupabaseCfg(env);
  if (!cfg) {
    return { ok: false, data: null, error: 'Database service unavailable' };
  }
  const res = await fetch(`${cfg.baseUrl}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: cfg.headers,
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    return { ok: false, data: null, error: txt.slice(0, 200) || `RPC ${fnName} failed` };
  }
  const data = (await res.json()) as T;
  return { ok: true, data };
}

export async function hashApiKey(rawKey: string): Promise<string> {
  const enc = new TextEncoder().encode(rawKey);
  const digest = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function generateApiKeyPair(): Promise<{
  rawKey: string;
  keyHash: string;
  keyPrefix: string;
}> {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const randomHex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const rawKey = `smmz_live_${randomHex}`;
  const keyHash = await hashApiKey(rawKey);
  const keyPrefix = `${rawKey.slice(0, 14)}...${rawKey.slice(-4)}`;
  return { rawKey, keyHash, keyPrefix };
}

export function sanitizeDomain(input: unknown): string {
  const raw = String(input || '').trim();
  if (!raw) return '';
  return raw
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .slice(0, 120);
}

// ============================================================================
// 1. USER DASHBOARD — API CLIENT REGISTRATION, KEYS, WALLET & LOGS
// ============================================================================

export async function ensureApiClientAndWallet(
  env: ApiProviderEnv,
  user: { uid: string; email: string; name?: string; username?: string; websiteDomain?: string }
): Promise<{ client: ApiClientRecord; wallet: ApiWalletRecord }> {
  const existingRes = await sbRest(
    env,
    `api_clients?user_id=eq.${encodeURIComponent(user.uid)}&select=*`
  );
  if (!existingRes.ok) {
    throw new Error('Failed to load API client profile');
  }
  const existingRows = (await existingRes.json()) as ApiClientRecord[];
  let client = existingRows?.[0];

  if (!client) {
    const clientName = (user.name || user.username || user.email.split('@')[0] || 'API Client').slice(0, 80);
    const username = (user.username || user.email.split('@')[0] || '').slice(0, 60);
    const createRes = await sbRest(env, 'api_clients', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify([
        {
          user_id: user.uid,
          client_name: clientName,
          username,
          email: user.email,
          website_domain: sanitizeDomain(user.websiteDomain),
          status: 'active',
        },
      ]),
    });
    if (!createRes.ok) {
      throw new Error('Failed to register API client');
    }
    const created = (await createRes.json()) as ApiClientRecord[];
    client = created[0];
  }

  // Ensure separate API wallet exists
  const walletRes = await sbRest(
    env,
    `api_wallets?api_client_id=eq.${encodeURIComponent(client.id)}&select=*`
  );
  const walletRows = walletRes.ok ? ((await walletRes.json()) as ApiWalletRecord[]) : [];
  let wallet = walletRows?.[0];

  if (!wallet) {
    const createWalletRes = await sbRest(env, 'api_wallets?on_conflict=api_client_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify([
        {
          api_client_id: client.id,
          user_id: user.uid,
          available_balance: 0,
          total_deposits: 0,
          total_spending: 0,
          total_refunds: 0,
          currency: 'INR',
        },
      ]),
    });
    if (!createWalletRes.ok) {
      throw new Error('Failed to initialize API wallet');
    }
    const createdWallets = (await createWalletRes.json()) as ApiWalletRecord[];
    wallet = createdWallets[0];
  }

  return { client, wallet };
}

export async function getUserApiAccessDashboard(
  env: ApiProviderEnv,
  user: { uid: string; email: string; name?: string; username?: string }
): Promise<ApiEngineResult> {
  try {
    const { client, wallet } = await ensureApiClientAndWallet(env, user);

    const [credRes, txRes, ordersRes, logsRes, rechargesRes] = await Promise.all([
      sbRest(
        env,
        `api_credentials?api_client_id=eq.${encodeURIComponent(client.id)}&order=created_at.desc&limit=5&select=id,key_prefix,status,last_used_at,created_at,revoked_at`
      ),
      sbRest(
        env,
        `api_wallet_transactions?api_client_id=eq.${encodeURIComponent(client.id)}&order=created_at.desc&limit=100&select=id,reference_id,type,amount,balance_before,balance_after,status,description,order_id,payment_gateway,created_at`
      ),
      sbRest(
        env,
        `orders?api_client_id=eq.${encodeURIComponent(client.id)}&order_source=eq.api&order=created_at.desc&limit=100&select=id,client_order_id,service_id,service_name,category,target,quantity,total_amount,status,created_at,updated_at`
      ),
      sbRest(
        env,
        `api_request_logs?api_client_id=eq.${encodeURIComponent(client.id)}&order=created_at.desc&limit=100&select=id,action,method,endpoint,response_status,response_time_ms,request_ip,error_code,error_message,created_at`
      ),
      sbRest(
        env,
        `api_wallet_recharges?api_client_id=eq.${encodeURIComponent(client.id)}&order=created_at.desc&limit=50&select=id,gateway,gateway_order_id,payment_reference,amount,currency,status,verified_at,created_at`
      ),
    ]);

    const credentials = credRes.ok ? await credRes.json() : [];
    const activeCredential = Array.isArray(credentials)
      ? credentials.find((c: any) => c.status === 'active') || null
      : null;

    return {
      statusCode: 200,
      body: {
        status: 'success',
        data: {
          client,
          wallet,
          activeCredential,
          credentials: Array.isArray(credentials) ? credentials : [],
          transactions: txRes.ok ? await txRes.json() : [],
          orders: ordersRes.ok ? await ordersRes.json() : [],
          logs: logsRes.ok ? await logsRes.json() : [],
          recharges: rechargesRes.ok ? await rechargesRes.json() : [],
        },
      },
    };
  } catch (err: any) {
    return {
      statusCode: 500,
      body: { status: 'error', error: err?.message || 'Failed to load API Access dashboard' },
    };
  }
}

export async function updateUserApiClientProfile(
  env: ApiProviderEnv,
  user: { uid: string; email: string },
  input: { clientName?: string; websiteDomain?: string }
): Promise<ApiEngineResult> {
  try {
    const { client } = await ensureApiClientAndWallet(env, user);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (input.clientName !== undefined) {
      const cleanName = String(input.clientName).trim().slice(0, 80);
      if (cleanName.length >= 2) patch.client_name = cleanName;
    }
    if (input.websiteDomain !== undefined) {
      patch.website_domain = sanitizeDomain(input.websiteDomain);
    }

    const res = await sbRest(env, `api_clients?id=eq.${encodeURIComponent(client.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      return { statusCode: 502, body: { status: 'error', error: 'Failed to update API profile' } };
    }
    const rows = (await res.json()) as ApiClientRecord[];
    return { statusCode: 200, body: { status: 'success', data: rows[0] || client } };
  } catch (err: any) {
    return { statusCode: 500, body: { status: 'error', error: err?.message || 'Failed to update API profile' } };
  }
}

export async function generateOrRegenerateUserApiKey(
  env: ApiProviderEnv,
  user: { uid: string; email: string; name?: string; username?: string },
  websiteDomain?: string
): Promise<ApiEngineResult> {
  try {
    const { client } = await ensureApiClientAndWallet(env, { ...user, websiteDomain });
    if (client.status !== 'active') {
      return {
        statusCode: 403,
        body: {
          status: 'error',
          error: `Your API access is currently ${client.status}. Please contact support.`,
        },
      };
    }

    if (websiteDomain !== undefined && sanitizeDomain(websiteDomain)) {
      await sbRest(env, `api_clients?id=eq.${encodeURIComponent(client.id)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          website_domain: sanitizeDomain(websiteDomain),
          updated_at: new Date().toISOString(),
        }),
      });
    }

    // Revoke any existing active keys for this client
    await sbRest(
      env,
      `api_credentials?api_client_id=eq.${encodeURIComponent(client.id)}&status=eq.active`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          status: 'revoked',
          revoked_at: new Date().toISOString(),
        }),
      }
    );

    const { rawKey, keyHash, keyPrefix } = await generateApiKeyPair();
    const insertRes = await sbRest(env, 'api_credentials', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify([
        {
          api_client_id: client.id,
          key_hash: keyHash,
          key_prefix: keyPrefix,
          status: 'active',
        },
      ]),
    });

    if (!insertRes.ok) {
      return { statusCode: 502, body: { status: 'error', error: 'Failed to generate API key' } };
    }

    const created = (await insertRes.json()) as Array<{ id: string; key_prefix: string; created_at: string }>;
    return {
      statusCode: 200,
      body: {
        status: 'success',
        data: {
          apiKey: rawKey, // Returned ONCE only!
          keyPrefix,
          credentialId: created?.[0]?.id,
          createdAt: created?.[0]?.created_at || new Date().toISOString(),
          clientId: client.id,
        },
      },
    };
  } catch (err: any) {
    return { statusCode: 500, body: { status: 'error', error: err?.message || 'Failed to generate API key' } };
  }
}

export async function revokeUserApiKey(
  env: ApiProviderEnv,
  userId: string
): Promise<ApiEngineResult> {
  try {
    const clientRes = await sbRest(
      env,
      `api_clients?user_id=eq.${encodeURIComponent(userId)}&select=id`
    );
    const rows = clientRes.ok ? ((await clientRes.json()) as Array<{ id: string }>) : [];
    const clientId = rows?.[0]?.id;
    if (!clientId) {
      return { statusCode: 404, body: { status: 'error', error: 'API client not found' } };
    }

    await sbRest(
      env,
      `api_credentials?api_client_id=eq.${encodeURIComponent(clientId)}&status=eq.active`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          status: 'revoked',
          revoked_at: new Date().toISOString(),
        }),
      }
    );

    return {
      statusCode: 200,
      body: { status: 'success', message: 'API key revoked successfully.' },
    };
  } catch (err: any) {
    return { statusCode: 500, body: { status: 'error', error: err?.message || 'Failed to revoke API key' } };
  }
}

// ============================================================================
// 2. PUBLIC SMM PANEL API V2 ENDPOINT HANDLER (/api/v2)
// ============================================================================

async function writeApiRequestLog(
  env: ApiProviderEnv,
  entry: {
    apiClientId: string | null;
    action: string;
    method: string;
    endpoint: string;
    responseStatus: number;
    responseTimeMs: number;
    requestIp: string;
    errorCode?: string;
    errorMessage?: string;
  }
): Promise<void> {
  try {
    await sbRest(env, 'api_request_logs', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify([
        {
          api_client_id: entry.apiClientId,
          action: entry.action.slice(0, 40),
          method: entry.method.slice(0, 10),
          endpoint: entry.endpoint.slice(0, 80),
          response_status: entry.responseStatus,
          response_time_ms: Math.max(0, Math.round(entry.responseTimeMs)),
          request_ip: entry.requestIp.slice(0, 64),
          error_code: entry.errorCode ? entry.errorCode.slice(0, 64) : null,
          error_message: entry.errorMessage ? entry.errorMessage.slice(0, 240) : null,
        },
      ]),
    });
  } catch {
    // Non-fatal logging failure
  }
}

export interface PublicSmmApiRequest {
  method: string;
  endpoint: string;
  clientIp: string;
  rawKey: string;
  action: string;
  params: Record<string, string>;
}

export async function handlePublicSmmApiRequest(
  env: ApiProviderEnv,
  req: PublicSmmApiRequest
): Promise<ApiEngineResult> {
  const startedAt = Date.now();
  const action = String(req.action || '').trim().toLowerCase() || 'unknown';

  const respond = async (
    statusCode: number,
    body: Record<string, unknown> | Array<Record<string, unknown>>,
    apiClientId: string | null,
    errorCode?: string,
    errorMessage?: string
  ): Promise<ApiEngineResult> => {
    void writeApiRequestLog(env, {
      apiClientId,
      action,
      method: req.method,
      endpoint: req.endpoint,
      responseStatus: statusCode,
      responseTimeMs: Date.now() - startedAt,
      requestIp: req.clientIp,
      errorCode,
      errorMessage,
    });
    return { statusCode, body };
  };

  if (!req.rawKey || req.rawKey.length < 16 || req.rawKey.length > 160) {
    return respond(
      401,
      { error: 'Invalid or missing API key', code: 'INVALID_API_KEY' },
      null,
      'INVALID_API_KEY',
      'Invalid or missing API key'
    );
  }

  let keyHash: string;
  try {
    keyHash = await hashApiKey(req.rawKey);
  } catch {
    return respond(401, { error: 'Invalid API key', code: 'INVALID_API_KEY' }, null, 'INVALID_API_KEY', 'Hash error');
  }

  // Authenticate API key hash
  const credRes = await sbRest(
    env,
    `api_credentials?key_hash=eq.${encodeURIComponent(keyHash)}&select=id,api_client_id,status`
  );
  if (!credRes.ok) {
    return respond(503, { error: 'Authentication service unavailable', code: 'SERVICE_UNAVAILABLE' }, null, 'SERVICE_UNAVAILABLE');
  }
  const credRows = (await credRes.json()) as Array<{ id: string; api_client_id: string; status: string }>;
  const cred = credRows?.[0];
  if (!cred || cred.status !== 'active') {
    return respond(
      401,
      { error: 'Invalid or revoked API key', code: 'INVALID_API_KEY' },
      cred?.api_client_id || null,
      'INVALID_API_KEY',
      'Credential not found or revoked'
    );
  }

  const clientRes = await sbRest(
    env,
    `api_clients?id=eq.${encodeURIComponent(cred.api_client_id)}&select=*`
  );
  const clientRows = clientRes.ok ? ((await clientRes.json()) as ApiClientRecord[]) : [];
  const client = clientRows?.[0];
  if (!client) {
    return respond(401, { error: 'API client not found', code: 'CLIENT_NOT_FOUND' }, cred.api_client_id, 'CLIENT_NOT_FOUND');
  }

  if (client.status === 'suspended') {
    return respond(
      403,
      { error: 'API access is suspended. Contact SMM Zone support.', code: 'CLIENT_SUSPENDED' },
      client.id,
      'CLIENT_SUSPENDED',
      'Client suspended'
    );
  }
  if (client.status === 'revoked') {
    return respond(
      403,
      { error: 'API access has been permanently revoked.', code: 'CLIENT_REVOKED' },
      client.id,
      'CLIENT_REVOKED',
      'Client revoked'
    );
  }

  // Touch last_used_at asynchronously
  void sbRest(env, `api_credentials?id=eq.${encodeURIComponent(cred.id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ last_used_at: new Date().toISOString() }),
  }).catch(() => {});

  // Dispatch by SMM panel action
  if (action === 'services') {
    const [settingsRes, servicesRes] = await Promise.all([
      sbRest(
        env,
        'api_service_settings?api_enabled=eq.true&api_available=eq.true&select=service_id,api_rate_per_1000,api_min_quantity,api_max_quantity,refill_supported,cancel_supported'
      ),
      sbRest(
        env,
        'services?active=eq.true&approved=eq.true&select=id,name,category,description,min_quantity,max_quantity'
      ),
    ]);

    if (!settingsRes.ok || !servicesRes.ok) {
      return respond(502, { error: 'Failed to load services', code: 'SERVICES_LOAD_FAILED' }, client.id, 'SERVICES_LOAD_FAILED');
    }

    const apiSettings = (await settingsRes.json()) as Array<{
      service_id: string;
      api_rate_per_1000: number;
      api_min_quantity: number;
      api_max_quantity: number;
      refill_supported: boolean;
      cancel_supported: boolean;
    }>;
    const services = (await servicesRes.json()) as Array<{
      id: string;
      name: string;
      category: string;
      description?: string;
      min_quantity: number;
      max_quantity: number;
    }>;

    const svcMap = new Map(services.map((s) => [s.id, s]));
    const payload = apiSettings
      .map((cfg) => {
        const svc = svcMap.get(cfg.service_id);
        if (!svc) return null;
        return {
          service: svc.id,
          name: svc.name,
          type: 'Default',
          category: svc.category,
          rate: Number(cfg.api_rate_per_1000).toFixed(2),
          min: String(cfg.api_min_quantity || svc.min_quantity),
          max: String(cfg.api_max_quantity || svc.max_quantity),
          description: svc.description || '',
          refill: Boolean(cfg.refill_supported),
          cancel: Boolean(cfg.cancel_supported),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return respond(200, payload, client.id);
  }

  if (action === 'balance') {
    const walletRes = await sbRest(
      env,
      `api_wallets?api_client_id=eq.${encodeURIComponent(client.id)}&select=available_balance,currency`
    );
    if (!walletRes.ok) {
      return respond(502, { error: 'Failed to load API wallet balance', code: 'WALLET_LOAD_FAILED' }, client.id, 'WALLET_LOAD_FAILED');
    }
    const walletRows = (await walletRes.json()) as Array<{ available_balance: number; currency: string }>;
    const wallet = walletRows?.[0];
    return respond(
      200,
      {
        balance: Number(wallet?.available_balance || 0).toFixed(2),
        currency: wallet?.currency || 'INR',
      },
      client.id
    );
  }

  if (action === 'add') {
    const serviceId = String(req.params.service || '').trim();
    const link = String(req.params.link || '').trim();
    const quantity = Number(req.params.quantity);
    const clientOrderId = String(req.params.client_order_id || req.params.request_id || '').trim().slice(0, 100);

    if (!serviceId) {
      return respond(400, { error: 'Missing service parameter', code: 'INVALID_SERVICE' }, client.id, 'INVALID_SERVICE');
    }
    if (!link || link.length < 3 || link.length > 300) {
      return respond(400, { error: 'Invalid link parameter (must be 3-300 chars)', code: 'INVALID_LINK' }, client.id, 'INVALID_LINK');
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      return respond(400, { error: 'Quantity must be a positive integer', code: 'INVALID_QUANTITY' }, client.id, 'INVALID_QUANTITY');
    }

    const [cfgRes, svcRes] = await Promise.all([
      sbRest(env, `api_service_settings?service_id=eq.${encodeURIComponent(serviceId)}&select=*`),
      sbRest(env, `services?id=eq.${encodeURIComponent(serviceId)}&select=id,name,category,active,approved`),
    ]);

    const cfgRows = cfgRes.ok ? ((await cfgRes.json()) as Array<any>) : [];
    const svcRows = svcRes.ok ? ((await svcRes.json()) as Array<any>) : [];
    const apiCfg = cfgRows?.[0];
    const svc = svcRows?.[0];

    if (!svc || !svc.active || !svc.approved || !apiCfg || !apiCfg.api_enabled || !apiCfg.api_available) {
      return respond(
        400,
        { error: 'Service not found or not enabled for API access', code: 'SERVICE_UNAVAILABLE' },
        client.id,
        'SERVICE_UNAVAILABLE'
      );
    }

    if (quantity < Number(apiCfg.api_min_quantity) || quantity > Number(apiCfg.api_max_quantity)) {
      return respond(
        400,
        {
          error: `Quantity must be between ${apiCfg.api_min_quantity} and ${apiCfg.api_max_quantity}`,
          code: 'QUANTITY_OUT_OF_RANGE',
        },
        client.id,
        'QUANTITY_OUT_OF_RANGE'
      );
    }

    const totalAmount = Math.max(0.01, round2((Number(apiCfg.api_rate_per_1000) * quantity) / 1000));
    const idempotencyKey = clientOrderId
      ? `api:${client.id}:${clientOrderId}`
      : `api_auto:${client.id}:${crypto.randomUUID()}`;

    const rpcRes = await sbRpc<
      Array<{
        ok: boolean;
        error_code: string | null;
        error_message: string | null;
        order_id: string | null;
        balance_after: number | null;
      }>
    >(env, 'api_wallet_place_order', {
      p_api_client_id: client.id,
      p_user_id: client.user_id,
      p_service_id: svc.id,
      p_service_name: svc.name,
      p_category: svc.category || 'SMM',
      p_target: link,
      p_quantity: quantity,
      p_total_amount: totalAmount,
      p_idempotency_key: idempotencyKey,
      p_client_order_id: clientOrderId || null,
      p_reference_id: null,
    });

    if (!rpcRes.ok || !Array.isArray(rpcRes.data) || rpcRes.data.length === 0) {
      return respond(
        502,
        { error: 'Order processing failed', code: 'ORDER_PROCESSING_ERROR' },
        client.id,
        'ORDER_PROCESSING_ERROR',
        rpcRes.error
      );
    }

    const outcome = rpcRes.data[0];
    if (!outcome.ok) {
      const code = outcome.error_code || 'ORDER_REJECTED';
      const httpStatus =
        code === 'INSUFFICIENT_BALANCE'
          ? 402
          : code === 'DUPLICATE_ORDER'
          ? 409
          : code === 'CLIENT_INACTIVE'
          ? 403
          : 400;
      return respond(
        httpStatus,
        {
          error: outcome.error_message || 'Order rejected',
          code,
          ...(outcome.order_id ? { order: outcome.order_id } : {}),
        },
        client.id,
        code,
        outcome.error_message || undefined
      );
    }

    void emitAdminNotification(env, {
      eventKey: `api_order:${outcome.order_id}`,
      type: 'new_order',
      category: 'orders',
      title: 'New API Order Placed',
      message: `API client ${client.client_name} placed order #${String(outcome.order_id).slice(0, 8)} (${svc.name}) for ₹${totalAmount.toFixed(2)}`,
      targetRoute: '/admin/api-orders',
      entityId: outcome.order_id || undefined,
    });

    return respond(
      200,
      {
        order: outcome.order_id,
        charge: totalAmount.toFixed(2),
        currency: 'INR',
      },
      client.id
    );
  }

  if (action === 'status') {
    // Support both single `order` and multi `orders` if passed
    if (req.params.orders) {
      return handleMultiOrderStatus(env, client, req.params.orders, respond);
    }
    const orderId = String(req.params.order || '').trim();
    if (!orderId) {
      return respond(400, { error: 'Missing order ID', code: 'INVALID_ORDER_ID' }, client.id, 'INVALID_ORDER_ID');
    }

    const orderRes = await sbRest(
      env,
      `orders?id=eq.${encodeURIComponent(orderId)}&api_client_id=eq.${encodeURIComponent(client.id)}&order_source=eq.api&select=id,service_id,quantity,total_amount,status,created_at,updated_at`
    );
    if (!orderRes.ok) {
      return respond(502, { error: 'Failed to check order status', code: 'STATUS_CHECK_FAILED' }, client.id, 'STATUS_CHECK_FAILED');
    }
    const rows = (await orderRes.json()) as Array<any>;
    const row = rows?.[0];
    if (!row) {
      return respond(404, { error: 'Incorrect order ID', code: 'ORDER_NOT_FOUND' }, client.id, 'ORDER_NOT_FOUND');
    }

    return respond(
      200,
      {
        order: row.id,
        charge: Number(row.total_amount || 0).toFixed(2),
        start_count: '0',
        status: row.status,
        remains: row.status === 'Completed' ? '0' : String(row.quantity),
        currency: 'INR',
        service: row.service_id,
        quantity: row.quantity,
        created_at: row.created_at,
        updated_at: row.updated_at,
      },
      client.id
    );
  }

  if (action === 'orders') {
    return handleMultiOrderStatus(env, client, req.params.orders || '', respond);
  }

  if (action === 'cancel') {
    const orderId = String(req.params.order || '').trim();
    if (!orderId) {
      return respond(400, { error: 'Missing order ID', code: 'INVALID_ORDER_ID' }, client.id, 'INVALID_ORDER_ID');
    }
    const orderRes = await sbRest(
      env,
      `orders?id=eq.${encodeURIComponent(orderId)}&api_client_id=eq.${encodeURIComponent(client.id)}&order_source=eq.api&select=id,service_id,status,total_amount`
    );
    const rows = orderRes.ok ? ((await orderRes.json()) as Array<any>) : [];
    const order = rows?.[0];
    if (!order) {
      return respond(404, { error: 'Incorrect order ID', code: 'ORDER_NOT_FOUND' }, client.id, 'ORDER_NOT_FOUND');
    }
    if (order.status !== 'Pending') {
      return respond(
        400,
        { error: `Order in '${order.status}' status cannot be cancelled via API`, code: 'CANCEL_NOT_ELIGIBLE' },
        client.id,
        'CANCEL_NOT_ELIGIBLE'
      );
    }

    const svcCfgRes = await sbRest(
      env,
      `api_service_settings?service_id=eq.${encodeURIComponent(order.service_id)}&select=cancel_supported`
    );
    const svcCfg = svcCfgRes.ok ? ((await svcCfgRes.json()) as Array<{ cancel_supported?: boolean }>)?.[0] : null;
    if (svcCfg && svcCfg.cancel_supported === false) {
      return respond(400, { error: 'Cancel is not supported for this service', code: 'CANCEL_NOT_SUPPORTED' }, client.id, 'CANCEL_NOT_SUPPORTED');
    }

    await sbRest(env, `orders?id=eq.${encodeURIComponent(order.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'Cancelled', updated_at: new Date().toISOString() }),
    });

    const refundRes = await sbRpc<Array<{ ok: boolean; refunded_amount: number }>>(
      env,
      'api_wallet_refund_order',
      {
        p_order_id: order.id,
        p_admin_actor: `api_client:${client.id}`,
        p_reason: 'API client cancel request',
      }
    );

    return respond(
      200,
      {
        order: order.id,
        cancel: {
          status: 'Cancelled',
          refunded: Boolean(refundRes.ok && refundRes.data?.[0]?.ok),
        },
      },
      client.id
    );
  }

  if (action === 'refill') {
    const orderId = String(req.params.order || '').trim();
    if (!orderId) {
      return respond(400, { error: 'Missing order ID', code: 'INVALID_ORDER_ID' }, client.id, 'INVALID_ORDER_ID');
    }
    const orderRes = await sbRest(
      env,
      `orders?id=eq.${encodeURIComponent(orderId)}&api_client_id=eq.${encodeURIComponent(client.id)}&order_source=eq.api&select=id,service_id,status`
    );
    const rows = orderRes.ok ? ((await orderRes.json()) as Array<any>) : [];
    const order = rows?.[0];
    if (!order) {
      return respond(404, { error: 'Incorrect order ID', code: 'ORDER_NOT_FOUND' }, client.id, 'ORDER_NOT_FOUND');
    }
    const svcCfgRes = await sbRest(
      env,
      `api_service_settings?service_id=eq.${encodeURIComponent(order.service_id)}&select=refill_supported`
    );
    const svcCfg = svcCfgRes.ok ? ((await svcCfgRes.json()) as Array<{ refill_supported?: boolean }>)?.[0] : null;
    if (!svcCfg?.refill_supported || order.status !== 'Completed') {
      return respond(
        400,
        { error: 'Order is not eligible for refill', code: 'REFILL_NOT_ELIGIBLE' },
        client.id,
        'REFILL_NOT_ELIGIBLE'
      );
    }
    return respond(200, { refill: `refill_${order.id.slice(0, 8)}`, status: 'Pending' }, client.id);
  }

  return respond(400, { error: 'Incorrect action', code: 'INVALID_ACTION' }, client.id, 'INVALID_ACTION');
}

async function handleMultiOrderStatus(
  env: ApiProviderEnv,
  client: ApiClientRecord,
  rawOrders: string,
  respond: (
    statusCode: number,
    body: Record<string, unknown> | Array<Record<string, unknown>>,
    apiClientId: string | null,
    errorCode?: string,
    errorMessage?: string
  ) => Promise<ApiEngineResult>
): Promise<ApiEngineResult> {
  const ids = Array.from(
    new Set(
      String(rawOrders || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
  if (ids.length === 0) {
    return respond(400, { error: 'Missing orders parameter', code: 'INVALID_ORDER_IDS' }, client.id, 'INVALID_ORDER_IDS');
  }
  if (ids.length > 100) {
    return respond(
      400,
      { error: 'Too many order IDs requested (maximum 100 per request)', code: 'TOO_MANY_ORDER_IDS' },
      client.id,
      'TOO_MANY_ORDER_IDS'
    );
  }

  const encodedList = ids.map((id) => `"${id.replace(/"/g, '')}"`).join(',');
  const res = await sbRest(
    env,
    `orders?id=in.(${encodeURIComponent(encodedList)})&api_client_id=eq.${encodeURIComponent(client.id)}&order_source=eq.api&select=id,quantity,total_amount,status,created_at`
  );
  if (!res.ok) {
    return respond(502, { error: 'Failed to load orders', code: 'STATUS_CHECK_FAILED' }, client.id, 'STATUS_CHECK_FAILED');
  }
  const rows = (await res.json()) as Array<any>;
  const map = new Map(rows.map((r) => [String(r.id), r]));

  const result: Record<string, unknown> = {};
  for (const id of ids) {
    const row = map.get(id);
    if (!row) {
      result[id] = { error: 'Incorrect order ID' };
    } else {
      result[id] = {
        charge: Number(row.total_amount || 0).toFixed(2),
        start_count: '0',
        status: row.status,
        remains: row.status === 'Completed' ? '0' : String(row.quantity),
        currency: 'INR',
      };
    }
  }
  return respond(200, result, client.id);
}

// ============================================================================
// 3. ORDER REFUND HOOK FOR EXISTING ADMIN ORDER PROCESSING
// ============================================================================

export async function refundApiOrderIfEligible(
  env: ApiProviderEnv,
  orderId: string,
  adminActor: string,
  reason = 'Order cancelled/refunded by admin'
): Promise<{ attempted: boolean; refunded: boolean; amount?: number; error?: string }> {
  try {
    const orderRes = await sbRest(
      env,
      `orders?id=eq.${encodeURIComponent(orderId)}&select=id,order_source,api_client_id,api_refunded`
    );
    if (!orderRes.ok) return { attempted: false, refunded: false };
    const rows = (await orderRes.json()) as Array<{
      id: string;
      order_source?: string;
      api_client_id?: string | null;
      api_refunded?: boolean;
    }>;
    const order = rows?.[0];
    if (!order || order.order_source !== 'api' || !order.api_client_id) {
      return { attempted: false, refunded: false };
    }
    if (order.api_refunded) {
      return { attempted: true, refunded: false, error: 'Already refunded' };
    }
    const rpcRes = await sbRpc<
      Array<{ ok: boolean; already_refunded: boolean; refunded_amount: number; error_message: string | null }>
    >(env, 'api_wallet_refund_order', {
      p_order_id: orderId,
      p_admin_actor: adminActor,
      p_reason: reason,
    });
    if (!rpcRes.ok || !rpcRes.data?.[0]?.ok) {
      return {
        attempted: true,
        refunded: false,
        error: rpcRes.data?.[0]?.error_message || rpcRes.error || 'Refund failed',
      };
    }
    return {
      attempted: true,
      refunded: !rpcRes.data[0].already_refunded,
      amount: Number(rpcRes.data[0].refunded_amount || 0),
    };
  } catch (err: any) {
    return { attempted: true, refunded: false, error: err?.message || 'Refund error' };
  }
}

// ============================================================================
// 4. ADMIN API MANAGEMENT — CLIENTS, WALLETS, ORDERS, SERVICES & ANALYTICS
// ============================================================================

export async function listAdminApiClients(env: ApiProviderEnv, isAdmin: boolean): Promise<ApiEngineResult> {
  if (!isAdmin) return { statusCode: 403, body: { status: 'error', error: 'Admin authorization required' } };
  try {
    const [clientsRes, walletsRes, ordersRes] = await Promise.all([
      sbRest(env, 'api_clients?order=created_at.desc&limit=500&select=*'),
      sbRest(env, 'api_wallets?select=*'),
      sbRest(env, 'orders?order_source=eq.api&select=id,api_client_id,total_amount,status'),
    ]);

    const clients = clientsRes.ok ? ((await clientsRes.json()) as ApiClientRecord[]) : [];
    const wallets = walletsRes.ok ? ((await walletsRes.json()) as ApiWalletRecord[]) : [];
    const orders = ordersRes.ok ? ((await ordersRes.json()) as Array<any>) : [];

    const walletMap = new Map(wallets.map((w) => [w.api_client_id, w]));
    const orderStatsMap = new Map<string, { totalOrders: number; totalSpending: number }>();
    for (const o of orders) {
      if (!o.api_client_id) continue;
      const cur = orderStatsMap.get(o.api_client_id) || { totalOrders: 0, totalSpending: 0 };
      cur.totalOrders += 1;
      if (o.status !== 'Cancelled' && o.status !== 'Failed') {
        cur.totalSpending = round2(cur.totalSpending + Number(o.total_amount || 0));
      }
      orderStatsMap.set(o.api_client_id, cur);
    }

    const enriched = clients.map((c) => {
      const w = walletMap.get(c.id);
      const stats = orderStatsMap.get(c.id) || { totalOrders: 0, totalSpending: 0 };
      return {
        ...c,
        wallet_balance: Number(w?.available_balance || 0),
        total_deposits: Number(w?.total_deposits || 0),
        total_spending: Number(w?.total_spending || stats.totalSpending),
        total_refunds: Number(w?.total_refunds || 0),
        total_orders: stats.totalOrders,
        currency: w?.currency || 'INR',
      };
    });

    return { statusCode: 200, body: { status: 'success', data: enriched } };
  } catch (err: any) {
    return { statusCode: 500, body: { status: 'error', error: err?.message || 'Failed to load API clients' } };
  }
}

export async function getAdminApiClientDetails(
  env: ApiProviderEnv,
  isAdmin: boolean,
  clientId: string
): Promise<ApiEngineResult> {
  if (!isAdmin) return { statusCode: 403, body: { status: 'error', error: 'Admin authorization required' } };
  try {
    const [clientRes, walletRes, ordersRes, txRes, logsRes, auditRes, credRes] = await Promise.all([
      sbRest(env, `api_clients?id=eq.${encodeURIComponent(clientId)}&select=*`),
      sbRest(env, `api_wallets?api_client_id=eq.${encodeURIComponent(clientId)}&select=*`),
      sbRest(env, `orders?api_client_id=eq.${encodeURIComponent(clientId)}&order_source=eq.api&order=created_at.desc&limit=200&select=*`),
      sbRest(env, `api_wallet_transactions?api_client_id=eq.${encodeURIComponent(clientId)}&order=created_at.desc&limit=200&select=*`),
      sbRest(env, `api_request_logs?api_client_id=eq.${encodeURIComponent(clientId)}&order=created_at.desc&limit=150&select=*`),
      sbRest(env, `api_audit_logs?api_client_id=eq.${encodeURIComponent(clientId)}&order=created_at.desc&limit=100&select=*`),
      sbRest(env, `api_credentials?api_client_id=eq.${encodeURIComponent(clientId)}&order=created_at.desc&limit=10&select=id,key_prefix,status,last_used_at,created_at,revoked_at`),
    ]);

    const clients = clientRes.ok ? ((await clientRes.json()) as ApiClientRecord[]) : [];
    const client = clients?.[0];
    if (!client) {
      return { statusCode: 404, body: { status: 'error', error: 'API client not found' } };
    }

    const wallet = (walletRes.ok ? ((await walletRes.json()) as ApiWalletRecord[]) : [])?.[0] || {
      api_client_id: client.id,
      user_id: client.user_id,
      available_balance: 0,
      total_deposits: 0,
      total_spending: 0,
      total_refunds: 0,
      currency: 'INR',
    };

    const orders = ordersRes.ok ? ((await ordersRes.json()) as Array<any>) : [];
    const logs = logsRes.ok ? ((await logsRes.json()) as Array<any>) : [];

    const orderOverview = {
      total: orders.length,
      pending: orders.filter((o) => o.status === 'Pending').length,
      processing: orders.filter((o) => o.status === 'Processing' || o.status === 'In Progress').length,
      completed: orders.filter((o) => o.status === 'Completed').length,
      cancelled: orders.filter((o) => o.status === 'Cancelled').length,
      failed: orders.filter((o) => o.status === 'Failed').length,
    };

    const failedRequests = logs.filter((l) => Number(l.response_status) >= 400);

    return {
      statusCode: 200,
      body: {
        status: 'success',
        data: {
          client,
          wallet,
          orderOverview,
          orders,
          transactions: txRes.ok ? await txRes.json() : [],
          logs,
          failedRequestsCount: failedRequests.length,
          auditLogs: auditRes.ok ? await auditRes.json() : [],
          credentials: credRes.ok ? await credRes.json() : [],
        },
      },
    };
  } catch (err: any) {
    return { statusCode: 500, body: { status: 'error', error: err?.message || 'Failed to load client details' } };
  }
}

export async function updateAdminApiClientStatus(
  env: ApiProviderEnv,
  isAdmin: boolean,
  adminActor: string,
  clientId: string,
  status: 'active' | 'suspended' | 'revoked',
  reason?: string
): Promise<ApiEngineResult> {
  if (!isAdmin) return { statusCode: 403, body: { status: 'error', error: 'Admin authorization required' } };
  try {
    const patchRes = await sbRest(env, `api_clients?id=eq.${encodeURIComponent(clientId)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ status, updated_at: new Date().toISOString() }),
    });
    if (!patchRes.ok) {
      return { statusCode: 502, body: { status: 'error', error: 'Failed to update API client status' } };
    }
    const rows = (await patchRes.json()) as ApiClientRecord[];
    if (!rows?.[0]) {
      return { statusCode: 404, body: { status: 'error', error: 'API client not found' } };
    }

    if (status === 'revoked') {
      await sbRest(
        env,
        `api_credentials?api_client_id=eq.${encodeURIComponent(clientId)}&status=eq.active`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ status: 'revoked', revoked_at: new Date().toISOString() }),
        }
      );
    }

    await sbRest(env, 'api_audit_logs', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify([
        {
          api_client_id: clientId,
          admin_actor: adminActor,
          action: `client_status_${status}`,
          reason: (reason || `Admin changed API client status to ${status}`).slice(0, 250),
          metadata: { status },
        },
      ]),
    });

    return { statusCode: 200, body: { status: 'success', data: rows[0] } };
  } catch (err: any) {
    return { statusCode: 500, body: { status: 'error', error: err?.message || 'Failed to update client status' } };
  }
}

export async function adjustAdminApiWallet(
  env: ApiProviderEnv,
  isAdmin: boolean,
  adminActor: string,
  input: { apiClientId: string; amount: number; direction: 'add' | 'deduct'; reason: string }
): Promise<ApiEngineResult> {
  if (!isAdmin) return { statusCode: 403, body: { status: 'error', error: 'Admin authorization required' } };
  const amount = round2(Number(input.amount));
  const reason = String(input.reason || '').trim();
  if (!Number.isFinite(amount) || amount <= 0) {
    return { statusCode: 400, body: { status: 'error', error: 'Amount must be positive' } };
  }
  if (reason.length < 3) {
    return { statusCode: 400, body: { status: 'error', error: 'A mandatory reason (min 3 chars) is required' } };
  }

  const refId = `admin_adj:${input.apiClientId}:${crypto.randomUUID()}`;
  const rpcRes = await sbRpc<
    Array<{ ok: boolean; error_message: string | null; balance_before: number | null; balance_after: number | null }>
  >(env, 'api_wallet_admin_adjust', {
    p_api_client_id: input.apiClientId,
    p_amount: amount,
    p_direction: input.direction,
    p_reason: reason,
    p_admin_actor: adminActor,
    p_reference_id: refId,
  });

  if (!rpcRes.ok || !rpcRes.data?.[0]) {
    return { statusCode: 502, body: { status: 'error', error: rpcRes.error || 'Failed to adjust API wallet' } };
  }
  const outcome = rpcRes.data[0];
  if (!outcome.ok) {
    return { statusCode: 400, body: { status: 'error', error: outcome.error_message || 'Adjustment rejected' } };
  }

  return {
    statusCode: 200,
    body: {
      status: 'success',
      data: {
        referenceId: refId,
        balanceBefore: outcome.balance_before,
        balanceAfter: outcome.balance_after,
      },
    },
  };
}

export async function listAdminApiOrders(env: ApiProviderEnv, isAdmin: boolean): Promise<ApiEngineResult> {
  if (!isAdmin) return { statusCode: 403, body: { status: 'error', error: 'Admin authorization required' } };
  try {
    const [ordersRes, clientsRes] = await Promise.all([
      sbRest(
        env,
        'orders?order_source=eq.api&order=created_at.desc&limit=500&select=id,user_id,api_client_id,client_order_id,service_id,service_name,category,target,quantity,total_amount,status,provider_order_id,provider_status,api_refunded,created_at,updated_at'
      ),
      sbRest(env, 'api_clients?select=id,client_name,username,email,website_domain'),
    ]);

    const orders = ordersRes.ok ? ((await ordersRes.json()) as Array<any>) : [];
    const clients = clientsRes.ok ? ((await clientsRes.json()) as Array<any>) : [];
    const clientMap = new Map(clients.map((c) => [c.id, c]));

    const enriched = orders.map((o) => {
      const c = o.api_client_id ? clientMap.get(o.api_client_id) : null;
      return {
        ...o,
        api_client_name: c?.client_name || 'Unknown Client',
        api_client_username: c?.username || '',
        api_client_email: c?.email || '',
        api_client_domain: c?.website_domain || '',
      };
    });

    return { statusCode: 200, body: { status: 'success', data: enriched } };
  } catch (err: any) {
    return { statusCode: 500, body: { status: 'error', error: err?.message || 'Failed to load API orders' } };
  }
}

export async function listAdminApiServices(env: ApiProviderEnv, isAdmin: boolean): Promise<ApiEngineResult> {
  if (!isAdmin) return { statusCode: 403, body: { status: 'error', error: 'Admin authorization required' } };
  try {
    const [servicesRes, settingsRes] = await Promise.all([
      sbRest(env, 'services?order=category.asc,name.asc&limit=2000&select=id,name,category,price_per_1000,min_quantity,max_quantity,active,approved'),
      sbRest(env, 'api_service_settings?select=*'),
    ]);

    const services = servicesRes.ok ? ((await servicesRes.json()) as Array<any>) : [];
    const settings = settingsRes.ok ? ((await settingsRes.json()) as Array<any>) : [];
    const cfgMap = new Map(settings.map((s) => [s.service_id, s]));

    const merged = services.map((svc) => {
      const cfg = cfgMap.get(svc.id);
      return {
        service_id: svc.id,
        name: svc.name,
        category: svc.category,
        web_price_per_1000: Number(svc.price_per_1000 || 0),
        web_active: Boolean(svc.active && svc.approved),
        api_enabled: Boolean(cfg?.api_enabled ?? false),
        api_available: Boolean(cfg?.api_available ?? true),
        api_rate_per_1000: cfg ? Number(cfg.api_rate_per_1000) : Number(svc.price_per_1000 || 0),
        api_min_quantity: cfg ? Number(cfg.api_min_quantity) : Number(svc.min_quantity || 10),
        api_max_quantity: cfg ? Number(cfg.api_max_quantity) : Number(svc.max_quantity || 100000),
        refill_supported: Boolean(cfg?.refill_supported ?? false),
        cancel_supported: Boolean(cfg?.cancel_supported ?? true),
        updated_at: cfg?.updated_at || null,
      };
    });

    return { statusCode: 200, body: { status: 'success', data: merged } };
  } catch (err: any) {
    return { statusCode: 500, body: { status: 'error', error: err?.message || 'Failed to load API services' } };
  }
}

export async function upsertAdminApiServiceSetting(
  env: ApiProviderEnv,
  isAdmin: boolean,
  adminActor: string,
  input: {
    serviceId: string;
    apiEnabled: boolean;
    apiRatePer1000: number;
    apiMinQuantity: number;
    apiMaxQuantity: number;
    apiAvailable: boolean;
    refillSupported?: boolean;
    cancelSupported?: boolean;
  }
): Promise<ApiEngineResult> {
  if (!isAdmin) return { statusCode: 403, body: { status: 'error', error: 'Admin authorization required' } };
  if (input.apiRatePer1000 < 0 || input.apiMinQuantity < 1 || input.apiMaxQuantity < input.apiMinQuantity) {
    return { statusCode: 400, body: { status: 'error', error: 'Invalid API service rate or quantity limits' } };
  }

  const res = await sbRest(env, 'api_service_settings?on_conflict=service_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify([
      {
        service_id: input.serviceId,
        api_enabled: Boolean(input.apiEnabled),
        api_rate_per_1000: round4(input.apiRatePer1000),
        api_min_quantity: Math.floor(input.apiMinQuantity),
        api_max_quantity: Math.floor(input.apiMaxQuantity),
        api_available: Boolean(input.apiAvailable),
        refill_supported: Boolean(input.refillSupported ?? false),
        cancel_supported: Boolean(input.cancelSupported ?? true),
        updated_at: new Date().toISOString(),
        updated_by: adminActor,
      },
    ]),
  });

  if (!res.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to save API service settings' } };
  }
  const rows = (await res.json()) as Array<any>;
  return { statusCode: 200, body: { status: 'success', data: rows[0] } };
}

export async function getAdminApiAnalytics(env: ApiProviderEnv, isAdmin: boolean): Promise<ApiEngineResult> {
  if (!isAdmin) return { statusCode: 403, body: { status: 'error', error: 'Admin authorization required' } };
  try {
    const [clientsRes, walletsRes, ordersRes, txRes] = await Promise.all([
      sbRest(env, 'api_clients?select=id,status,created_at'),
      sbRest(env, 'api_wallets?select=available_balance,total_deposits,total_spending,total_refunds'),
      sbRest(env, 'orders?order_source=eq.api&select=id,total_amount,status,created_at'),
      sbRest(env, 'api_wallet_transactions?select=type,amount,status,created_at'),
    ]);

    const clients = clientsRes.ok ? ((await clientsRes.json()) as Array<any>) : [];
    const wallets = walletsRes.ok ? ((await walletsRes.json()) as Array<any>) : [];
    const orders = ordersRes.ok ? ((await ordersRes.json()) as Array<any>) : [];
    const txs = txRes.ok ? ((await txRes.json()) as Array<any>) : [];

    const now = new Date();
    const todayPrefix = now.toISOString().slice(0, 10);
    const monthPrefix = now.toISOString().slice(0, 7);

    // Revenue = earned order amounts (excluding Cancelled and Failed orders; NEVER wallet deposits!)
    let totalApiRevenue = 0;
    let todayApiRevenue = 0;
    let monthlyApiRevenue = 0;

    for (const o of orders) {
      if (o.status === 'Cancelled' || o.status === 'Failed') continue;
      const amt = Number(o.total_amount || 0);
      totalApiRevenue = round2(totalApiRevenue + amt);
      const created = String(o.created_at || '');
      if (created.startsWith(todayPrefix)) {
        todayApiRevenue = round2(todayApiRevenue + amt);
      }
      if (created.startsWith(monthPrefix)) {
        monthlyApiRevenue = round2(monthlyApiRevenue + amt);
      }
    }

    const totalWalletDeposits = round2(
      txs
        .filter((t) => t.type === 'deposit' && t.status === 'Completed')
        .reduce((sum, t) => sum + Number(t.amount || 0), 0)
    );
    const totalWalletDeductions = round2(
      txs
        .filter((t) => t.type === 'order_deduction' && t.status === 'Completed')
        .reduce((sum, t) => sum + Number(t.amount || 0), 0)
    );
    const totalWalletRefunds = round2(
      txs
        .filter((t) => t.type === 'refund' && t.status === 'Completed')
        .reduce((sum, t) => sum + Number(t.amount || 0), 0)
    );
    const totalWalletLiability = round2(
      wallets.reduce((sum, w) => sum + Number(w.available_balance || 0), 0)
    );

    return {
      statusCode: 200,
      body: {
        status: 'success',
        data: {
          totalApiRevenue,
          todayApiRevenue,
          monthlyApiRevenue,
          totalApiClients: clients.length,
          activeApiClients: clients.filter((c) => c.status === 'active').length,
          suspendedApiClients: clients.filter((c) => c.status === 'suspended').length,
          revokedApiClients: clients.filter((c) => c.status === 'revoked').length,
          totalApiOrders: orders.length,
          totalWalletDeposits,
          totalWalletDeductions,
          totalWalletRefunds,
          totalWalletLiability,
        },
      },
    };
  } catch (err: any) {
    return { statusCode: 500, body: { status: 'error', error: err?.message || 'Failed to compute API analytics' } };
  }
}

export async function creditApiWalletFromVerifiedPayment(
  env: ApiProviderEnv,
  input: {
    userId: string;
    userEmail: string;
    amount: number;
    gateway: string;
    gatewayOrderId: string;
    paymentReference?: string;
  }
): Promise<{ ok: boolean; alreadyProcessed: boolean; balanceAfter?: number; error?: string }> {
  try {
    const { client } = await ensureApiClientAndWallet(env, {
      uid: input.userId,
      email: input.userEmail,
    });

    const refId = `api_deposit:${input.gateway}:${input.gatewayOrderId}`;
    const rpcRes = await sbRpc<
      Array<{ ok: boolean; already_processed: boolean; error_message: string | null; balance_after: number | null }>
    >(env, 'api_wallet_credit', {
      p_api_client_id: client.id,
      p_user_id: input.userId,
      p_amount: round2(input.amount),
      p_type: 'deposit',
      p_reference_id: refId,
      p_description: `API Wallet Recharge via ${input.gateway} (${input.paymentReference || input.gatewayOrderId})`,
      p_payment_gateway: input.gateway,
      p_admin_actor: 'payment_gateway',
    });

    if (!rpcRes.ok || !rpcRes.data?.[0]?.ok) {
      return {
        ok: false,
        alreadyProcessed: false,
        error: rpcRes.data?.[0]?.error_message || rpcRes.error || 'Failed to credit API wallet',
      };
    }

    // Record in api_wallet_recharges
    await sbRest(env, 'api_wallet_recharges?on_conflict=gateway_order_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([
        {
          api_client_id: client.id,
          user_id: input.userId,
          gateway: input.gateway,
          gateway_order_id: input.gatewayOrderId,
          payment_reference: input.paymentReference || input.gatewayOrderId,
          amount: round2(input.amount),
          currency: 'INR',
          status: 'Success',
          verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ]),
    });

    return {
      ok: true,
      alreadyProcessed: Boolean(rpcRes.data[0].already_processed),
      balanceAfter: Number(rpcRes.data[0].balance_after || 0),
    };
  } catch (err: any) {
    return { ok: false, alreadyProcessed: false, error: err?.message || 'API wallet credit failed' };
  }
}

export async function recordPendingApiWalletRecharge(
  env: ApiProviderEnv,
  input: {
    userId: string;
    userEmail: string;
    gateway: string;
    gatewayOrderId: string;
    amount: number;
  }
): Promise<void> {
  try {
    const { client } = await ensureApiClientAndWallet(env, {
      uid: input.userId,
      email: input.userEmail,
    });
    await sbRest(env, 'api_wallet_recharges?on_conflict=gateway_order_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([
        {
          api_client_id: client.id,
          user_id: input.userId,
          gateway: input.gateway,
          gateway_order_id: input.gatewayOrderId,
          amount: round2(input.amount),
          currency: 'INR',
          status: 'Pending',
          updated_at: new Date().toISOString(),
        },
      ]),
    });
  } catch {
    // Non-fatal
  }
}
