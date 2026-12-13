/**
 * Centralized Server-Side Authorization & Ownership Engine
 * Pure TypeScript (compatible with Node.js server.mjs and Cloudflare Workers).
 *
 * Security invariants:
 * - Never trusts userId, role, walletBalance, or ownership from client payloads.
 * - Derives caller identity strictly from verified Firebase token (uid, email).
 * - Uses SUPABASE_SERVICE_ROLE_KEY on the server while enforcing strict per-user
 *   or explicit admin scoping on every read, insert, update, and delete.
 */

export interface AuthzEnv {
  supabaseUrl?: string;
  supabaseKey?: string;
}

export interface AuthzResult {
  statusCode: number;
  body: Record<string, unknown>;
}

function getBaseAndHeaders(env: AuthzEnv): { baseUrl: string; headers: Record<string, string> } | null {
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

/**
 * Explicit ownership / admin guard against IDOR.
 */
export function assertOwnerOrAdmin(
  resourceUserId: string | null | undefined,
  callerUid: string,
  isAdmin: boolean
): { ok: true } | { ok: false; statusCode: 403; error: string } {
  if (isAdmin) return { ok: true };
  if (!resourceUserId || resourceUserId !== callerUid) {
    return {
      ok: false,
      statusCode: 403,
      error: 'Forbidden: you do not have permission to access this resource',
    };
  }
  return { ok: true };
}

export async function getAuthorizedUserWallet(
  env: AuthzEnv,
  callerUid: string
): Promise<AuthzResult> {
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }
  const res = await fetch(
    `${cfg.baseUrl}/rest/v1/wallets?user_id=eq.${encodeURIComponent(callerUid)}&select=user_id,available_balance,total_deposits,total_spending,currency,updated_at`,
    { headers: cfg.headers }
  );
  if (!res.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to load wallet' } };
  }
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  const row = rows?.[0] || {
    user_id: callerUid,
    available_balance: 0,
    total_deposits: 0,
    total_spending: 0,
    currency: 'INR',
  };
  return { statusCode: 200, body: { status: 'success', data: row } };
}

export async function listAuthorizedUserOrders(
  env: AuthzEnv,
  callerUid: string
): Promise<AuthzResult> {
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }
  const res = await fetch(
    `${cfg.baseUrl}/rest/v1/orders?user_id=eq.${encodeURIComponent(callerUid)}&order=created_at.desc&limit=200&select=id,user_id,service_id,service_name,category,target,quantity,total_amount,status,provider_order_id,provider_status,created_at,updated_at`,
    { headers: cfg.headers }
  );
  if (!res.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to load orders' } };
  }
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  return { statusCode: 200, body: { status: 'success', data: rows || [] } };
}

export async function listAuthorizedUserTransactions(
  env: AuthzEnv,
  callerUid: string
): Promise<AuthzResult> {
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }
  const res = await fetch(
    `${cfg.baseUrl}/rest/v1/transactions?user_id=eq.${encodeURIComponent(callerUid)}&order=created_at.desc&limit=200&select=id,user_id,type,amount,status,description,order_id,created_at`,
    { headers: cfg.headers }
  );
  if (!res.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to load transactions' } };
  }
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  return { statusCode: 200, body: { status: 'success', data: rows || [] } };
}

export async function listAuthorizedUserTickets(
  env: AuthzEnv,
  callerUid: string,
  isAdmin: boolean
): Promise<AuthzResult> {
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }
  const res = await fetch(
    `${cfg.baseUrl}/rest/v1/admin_settings?key=eq.support_tickets&select=value`,
    { headers: cfg.headers }
  );
  if (!res.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to load support tickets' } };
  }
  const rows = (await res.json()) as Array<{ value?: unknown }>;
  const all = Array.isArray(rows?.[0]?.value)
    ? (rows[0].value as Array<Record<string, unknown>>)
    : [];
  const filtered = isAdmin ? all : all.filter((t) => t.userId === callerUid);
  return { statusCode: 200, body: { status: 'success', data: filtered } };
}

export async function listAuthorizedUserNotifications(
  env: AuthzEnv,
  callerUid: string,
  isAdmin: boolean
): Promise<AuthzResult> {
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }
  const res = await fetch(
    `${cfg.baseUrl}/rest/v1/admin_settings?key=eq.notifications&select=value`,
    { headers: cfg.headers }
  );
  if (!res.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to load notifications' } };
  }
  const rows = (await res.json()) as Array<{ value?: unknown }>;
  const all = Array.isArray(rows?.[0]?.value)
    ? (rows[0].value as Array<Record<string, unknown>>)
    : [];
  const filtered = isAdmin
    ? all
    : all.filter((n) => n.userId === callerUid || n.broadcast === true);
  return { statusCode: 200, body: { status: 'success', data: filtered } };
}

export async function listAdminAllOrders(env: AuthzEnv, isAdmin: boolean): Promise<AuthzResult> {
  if (!isAdmin) {
    return { statusCode: 403, body: { status: 'error', error: 'Administrative privilege required' } };
  }
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }
  const res = await fetch(
    `${cfg.baseUrl}/rest/v1/orders?order=created_at.desc&limit=500&select=*`,
    { headers: cfg.headers }
  );
  if (!res.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to load orders' } };
  }
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  return { statusCode: 200, body: { status: 'success', data: rows || [] } };
}

export async function listAdminAllWallets(env: AuthzEnv, isAdmin: boolean): Promise<AuthzResult> {
  if (!isAdmin) {
    return { statusCode: 403, body: { status: 'error', error: 'Administrative privilege required' } };
  }
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }
  const res = await fetch(`${cfg.baseUrl}/rest/v1/wallets?select=*`, { headers: cfg.headers });
  if (!res.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to load wallets' } };
  }
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  return { statusCode: 200, body: { status: 'success', data: rows || [] } };
}

export async function getUserRegistrationStatus(
  env: AuthzEnv,
  callerUid: string
): Promise<AuthzResult> {
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }
  const [dirRes, walletRes] = await Promise.all([
    fetch(`${cfg.baseUrl}/rest/v1/admin_settings?key=eq.user_directory&select=value`, {
      headers: cfg.headers,
    }),
    fetch(
      `${cfg.baseUrl}/rest/v1/wallets?user_id=eq.${encodeURIComponent(callerUid)}&select=user_id`,
      { headers: cfg.headers }
    ),
  ]);
  const dirRows = dirRes.ok ? ((await dirRes.json()) as Array<{ value?: Record<string, { registered?: boolean }> }>) : [];
  const walletRows = walletRes.ok ? ((await walletRes.json()) as Array<{ user_id?: string }>) : [];
  const entry = dirRows?.[0]?.value?.[callerUid];
  const registered = entry?.registered === true || Boolean(walletRows?.[0]?.user_id);
  return { statusCode: 200, body: { status: 'success', registered } };
}

export async function completeUserRegistration(
  env: AuthzEnv,
  callerUid: string,
  callerEmail: string,
  displayName: string
): Promise<AuthzResult> {
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }
  const nowIso = new Date().toISOString();
  const cleanEmail = callerEmail.trim();
  const cleanName = displayName.trim() || cleanEmail.split('@')[0] || 'User';

  const dirRes = await fetch(
    `${cfg.baseUrl}/rest/v1/admin_settings?key=eq.user_directory&select=value`,
    { headers: cfg.headers }
  );
  const dirRows = dirRes.ok
    ? ((await dirRes.json()) as Array<{ value?: Record<string, Record<string, unknown>> }>)
    : [];
  const current = dirRows?.[0]?.value || {};
  const prevEntry = current[callerUid] || {};

  const nextDir = {
    ...current,
    [callerUid]: {
      ...prevEntry,
      uid: callerUid,
      email: cleanEmail,
      displayName: cleanName,
      registered: true,
      registeredAt: prevEntry.registeredAt || nowIso,
      lastSeenAt: nowIso,
    },
  };

  const upsertDirRes = await fetch(`${cfg.baseUrl}/rest/v1/admin_settings?on_conflict=key`, {
    method: 'POST',
    headers: { ...cfg.headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ key: 'user_directory', value: nextDir, updated_at: nowIso }]),
  });
  if (!upsertDirRes.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to save registration' } };
  }

  await fetch(`${cfg.baseUrl}/rest/v1/wallets`, {
    method: 'POST',
    headers: { ...cfg.headers, Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify([
      {
        user_id: callerUid,
        available_balance: 0,
        total_deposits: 0,
        total_spending: 0,
        currency: 'INR',
        updated_at: nowIso,
      },
    ]),
  });

  return { statusCode: 200, body: { status: 'success', registered: true, displayName: cleanName } };
}
