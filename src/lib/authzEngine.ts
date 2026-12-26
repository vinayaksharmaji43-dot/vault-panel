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
  vapidPublicKey?: string;
  vapidPrivateKey?: string;
  vapidSubject?: string;
}

import { emitAdminNotification } from './adminNotificationEngine.ts';
import { refundApiOrderIfEligible } from './apiProviderEngine.ts';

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
  const rawVal = rows?.[0]?.value as
    | { items?: Array<Record<string, unknown>> }
    | Array<Record<string, unknown>>
    | undefined;
  const all = Array.isArray(rawVal)
    ? rawVal
    : Array.isArray(rawVal?.items)
    ? rawVal.items
    : [];
  const filtered = isAdmin ? all : all.filter((t) => t.userId === callerUid);
  return { statusCode: 200, body: { status: 'success', data: filtered } };
}

export async function createAuthorizedUserTicket(
  env: AuthzEnv,
  callerUid: string,
  callerEmail: string,
  input: {
    subject: string;
    message: string;
    attachmentUrl?: string | null;
    attachmentName?: string | null;
  }
): Promise<AuthzResult> {
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }

  const nowIso = new Date().toISOString();
  const shortSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const id = `tkt_${Date.now()}_${shortSuffix.toLowerCase()}`;
  const ticketId = `TKT-${Date.now().toString().slice(-6)}-${shortSuffix}`;
  const firstMsgId = `msg_${Date.now()}_${shortSuffix.toLowerCase()}`;

  const record: Record<string, unknown> = {
    id,
    ticketId,
    userId: callerUid,
    userEmail: callerEmail,
    subject: input.subject.trim(),
    message: input.message.trim(),
    attachmentUrl: input.attachmentUrl || null,
    attachmentName: input.attachmentName || null,
    status: 'Open',
    adminReply: null,
    unreadByAdmin: true,
    unreadByUser: false,
    messages: [
      {
        id: firstMsgId,
        senderRole: 'user',
        senderEmail: callerEmail,
        message: input.message.trim(),
        attachmentUrl: input.attachmentUrl || null,
        attachmentName: input.attachmentName || null,
        createdAt: nowIso,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const getRes = await fetch(
    `${cfg.baseUrl}/rest/v1/admin_settings?key=eq.support_tickets&select=value`,
    { headers: cfg.headers }
  );
  if (!getRes.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to load support tickets' } };
  }
  const rows = (await getRes.json()) as Array<{ value?: unknown }>;
  const rawVal = rows?.[0]?.value as
    | { items?: Array<Record<string, unknown>> }
    | Array<Record<string, unknown>>
    | undefined;
  const existing = Array.isArray(rawVal)
    ? rawVal
    : Array.isArray(rawVal?.items)
    ? rawVal.items
    : [];
  const next = [record, ...existing.filter((t) => t?.id !== id)].slice(0, 500);

  const saveRes = await fetch(`${cfg.baseUrl}/rest/v1/admin_settings?on_conflict=key`, {
    method: 'POST',
    headers: { ...cfg.headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ key: 'support_tickets', value: next, updated_at: nowIso }]),
  });
  if (!saveRes.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to save support ticket' } };
  }

  void emitAdminNotification(env, {
    eventKey: `ticket_created:${id}`,
    type: 'new_ticket',
    category: 'tickets',
    title: 'New Support Ticket',
    message: `${callerEmail || 'Customer'}: ${input.subject.trim()}`,
    targetRoute: `/admin/support?ticket=${encodeURIComponent(id)}`,
    entityId: id,
  });

  return { statusCode: 201, body: { status: 'success', data: record } };
}

export async function replyToAuthorizedUserTicket(
  env: AuthzEnv,
  callerUid: string,
  callerEmail: string,
  input: {
    ticketId: string;
    message: string;
    attachmentUrl?: string | null;
    attachmentName?: string | null;
  }
): Promise<AuthzResult> {
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }

  const getRes = await fetch(
    `${cfg.baseUrl}/rest/v1/admin_settings?key=eq.support_tickets&select=value`,
    { headers: cfg.headers }
  );
  if (!getRes.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to load support tickets' } };
  }
  const rows = (await getRes.json()) as Array<{ value?: unknown }>;
  const rawVal = rows?.[0]?.value as
    | { items?: Array<Record<string, unknown>> }
    | Array<Record<string, unknown>>
    | undefined;
  const existing = Array.isArray(rawVal)
    ? rawVal
    : Array.isArray(rawVal?.items)
    ? rawVal.items
    : [];

  const target = existing.find((t) => t?.id === input.ticketId || t?.ticketId === input.ticketId);
  if (!target) {
    return { statusCode: 404, body: { status: 'error', error: 'Support ticket not found' } };
  }
  if (target.userId !== callerUid) {
    return {
      statusCode: 403,
      body: { status: 'error', error: 'Forbidden: you do not own this support ticket' },
    };
  }

  const nowIso = new Date().toISOString();
  const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const prevMessages = Array.isArray(target.messages)
    ? (target.messages as Array<Record<string, unknown>>)
    : [
        {
          id: `msg_init_${String(target.id || '0')}`,
          senderRole: 'user',
          senderEmail: target.userEmail,
          message: String(target.message || ''),
          attachmentUrl: target.attachmentUrl || null,
          attachmentName: target.attachmentName || null,
          createdAt: String(target.createdAt || nowIso),
        },
        ...(target.adminReply
          ? [
              {
                id: `msg_adm_${String(target.id || '0')}`,
                senderRole: 'admin',
                senderName: String(target.assignedToName || 'Support Team'),
                message: String(target.adminReply),
                createdAt: String(target.updatedAt || nowIso),
              },
            ]
          : []),
      ];

  const newReplyMsg = {
    id: msgId,
    senderRole: 'user',
    senderEmail: callerEmail,
    message: input.message.trim(),
    attachmentUrl: input.attachmentUrl || null,
    attachmentName: input.attachmentName || null,
    createdAt: nowIso,
  };

  const updatedTicket: Record<string, unknown> = {
    ...target,
    status: target.status === 'Closed' ? 'Open' : target.status === 'Resolved' ? 'Open' : target.status,
    unreadByAdmin: true,
    unreadByUser: false,
    messages: [...prevMessages, newReplyMsg],
    updatedAt: nowIso,
  };

  const next = existing.map((t) => (t?.id === target.id ? updatedTicket : t));
  const saveRes = await fetch(`${cfg.baseUrl}/rest/v1/admin_settings?on_conflict=key`, {
    method: 'POST',
    headers: { ...cfg.headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ key: 'support_tickets', value: next, updated_at: nowIso }]),
  });
  if (!saveRes.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to save reply' } };
  }

  void emitAdminNotification(env, {
    eventKey: `ticket_reply:${String(target.id)}:${msgId}`,
    type: 'ticket_reply',
    category: 'tickets',
    title: 'Customer Support Reply',
    message: `${callerEmail || 'Customer'} replied on "${String(target.subject || 'Ticket')}"`,
    targetRoute: `/admin/support?ticket=${encodeURIComponent(String(target.id))}`,
    entityId: String(target.id),
  });

  return { statusCode: 200, body: { status: 'success', data: updatedTicket } };
}

export async function markTicketReadByAdmin(
  env: AuthzEnv,
  isAdmin: boolean,
  ticketId: string
): Promise<AuthzResult> {
  if (!isAdmin) {
    return { statusCode: 403, body: { status: 'error', error: 'Administrative privilege required' } };
  }
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }
  const getRes = await fetch(
    `${cfg.baseUrl}/rest/v1/admin_settings?key=eq.support_tickets&select=value`,
    { headers: cfg.headers }
  );
  if (!getRes.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to load support tickets' } };
  }
  const rows = (await getRes.json()) as Array<{ value?: unknown }>;
  const rawVal = rows?.[0]?.value as
    | { items?: Array<Record<string, unknown>> }
    | Array<Record<string, unknown>>
    | undefined;
  const existing = Array.isArray(rawVal)
    ? rawVal
    : Array.isArray(rawVal?.items)
    ? rawVal.items
    : [];
  const next = existing.map((t) =>
    t?.id === ticketId || t?.ticketId === ticketId ? { ...t, unreadByAdmin: false } : t
  );
  await fetch(`${cfg.baseUrl}/rest/v1/admin_settings?on_conflict=key`, {
    method: 'POST',
    headers: { ...cfg.headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ key: 'support_tickets', value: next, updated_at: new Date().toISOString() }]),
  });
  return { statusCode: 200, body: { status: 'success' } };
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

  await recordActivityEvent(env, {
    id: `reg_${callerUid}`,
    type: 'user_registered',
    userId: callerUid,
    userEmail: cleanEmail,
    status: 'Success',
    description: `New user registered: ${cleanName} (${cleanEmail})`,
    createdAt: nowIso,
  });

  return { statusCode: 200, body: { status: 'success', registered: true, displayName: cleanName } };
}

export interface ActivityEventRecord {
  id: string;
  type:
    | 'user_registered'
    | 'user_login'
    | 'order_created'
    | 'order_status_changed'
    | 'deposit_success'
    | 'payment_failed'
    | 'wallet_adjustment'
    | 'payment_method_updated'
    | 'announcement_updated'
    | 'admin_action';
  userId?: string;
  userEmail?: string;
  status: 'Success' | 'Pending' | 'Failed' | 'Info';
  description: string;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

export async function recordActivityEvent(
  env: AuthzEnv,
  event: Omit<ActivityEventRecord, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
): Promise<void> {
  const cfg = getBaseAndHeaders(env);
  if (!cfg) return;
  try {
    const res = await fetch(
      `${cfg.baseUrl}/rest/v1/admin_settings?key=eq.activity_logs&select=value`,
      { headers: cfg.headers }
    );
    const rows = res.ok ? ((await res.json()) as Array<{ value?: unknown }>) : [];
    const existing = Array.isArray(rows?.[0]?.value)
      ? (rows[0].value as ActivityEventRecord[])
      : [];
    const entry: ActivityEventRecord = {
      id: event.id || `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: event.type,
      userId: event.userId,
      userEmail: event.userEmail,
      status: event.status,
      description: event.description,
      createdAt: event.createdAt || new Date().toISOString(),
      metadata: event.metadata,
    };
    const next = [entry, ...existing.filter((e) => e.id !== entry.id)].slice(0, 300);
    await fetch(`${cfg.baseUrl}/rest/v1/admin_settings?on_conflict=key`, {
      method: 'POST',
      headers: { ...cfg.headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([
        { key: 'activity_logs', value: next, updated_at: new Date().toISOString() },
      ]),
    });
  } catch {
    // Non-blocking audit log write
  }
}

export async function listAdminUsersServer(env: AuthzEnv, isAdmin: boolean): Promise<AuthzResult> {
  if (!isAdmin) {
    return { statusCode: 403, body: { status: 'error', error: 'Administrative privilege required' } };
  }
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }

  const [settingsRes, walletsRes] = await Promise.all([
    fetch(
      `${cfg.baseUrl}/rest/v1/admin_settings?key=in.(user_directory,payment_gateway_ledger)&select=key,value`,
      { headers: cfg.headers }
    ),
    fetch(`${cfg.baseUrl}/rest/v1/wallets?select=user_id,available_balance,total_deposits,total_spending,updated_at`, {
      headers: cfg.headers,
    }),
  ]);

  const settingsRows = settingsRes.ok
    ? ((await settingsRes.json()) as Array<{ key: string; value: unknown }>)
    : [];
  const dirMap = (settingsRows.find((r) => r.key === 'user_directory')?.value || {}) as Record<
    string,
    Record<string, unknown>
  >;
  const ledgerObj = (settingsRows.find((r) => r.key === 'payment_gateway_ledger')?.value || {}) as {
    payments?: Array<Record<string, unknown>>;
  };
  const walletRows = walletsRes.ok
    ? ((await walletsRes.json()) as Array<Record<string, unknown>>)
    : [];

  const userMap = new Map<string, Record<string, unknown>>();
  const walletByUid = new Map<string, Record<string, unknown>>();
  for (const w of walletRows) {
    if (w.user_id) walletByUid.set(String(w.user_id), w);
  }

  for (const [uid, entry] of Object.entries(dirMap)) {
    const key = String(entry?.uid || uid);
    if (!key) continue;
    const email = String(entry?.email || key);
    const w = walletByUid.get(key);
    userMap.set(key, {
      uid: key,
      email,
      displayName: String(entry?.displayName || (email.includes('@') ? email.split('@')[0] : 'Vault User')),
      photoURL: '',
      role: email.toLowerCase() === 'vinayaksharmaji43@gmail.com' ? 'super_admin' : 'user',
      status: entry?.status === 'suspended' ? 'suspended' : 'active',
      notificationsEnabled: true,
      emailAlerts: true,
      walletBalance: Number(w?.available_balance || 0),
      totalDeposits: Number(w?.total_deposits || 0),
      totalSpending: Number(w?.total_spending || 0),
      createdAt: (entry?.registeredAt as string) || (entry?.lastSeenAt as string) || (w?.updated_at as string) || null,
      updatedAt: (entry?.lastSeenAt as string) || (w?.updated_at as string) || null,
    });
  }

  for (const p of ledgerObj.payments || []) {
    const uid = String(p.userId || '');
    if (!uid || userMap.has(uid)) continue;
    const email = String(p.userEmail || uid);
    const w = walletByUid.get(uid);
    userMap.set(uid, {
      uid,
      email,
      displayName: email.includes('@') ? email.split('@')[0] : 'Vault User',
      photoURL: '',
      role: email.toLowerCase() === 'vinayaksharmaji43@gmail.com' ? 'super_admin' : 'user',
      status: 'active',
      notificationsEnabled: true,
      emailAlerts: true,
      walletBalance: Number(w?.available_balance || 0),
      totalDeposits: Number(w?.total_deposits || 0),
      totalSpending: Number(w?.total_spending || 0),
      createdAt: (p.createdAt as string) || null,
      updatedAt: (w?.updated_at as string) || null,
    });
  }

  for (const w of walletRows) {
    const uid = String(w.user_id || '');
    if (!uid || userMap.has(uid)) continue;
    userMap.set(uid, {
      uid,
      email: uid,
      displayName: 'Vault User',
      photoURL: '',
      role: 'user',
      status: 'active',
      notificationsEnabled: true,
      emailAlerts: true,
      walletBalance: Number(w.available_balance || 0),
      totalDeposits: Number(w.total_deposits || 0),
      totalSpending: Number(w.total_spending || 0),
      createdAt: (w.updated_at as string) || null,
      updatedAt: (w.updated_at as string) || null,
    });
  }

  const users = Array.from(userMap.values()).sort(
    (a, b) =>
      new Date(String(b.createdAt || 0)).getTime() - new Date(String(a.createdAt || 0)).getTime()
  );
  return { statusCode: 200, body: { status: 'success', data: users } };
}

export async function getAdminOverviewDataServer(env: AuthzEnv, isAdmin: boolean): Promise<AuthzResult> {
  if (!isAdmin) {
    return { statusCode: 403, body: { status: 'error', error: 'Administrative privilege required' } };
  }
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }

  const [usersRes, ordersRes, walletsRes, txRes, settingsRes, pendingSvcRes] = await Promise.all([
    listAdminUsersServer(env, true),
    fetch(`${cfg.baseUrl}/rest/v1/orders?order=created_at.desc&limit=500&select=*`, {
      headers: cfg.headers,
    }),
    fetch(`${cfg.baseUrl}/rest/v1/wallets?select=*`, { headers: cfg.headers }),
    fetch(
      `${cfg.baseUrl}/rest/v1/transactions?order=created_at.desc&limit=500&select=id,user_id,type,amount,status,description,order_id,created_at`,
      { headers: cfg.headers }
    ),
    fetch(
      `${cfg.baseUrl}/rest/v1/admin_settings?key=in.(user_directory,order_provider_meta,payment_gateway_ledger,support_tickets,activity_logs)&select=key,value`,
      { headers: cfg.headers }
    ),
    fetch(`${cfg.baseUrl}/rest/v1/services?approved=eq.false&select=id`, { headers: cfg.headers }),
  ]);

  const users = Array.isArray(usersRes.body.data)
    ? (usersRes.body.data as Array<Record<string, unknown>>)
    : [];
  const orders = ordersRes.ok ? ((await ordersRes.json()) as Array<Record<string, unknown>>) : [];
  const wallets = walletsRes.ok ? ((await walletsRes.json()) as Array<Record<string, unknown>>) : [];
  const transactions = txRes.ok ? ((await txRes.json()) as Array<Record<string, unknown>>) : [];
  const settingsRows = settingsRes.ok
    ? ((await settingsRes.json()) as Array<{ key: string; value: unknown }>)
    : [];
  const pendingServices = pendingSvcRes.ok ? ((await pendingSvcRes.json()) as Array<unknown>) : [];

  const dirMap = (settingsRows.find((r) => r.key === 'user_directory')?.value || {}) as Record<
    string,
    Record<string, unknown>
  >;
  const providerMetaMap = (settingsRows.find((r) => r.key === 'order_provider_meta')?.value ||
    {}) as Record<string, Record<string, unknown>>;
  const ledgerPayments = ((
    settingsRows.find((r) => r.key === 'payment_gateway_ledger')?.value as
      | { payments?: Array<Record<string, unknown>> }
      | undefined
  )?.payments || []) as Array<Record<string, unknown>>;
  const tickets = (settingsRows.find((r) => r.key === 'support_tickets')?.value || []) as Array<
    Record<string, unknown>
  >;
  const activityLogs = (settingsRows.find((r) => r.key === 'activity_logs')?.value || []) as Array<
    Record<string, unknown>
  >;

  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const activeUsers = users.filter((u) => u.status === 'active').length;
  const newUsers = users.filter((u) => {
    const ts = u.createdAt ? new Date(String(u.createdAt)).getTime() : 0;
    return Number.isFinite(ts) && ts >= sevenDaysAgoMs;
  }).length;

  let pendingOrders = 0;
  let processingOrders = 0;
  let completedOrders = 0;
  let cancelledOrders = 0;
  let failedOrders = 0;
  let totalSales = 0;

  const formattedOrders = orders.map((row) => {
    const statusStr = String(row.status || 'Pending');
    const amount = Number(row.total_amount || 0);
    if (statusStr === 'Pending') {
      pendingOrders++;
      totalSales += amount;
    } else if (statusStr === 'Processing' || statusStr === 'In Progress') {
      processingOrders++;
      totalSales += amount;
    } else if (statusStr === 'Completed') {
      completedOrders++;
      totalSales += amount;
    } else if (statusStr === 'Failed') {
      failedOrders++;
    } else {
      cancelledOrders++;
    }

    const userRec = dirMap[String(row.user_id || '')] || {};
    const pMeta = providerMetaMap[String(row.id || '')] || {};
    return {
      id: row.id,
      orderId: row.id,
      userId: row.user_id,
      userEmail: userRec.email,
      userName: userRec.displayName,
      serviceId: row.service_id,
      serviceName: row.service_name,
      category: row.category || 'General',
      target: row.target,
      quantity: Number(row.quantity || 0),
      totalAmount: amount,
      providerCost: typeof pMeta.providerCost === 'number' ? pMeta.providerCost : undefined,
      providerRateUSD: typeof pMeta.providerRateUSD === 'number' ? pMeta.providerRateUSD : undefined,
      exchangeRate: typeof pMeta.exchangeRate === 'number' ? pMeta.exchangeRate : undefined,
      expectedProfit: typeof pMeta.expectedProfit === 'number' ? pMeta.expectedProfit : undefined,
      markupPercent: typeof pMeta.markupPercent === 'number' ? pMeta.markupPercent : undefined,
      providerOrderId: pMeta.providerOrderId ? String(pMeta.providerOrderId) : row.provider_order_id,
      providerKey: pMeta.providerKey,
      providerName: pMeta.providerName,
      providerStatus: pMeta.providerStatus || row.provider_status,
      providerError: pMeta.providerError || undefined,
      status: statusStr,
      idempotencyKey: row.idempotency_key || undefined,
      createdAt: row.created_at || null,
      updatedAt: row.updated_at || null,
    };
  });

  let totalWalletBalance = 0;
  for (const w of wallets) {
    totalWalletBalance += Math.max(0, Number(w.available_balance || 0));
  }

  // Verified deposits deduplicated by transaction ID / gatewayOrderId
  const seenDepositIds = new Set<string>();
  let totalDeposits = 0;
  for (const tx of transactions) {
    if (tx.type === 'deposit' && tx.status === 'Completed') {
      const key = String(tx.order_id || tx.id || '');
      if (key && !seenDepositIds.has(key)) {
        seenDepositIds.add(key);
        totalDeposits += Math.max(0, Number(tx.amount || 0));
      }
    }
  }
  for (const p of ledgerPayments) {
    if (p.status === 'Success') {
      const key = String(p.gatewayOrderId || p.id || '');
      if (key && !seenDepositIds.has(key)) {
        seenDepositIds.add(key);
        totalDeposits += Math.max(0, Number(p.amount || 0));
      }
    }
  }

  const pendingTickets = tickets
    .filter((t) => t.status === 'Open' || t.status === 'In Progress')
    .sort(
      (a, b) =>
        new Date(String(b.createdAt || 0)).getTime() - new Date(String(a.createdAt || 0)).getTime()
    )
    .slice(0, 5);

  return {
    statusCode: 200,
    body: {
      status: 'success',
      stats: {
        totalUsers: users.length,
        activeUsers,
        newUsers,
        totalOrders: formattedOrders.length,
        pendingOrders,
        processingOrders,
        completedOrders,
        cancelledOrders,
        failedOrders,
        totalDeposits: Math.round(totalDeposits * 100) / 100,
        totalWalletBalance: Math.round(totalWalletBalance * 100) / 100,
        totalSales: Math.round(totalSales * 100) / 100,
      },
      recentOrders: formattedOrders.slice(0, 5),
      recentUsers: users.slice(0, 5),
      pendingApprovalsCount: pendingServices.length,
      pendingTickets,
      recentActivity: activityLogs.slice(0, 15),
    },
  };
}

export async function executeAdminWalletAdjustmentServer(
  env: AuthzEnv,
  isAdmin: boolean,
  adminEmail: string,
  input: { userId: string; adjustType: 'credit' | 'debit'; amount: number; reason?: string }
): Promise<AuthzResult> {
  if (!isAdmin) {
    return { statusCode: 403, body: { status: 'error', error: 'Administrative privilege required' } };
  }
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }

  let targetUid = input.userId.trim();
  if (targetUid.includes('@')) {
    const usersRes = await listAdminUsersServer(env, true);
    const list = (usersRes.body.data as Array<{ uid?: string; email?: string }>) || [];
    const match = list.find(
      (u) => String(u.email || '').toLowerCase() === targetUid.toLowerCase()
    );
    if (!match?.uid) {
      return { statusCode: 404, body: { status: 'error', error: 'User not found for email' } };
    }
    targetUid = match.uid;
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const nowIso = new Date().toISOString();

  for (let attempt = 0; attempt < 3; attempt++) {
    const wRes = await fetch(
      `${cfg.baseUrl}/rest/v1/wallets?user_id=eq.${encodeURIComponent(targetUid)}&select=*`,
      { headers: cfg.headers }
    );
    const rows = wRes.ok ? ((await wRes.json()) as Array<Record<string, unknown>>) : [];
    const existing = rows[0];
    const curBal = Number(existing?.available_balance || 0);
    const curDeposits = Number(existing?.total_deposits || 0);
    const curSpending = Number(existing?.total_spending || 0);

    if (input.adjustType === 'debit' && curBal < input.amount) {
      return {
        statusCode: 400,
        body: {
          status: 'error',
          error: `Insufficient wallet balance. Current balance is ₹${curBal.toFixed(2)}.`,
        },
      };
    }

    const newBal = round2(
      input.adjustType === 'credit' ? curBal + input.amount : curBal - input.amount
    );
    const newDeposits = round2(
      input.adjustType === 'credit' ? curDeposits + input.amount : curDeposits
    );

    let savedOk = false;
    if (!existing) {
      const createRes = await fetch(`${cfg.baseUrl}/rest/v1/wallets`, {
        method: 'POST',
        headers: { ...cfg.headers, Prefer: 'resolution=ignore-duplicates,return=representation' },
        body: JSON.stringify([
          {
            user_id: targetUid,
            available_balance: newBal,
            total_deposits: newDeposits,
            total_spending: curSpending,
            currency: 'INR',
            updated_at: nowIso,
          },
        ]),
      });
      if (createRes.ok) {
        const created = (await createRes.json()) as Array<unknown>;
        savedOk = created.length > 0;
      }
    } else {
      const patchRes = await fetch(
        `${cfg.baseUrl}/rest/v1/wallets?user_id=eq.${encodeURIComponent(targetUid)}&available_balance=eq.${curBal}`,
        {
          method: 'PATCH',
          headers: { ...cfg.headers, Prefer: 'return=representation' },
          body: JSON.stringify({
            available_balance: newBal,
            total_deposits: newDeposits,
            updated_at: nowIso,
          }),
        }
      );
      if (patchRes.ok) {
        const updated = (await patchRes.json()) as Array<unknown>;
        savedOk = updated.length > 0;
      }
    }

    if (savedOk) {
      const cleanReason =
        (input.reason || '').trim() ||
        (input.adjustType === 'credit' ? 'Manual Admin Funds Added' : 'Manual Admin Deduction');
      const txId = `TX-ADJ-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5)}`;
      await fetch(`${cfg.baseUrl}/rest/v1/transactions`, {
        method: 'POST',
        headers: { ...cfg.headers, Prefer: 'return=minimal' },
        body: JSON.stringify([
          {
            id: txId,
            user_id: targetUid,
            type: 'adjustment',
            amount: round2(input.amount),
            status: 'Completed',
            description: `Admin ${input.adjustType === 'credit' ? 'Manual Credit' : 'Manual Debit'} (${adminEmail}): ${cleanReason}`,
            order_id: txId,
            created_at: nowIso,
          },
        ]),
      });

      await recordActivityEvent(env, {
        type: 'wallet_adjustment',
        userId: targetUid,
        userEmail: adminEmail,
        status: 'Success',
        description: `Admin ${input.adjustType}ed ₹${round2(input.amount).toFixed(2)} (${cleanReason})`,
      });

      return {
        statusCode: 200,
        body: { status: 'success', newBalance: newBal, resolvedUserId: targetUid },
      };
    }
  }

  return { statusCode: 409, body: { status: 'error', error: 'Wallet update conflict' } };
}

export async function updateAdminOrderStatusServer(
  env: AuthzEnv,
  isAdmin: boolean,
  adminEmail: string,
  orderId: string,
  newStatus: string
): Promise<AuthzResult> {
  if (!isAdmin) {
    return { statusCode: 403, body: { status: 'error', error: 'Administrative privilege required' } };
  }
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }
  const dbStatus = newStatus === 'Refunded' ? 'Cancelled' : newStatus;
  const res = await fetch(
    `${cfg.baseUrl}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}`,
    {
      method: 'PATCH',
      headers: { ...cfg.headers, Prefer: 'return=representation' },
      body: JSON.stringify({ status: dbStatus, updated_at: new Date().toISOString() }),
    }
  );
  if (!res.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to update order status' } };
  }
  if (dbStatus === 'Cancelled' || dbStatus === 'Failed') {
    await refundApiOrderIfEligible(
      env,
      orderId,
      adminEmail,
      `Order marked ${newStatus} by ${adminEmail}`
    );
  }
  await recordActivityEvent(env, {
    type: 'order_status_changed',
    userEmail: adminEmail,
    status: dbStatus === 'Failed' || dbStatus === 'Cancelled' ? 'Failed' : 'Success',
    description: `Order ${orderId} status changed to ${newStatus}`,
  });

  if (dbStatus === 'Completed' || dbStatus === 'Cancelled' || dbStatus === 'Failed') {
    const eventType =
      dbStatus === 'Completed'
        ? 'order_completed'
        : dbStatus === 'Cancelled'
        ? 'order_cancelled'
        : 'order_failed';
    void emitAdminNotification(env, {
      eventKey: `order_status:${orderId}:${dbStatus}`,
      type: eventType,
      category: 'orders',
      title: `Order ${dbStatus}`,
      message: `Order ${orderId} was marked ${dbStatus} by ${adminEmail}`,
      targetRoute: `/admin/orders?order=${encodeURIComponent(orderId)}`,
      entityId: orderId,
    });
  }
  return { statusCode: 200, body: { status: 'success', orderId, updatedStatus: dbStatus } };
}

export interface PaymentMethodConfig {
  id: string;
  name: string;
  type: 'upi_qr' | 'upi_invoice' | 'bank_transfer' | 'manual_upi' | 'other';
  details?: string;
  minAmount: number;
  maxAmount: number;
  enabled: boolean;
}

const DEFAULT_PAYMENT_METHODS: PaymentMethodConfig[] = [
  {
    id: 'fampay_qr',
    name: 'FamPay Instant UPI QR',
    type: 'upi_qr',
    details: 'Instant automated UPI QR scan & UTR verification',
    minAmount: 10,
    maxAmount: 50000,
    enabled: true,
  },
  {
    id: 'fampay_invoice',
    name: 'UPI App / Payment Link',
    type: 'upi_invoice',
    details: 'Pay directly via any UPI app',
    minAmount: 10,
    maxAmount: 50000,
    enabled: true,
  },
];

export async function listPaymentMethodsServer(
  env: AuthzEnv,
  onlyEnabled: boolean
): Promise<AuthzResult> {
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    const list = onlyEnabled ? DEFAULT_PAYMENT_METHODS.filter((m) => m.enabled) : DEFAULT_PAYMENT_METHODS;
    return { statusCode: 200, body: { status: 'success', data: list } };
  }
  const res = await fetch(
    `${cfg.baseUrl}/rest/v1/admin_settings?key=eq.payment_methods&select=value`,
    { headers: cfg.headers }
  );
  const rows = res.ok ? ((await res.json()) as Array<{ value?: unknown }>) : [];
  const stored = Array.isArray(rows?.[0]?.value) && rows[0].value.length > 0
    ? (rows[0].value as PaymentMethodConfig[])
    : DEFAULT_PAYMENT_METHODS;
  const list = onlyEnabled ? stored.filter((m) => m.enabled) : stored;
  return { statusCode: 200, body: { status: 'success', data: list } };
}

export async function savePaymentMethodsServer(
  env: AuthzEnv,
  isAdmin: boolean,
  adminEmail: string,
  methods: PaymentMethodConfig[]
): Promise<AuthzResult> {
  if (!isAdmin) {
    return { statusCode: 403, body: { status: 'error', error: 'Administrative privilege required' } };
  }
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }
  const res = await fetch(`${cfg.baseUrl}/rest/v1/admin_settings?on_conflict=key`, {
    method: 'POST',
    headers: { ...cfg.headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([
      { key: 'payment_methods', value: methods, updated_at: new Date().toISOString() },
    ]),
  });
  if (!res.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to save payment methods' } };
  }
  await recordActivityEvent(env, {
    type: 'payment_method_updated',
    userEmail: adminEmail,
    status: 'Success',
    description: `Updated payment methods (${methods.filter((m) => m.enabled).length}/${methods.length} enabled)`,
  });
  return { statusCode: 200, body: { status: 'success', data: methods } };
}

export async function listAdminActivityServer(env: AuthzEnv, isAdmin: boolean): Promise<AuthzResult> {
  if (!isAdmin) {
    return { statusCode: 403, body: { status: 'error', error: 'Administrative privilege required' } };
  }
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }
  const [actRes, ordersRes, txRes, dirRes] = await Promise.all([
    fetch(`${cfg.baseUrl}/rest/v1/admin_settings?key=eq.activity_logs&select=value`, {
      headers: cfg.headers,
    }),
    fetch(`${cfg.baseUrl}/rest/v1/orders?order=created_at.desc&limit=50&select=id,user_id,service_name,total_amount,status,created_at`, {
      headers: cfg.headers,
    }),
    fetch(`${cfg.baseUrl}/rest/v1/transactions?order=created_at.desc&limit=50&select=id,user_id,type,amount,status,description,created_at`, {
      headers: cfg.headers,
    }),
    fetch(`${cfg.baseUrl}/rest/v1/admin_settings?key=eq.user_directory&select=value`, {
      headers: cfg.headers,
    }),
  ]);

  const actRows = actRes.ok ? ((await actRes.json()) as Array<{ value?: unknown }>) : [];
  const storedEvents = Array.isArray(actRows?.[0]?.value)
    ? (actRows[0].value as ActivityEventRecord[])
    : [];
  const dirRows = dirRes.ok ? ((await dirRes.json()) as Array<{ value?: Record<string, Record<string, unknown>> }>) : [];
  const dirMap = dirRows?.[0]?.value || {};
  const orders = ordersRes.ok ? ((await ordersRes.json()) as Array<Record<string, unknown>>) : [];
  const txs = txRes.ok ? ((await txRes.json()) as Array<Record<string, unknown>>) : [];

  const combined = new Map<string, ActivityEventRecord>();
  for (const e of storedEvents) {
    combined.set(e.id, e);
  }
  for (const [uid, u] of Object.entries(dirMap)) {
    const ts = String(u.registeredAt || u.lastSeenAt || '');
    if (!ts) continue;
    const id = `reg_${uid}`;
    if (!combined.has(id)) {
      combined.set(id, {
        id,
        type: 'user_registered',
        userId: uid,
        userEmail: String(u.email || uid),
        status: 'Success',
        description: `New user registered: ${String(u.displayName || u.email || uid)}`,
        createdAt: ts,
      });
    }
  }
  for (const o of orders) {
    const id = `ord_${String(o.id)}`;
    if (!combined.has(id)) {
      const uid = String(o.user_id || '');
      const uEmail = String(dirMap[uid]?.email || uid);
      combined.set(id, {
        id,
        type: 'order_created',
        userId: uid,
        userEmail: uEmail,
        status: o.status === 'Failed' || o.status === 'Cancelled' ? 'Failed' : 'Success',
        description: `Order ${String(o.id)} (${String(o.service_name || 'Service')}) • ₹${Number(o.total_amount || 0).toFixed(2)} • ${String(o.status || 'Pending')}`,
        createdAt: String(o.created_at || new Date().toISOString()),
      });
    }
  }
  for (const tx of txs) {
    const id = `tx_${String(tx.id)}`;
    if (!combined.has(id)) {
      const uid = String(tx.user_id || '');
      const uEmail = String(dirMap[uid]?.email || uid);
      combined.set(id, {
        id,
        type: tx.type === 'deposit' ? (tx.status === 'Failed' ? 'payment_failed' : 'deposit_success') : 'wallet_adjustment',
        userId: uid,
        userEmail: uEmail,
        status: tx.status === 'Failed' ? 'Failed' : tx.status === 'Pending' ? 'Pending' : 'Success',
        description: String(tx.description || `${String(tx.type)} • ₹${Number(tx.amount || 0).toFixed(2)}`),
        createdAt: String(tx.created_at || new Date().toISOString()),
      });
    }
  }

  const sorted = Array.from(combined.values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 150);

  return { statusCode: 200, body: { status: 'success', data: sorted } };
}
