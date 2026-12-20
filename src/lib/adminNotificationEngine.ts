/**
 * Server-Side Admin Notification Center & Web Push (VAPID) Engine
 *
 * Security & Reliability:
 * - Stores notifications, settings, VAPID keys, and push subscriptions in Supabase `admin_settings`.
 * - Never exposes VAPID private key to frontend code (only publicKey is returned to verified admins).
 * - Deduplicates notifications by `eventKey` so repeated retries/webhooks never spam admins.
 * - Automatically prunes expired (404 / 410) push subscriptions.
 */

import type {
  AdminNotificationCategory,
  AdminNotificationEventType,
  AdminNotificationItem,
  AdminNotificationSettings,
} from '../types/admin';

export interface AdminNotificationEnv {
  supabaseUrl?: string;
  supabaseKey?: string;
  vapidPublicKey?: string;
  vapidPrivateKey?: string;
  vapidSubject?: string;
}

export interface StoredPushSubscription {
  id: string;
  adminUid: string;
  adminEmail: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  deviceLabel?: string;
  createdAt: string;
  lastSuccessAt?: string;
}

interface StoredVapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
  createdAt: string;
}

const NOTIFICATIONS_KEY = 'admin_notifications';
const SETTINGS_KEY = 'admin_notification_settings';
const SUBSCRIPTIONS_KEY = 'admin_push_subscriptions';
const VAPID_KEYS_KEY = 'vapid_keys';
const MAX_NOTIFICATIONS = 250;

export const DEFAULT_ADMIN_NOTIFICATION_SETTINGS: AdminNotificationSettings = {
  newOrders: { inApp: true, push: true },
  newTickets: { inApp: true, push: true },
  ticketReplies: { inApp: true, push: true },
  newDeposits: { inApp: true, push: true },
  orderCompleted: { inApp: true, push: false },
  orderCancelled: { inApp: true, push: true },
  orderFailed: { inApp: true, push: true },
  systemAlerts: { inApp: true, push: true },
};

function getSupaHeaders(env: AdminNotificationEnv): { baseUrl: string; headers: Record<string, string> } | null {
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

async function readSetting<T>(env: AdminNotificationEnv, key: string): Promise<T | null> {
  const cfg = getSupaHeaders(env);
  if (!cfg) return null;
  const res = await fetch(
    `${cfg.baseUrl}/rest/v1/admin_settings?key=eq.${encodeURIComponent(key)}&select=value`,
    { headers: cfg.headers }
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as Array<{ value?: T }>;
  return rows?.[0]?.value ?? null;
}

async function writeSetting(env: AdminNotificationEnv, key: string, value: unknown): Promise<boolean> {
  const cfg = getSupaHeaders(env);
  if (!cfg) return false;
  const res = await fetch(`${cfg.baseUrl}/rest/v1/admin_settings?on_conflict=key`, {
    method: 'POST',
    headers: { ...cfg.headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ key, value, updated_at: new Date().toISOString() }]),
  });
  return res.ok;
}

export async function getAdminNotificationSettings(
  env: AdminNotificationEnv
): Promise<AdminNotificationSettings> {
  const saved = await readSetting<Partial<AdminNotificationSettings>>(env, SETTINGS_KEY).catch(() => null);
  if (!saved) return { ...DEFAULT_ADMIN_NOTIFICATION_SETTINGS };
  return {
    newOrders: saved.newOrders ?? DEFAULT_ADMIN_NOTIFICATION_SETTINGS.newOrders,
    newTickets: saved.newTickets ?? DEFAULT_ADMIN_NOTIFICATION_SETTINGS.newTickets,
    ticketReplies: saved.ticketReplies ?? DEFAULT_ADMIN_NOTIFICATION_SETTINGS.ticketReplies,
    newDeposits: saved.newDeposits ?? DEFAULT_ADMIN_NOTIFICATION_SETTINGS.newDeposits,
    orderCompleted: saved.orderCompleted ?? DEFAULT_ADMIN_NOTIFICATION_SETTINGS.orderCompleted,
    orderCancelled: saved.orderCancelled ?? DEFAULT_ADMIN_NOTIFICATION_SETTINGS.orderCancelled,
    orderFailed: saved.orderFailed ?? DEFAULT_ADMIN_NOTIFICATION_SETTINGS.orderFailed,
    systemAlerts: saved.systemAlerts ?? DEFAULT_ADMIN_NOTIFICATION_SETTINGS.systemAlerts,
    updatedAt: saved.updatedAt,
  };
}

export async function saveAdminNotificationSettings(
  env: AdminNotificationEnv,
  settings: AdminNotificationSettings
): Promise<AdminNotificationSettings> {
  const next: AdminNotificationSettings = {
    ...settings,
    updatedAt: new Date().toISOString(),
  };
  await writeSetting(env, SETTINGS_KEY, next);
  return next;
}

export async function listAdminNotifications(
  env: AdminNotificationEnv,
  limit = 100
): Promise<{ items: AdminNotificationItem[]; unreadCount: number }> {
  const raw = await readSetting<AdminNotificationItem[] | { items?: AdminNotificationItem[] }>(
    env,
    NOTIFICATIONS_KEY
  ).catch(() => null);
  const items = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.items)
    ? raw.items
    : [];
  const clean = items.filter((n) => n && typeof n.id === 'string');
  const unreadCount = clean.filter((n) => !n.read).length;
  return {
    items: clean.slice(0, limit),
    unreadCount,
  };
}

export async function markAdminNotificationsRead(
  env: AdminNotificationEnv,
  params: { id?: string; markAll?: boolean }
): Promise<{ items: AdminNotificationItem[]; unreadCount: number }> {
  const { items } = await listAdminNotifications(env, MAX_NOTIFICATIONS);
  const next = items.map((n) => {
    if (params.markAll || (params.id && n.id === params.id)) {
      return { ...n, read: true };
    }
    return n;
  });
  await writeSetting(env, NOTIFICATIONS_KEY, next);
  return {
    items: next.slice(0, 100),
    unreadCount: next.filter((n) => !n.read).length,
  };
}

async function getOrCreateVapidKeys(env: AdminNotificationEnv): Promise<StoredVapidKeys | null> {
  if (env.vapidPublicKey?.trim() && env.vapidPrivateKey?.trim()) {
    return {
      publicKey: env.vapidPublicKey.trim(),
      privateKey: env.vapidPrivateKey.trim(),
      subject: env.vapidSubject?.trim() || 'mailto:admin@smmzone.isroot.in',
      createdAt: new Date().toISOString(),
    };
  }

  const saved = await readSetting<StoredVapidKeys>(env, VAPID_KEYS_KEY).catch(() => null);
  if (saved?.publicKey && saved?.privateKey) {
    return saved;
  }

  // Generate VAPID keys in Node.js runtime using web-push
  const nodeProc = (globalThis as { process?: { versions?: { node?: string } } }).process;
  if (nodeProc?.versions?.node) {
    try {
      const wpPkg = 'web-push';
      const wpMod = (await import(/* @vite-ignore */ wpPkg)) as {
        default?: { generateVAPIDKeys: () => { publicKey: string; privateKey: string } };
        generateVAPIDKeys?: () => { publicKey: string; privateKey: string };
      };
      const webpush = wpMod.default || wpMod;
      if (!webpush.generateVAPIDKeys) return null;
      const keys = webpush.generateVAPIDKeys();
      const record: StoredVapidKeys = {
        publicKey: keys.publicKey,
        privateKey: keys.privateKey,
        subject: env.vapidSubject?.trim() || 'mailto:admin@smmzone.isroot.in',
        createdAt: new Date().toISOString(),
      };
      await writeSetting(env, VAPID_KEYS_KEY, record);
      return record;
    } catch {
      return null;
    }
  }
  return null;
}

export async function getAdminPushConfig(
  env: AdminNotificationEnv,
  adminUid: string
): Promise<{ supported: boolean; publicKey: string | null; subscribedCount: number; deviceEndpoints: string[] }> {
  const [keys, subsRaw] = await Promise.all([
    getOrCreateVapidKeys(env),
    readSetting<StoredPushSubscription[]>(env, SUBSCRIPTIONS_KEY).catch(() => []),
  ]);
  const subs = Array.isArray(subsRaw) ? subsRaw : [];
  const adminSubs = subs.filter((s) => s.adminUid === adminUid);
  return {
    supported: Boolean(keys?.publicKey),
    publicKey: keys?.publicKey || null,
    subscribedCount: subs.length,
    deviceEndpoints: adminSubs.map((s) => s.endpoint),
  };
}

export async function saveAdminPushSubscription(
  env: AdminNotificationEnv,
  adminUid: string,
  adminEmail: string,
  input: { endpoint: string; keys: { p256dh: string; auth: string }; deviceLabel?: string }
): Promise<{ subscribedCount: number }> {
  const raw = await readSetting<StoredPushSubscription[]>(env, SUBSCRIPTIONS_KEY).catch(() => []);
  const existing = Array.isArray(raw) ? raw : [];
  const nowIso = new Date().toISOString();
  const id = `sub_${Math.abs(hashString(input.endpoint))}`;

  const record: StoredPushSubscription = {
    id,
    adminUid,
    adminEmail,
    endpoint: input.endpoint,
    keys: {
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
    },
    deviceLabel: input.deviceLabel || 'Admin Browser',
    createdAt: nowIso,
  };

  const next = [record, ...existing.filter((s) => s.endpoint !== input.endpoint)].slice(0, 50);
  await writeSetting(env, SUBSCRIPTIONS_KEY, next);
  return { subscribedCount: next.length };
}

export async function removeAdminPushSubscription(
  env: AdminNotificationEnv,
  adminUid: string,
  endpoint: string
): Promise<{ subscribedCount: number }> {
  const raw = await readSetting<StoredPushSubscription[]>(env, SUBSCRIPTIONS_KEY).catch(() => []);
  const existing = Array.isArray(raw) ? raw : [];
  const next = existing.filter((s) => !(s.endpoint === endpoint && s.adminUid === adminUid));
  await writeSetting(env, SUBSCRIPTIONS_KEY, next);
  return { subscribedCount: next.length };
}

function hashString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return h;
}

function getPrefForEvent(
  settings: AdminNotificationSettings,
  type: AdminNotificationEventType
): { inApp: boolean; push: boolean } {
  switch (type) {
    case 'new_order':
      return settings.newOrders;
    case 'new_ticket':
      return settings.newTickets;
    case 'ticket_reply':
      return settings.ticketReplies;
    case 'new_deposit':
      return settings.newDeposits;
    case 'order_completed':
      return settings.orderCompleted;
    case 'order_cancelled':
      return settings.orderCancelled;
    case 'order_failed':
      return settings.orderFailed;
    case 'system_alert':
    default:
      return settings.systemAlerts;
  }
}

async function dispatchWebPushToAdmins(
  env: AdminNotificationEnv,
  payload: {
    id: string;
    title: string;
    body: string;
    url: string;
    tag: string;
    category: AdminNotificationCategory;
  },
  onlyAdminUid?: string
): Promise<{ sent: number; failed: number; removed: number }> {
  const nodeProc = (globalThis as { process?: { versions?: { node?: string } } }).process;
  if (!nodeProc?.versions?.node) {
    return { sent: 0, failed: 0, removed: 0 };
  }

  const [keys, rawSubs] = await Promise.all([
    getOrCreateVapidKeys(env),
    readSetting<StoredPushSubscription[]>(env, SUBSCRIPTIONS_KEY).catch(() => []),
  ]);
  const subs = Array.isArray(rawSubs) ? rawSubs : [];
  const targets = onlyAdminUid ? subs.filter((s) => s.adminUid === onlyAdminUid) : subs;
  if (!keys || targets.length === 0) {
    return { sent: 0, failed: 0, removed: 0 };
  }

  try {
    const wpPkg = 'web-push';
    const wpMod = (await import(/* @vite-ignore */ wpPkg)) as {
      default?: {
        setVapidDetails: (subject: string, pub: string, priv: string) => void;
        sendNotification: (
          sub: { endpoint: string; keys: { p256dh: string; auth: string } },
          data: string
        ) => Promise<unknown>;
      };
      setVapidDetails?: (subject: string, pub: string, priv: string) => void;
      sendNotification?: (
        sub: { endpoint: string; keys: { p256dh: string; auth: string } },
        data: string
      ) => Promise<unknown>;
    };
    const webpush = wpMod.default || wpMod;
    const setVapid = webpush.setVapidDetails;
    const sendFn = webpush.sendNotification;
    if (!setVapid || !sendFn) {
      return { sent: 0, failed: targets.length, removed: 0 };
    }
    setVapid(keys.subject, keys.publicKey, keys.privateKey);

    const expiredEndpoints = new Set<string>();
    let sent = 0;
    let failed = 0;

    await Promise.all(
      targets.map(async (sub) => {
        try {
          await sendFn(
            { endpoint: sub.endpoint, keys: sub.keys },
            JSON.stringify(payload)
          );
          sent++;
        } catch (err: any) {
          const statusCode = Number(err?.statusCode || 0);
          if (statusCode === 404 || statusCode === 410) {
            expiredEndpoints.add(sub.endpoint);
          } else {
            failed++;
          }
        }
      })
    );

    if (expiredEndpoints.size > 0) {
      const cleaned = subs.filter((s) => !expiredEndpoints.has(s.endpoint));
      await writeSetting(env, SUBSCRIPTIONS_KEY, cleaned);
    }

    return { sent, failed, removed: expiredEndpoints.size };
  } catch {
    return { sent: 0, failed: targets.length, removed: 0 };
  }
}

export async function emitAdminNotification(
  env: AdminNotificationEnv,
  event: {
    eventKey: string;
    type: AdminNotificationEventType;
    category: AdminNotificationCategory;
    title: string;
    message: string;
    targetRoute: string;
    entityId?: string;
  }
): Promise<void> {
  try {
    const settings = await getAdminNotificationSettings(env);
    const pref = getPrefForEvent(settings, event.type);
    if (!pref.inApp && !pref.push) return;

    const { items } = await listAdminNotifications(env, MAX_NOTIFICATIONS);
    // Deduplicate by eventKey so duplicate retries/webhooks never repeat notifications
    if (items.some((n) => n.eventKey === event.eventKey)) {
      return;
    }

    const nowIso = new Date().toISOString();
    const id = `an_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const record: AdminNotificationItem = {
      id,
      eventKey: event.eventKey,
      type: event.type,
      category: event.category,
      title: event.title,
      message: event.message,
      targetRoute: event.targetRoute,
      entityId: event.entityId,
      read: false,
      createdAt: nowIso,
    };

    if (pref.inApp) {
      const next = [record, ...items].slice(0, MAX_NOTIFICATIONS);
      await writeSetting(env, NOTIFICATIONS_KEY, next);
    }

    if (pref.push) {
      await dispatchWebPushToAdmins(env, {
        id,
        title: event.title,
        body: event.message,
        url: event.targetRoute,
        tag: event.eventKey,
        category: event.category,
      });
    }
  } catch {
    // Non-blocking notification emission
  }
}

export async function sendTestAdminPush(
  env: AdminNotificationEnv,
  adminUid: string
): Promise<{ sent: number; failed: number; removed: number }> {
  return dispatchWebPushToAdmins(
    env,
    {
      id: `test_${Date.now()}`,
      title: 'Vault Panel Admin Push Active',
      body: 'Browser and mobile push notifications are working on this device.',
      url: '/admin/notifications',
      tag: `test_push_${Date.now()}`,
      category: 'system',
    },
    adminUid
  );
}
