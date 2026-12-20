/**
 * Announcement Management Engine
 * Pure TypeScript (safe for Cloudflare Workers, Node.js server.mjs, and browser helpers).
 *
 * Stores structured announcements and per-user popup dismissal state in Supabase `admin_settings`
 * without altering existing database tables or exposing service-role credentials.
 */

export type AnnouncementLabel = 'NONE' | 'NEW' | 'IMPORTANT' | 'URGENT';
export type AnnouncementPriority = 'low' | 'normal' | 'high' | 'urgent';
export type PopupFrequency = 'once' | 'daily' | 'every_session' | 'always';
export type AnnouncementLifecycleStatus = 'active' | 'scheduled' | 'expired' | 'disabled';

export interface SiteAnnouncement {
  id: string;
  title: string;
  message: string;
  imageUrl?: string;
  badge: AnnouncementLabel;
  ctaText?: string;
  ctaUrl?: string;
  showInSlider: boolean;
  showInPopup: boolean;
  popupFrequency: PopupFrequency;
  priority: AnnouncementPriority;
  displayOrder: number;
  targetType: 'all' | 'selected';
  targetUserIds: string[];
  startsAt: string | null;
  expiresAt: string | null;
  enabled: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AnnouncementEngineEnv {
  supabaseUrl?: string;
  supabaseKey?: string;
}

export const ANNOUNCEMENTS_SETTING_KEY = 'site_announcements';
export const DISMISSALS_SETTING_KEY = 'announcement_user_dismissals';
export const VIEWS_SETTING_KEY = 'announcement_user_views';

export interface AnnouncementViewEntry {
  count: number;
  lastViewedAt: string;
}

export interface AnnouncementAnalyticsSummary {
  totalAnnouncements: number;
  totalEligibleUsers: number;
  totalViews: number;
  totalDismissed: number;
  unseenUsers: number;
}

export interface PerAnnouncementStat {
  views: number;
  uniqueViewers: number;
  dismissals: number;
  eligibleCount: number;
  unseenCount: number;
}

const PRIORITY_WEIGHT: Record<AnnouncementPriority, number> = {
  urgent: 4,
  high: 3,
  normal: 2,
  low: 1,
};

function sanitizeCtaUrl(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return url.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function normalizeIsoOrNull(raw?: string | null): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function getAnnouncementLifecycleStatus(
  announcement: Pick<SiteAnnouncement, 'enabled' | 'startsAt' | 'expiresAt'>,
  nowMs: number = Date.now()
): AnnouncementLifecycleStatus {
  if (!announcement.enabled) return 'disabled';
  if (announcement.startsAt) {
    const startMs = Date.parse(announcement.startsAt);
    if (Number.isFinite(startMs) && startMs > nowMs) return 'scheduled';
  }
  if (announcement.expiresAt) {
    const expMs = Date.parse(announcement.expiresAt);
    if (Number.isFinite(expMs) && expMs <= nowMs) return 'expired';
  }
  return 'active';
}

export function isAnnouncementVisibleToVisitor(
  announcement: SiteAnnouncement,
  userId?: string | null,
  nowMs: number = Date.now()
): boolean {
  if (getAnnouncementLifecycleStatus(announcement, nowMs) !== 'active') {
    return false;
  }
  if (announcement.targetType === 'all') {
    return true;
  }
  if (!userId) {
    return false;
  }
  return Array.isArray(announcement.targetUserIds) && announcement.targetUserIds.includes(userId);
}

export function sortAnnouncements(list: SiteAnnouncement[]): SiteAnnouncement[] {
  return [...list].sort((a, b) => {
    const orderDiff = Number(a.displayOrder ?? 100) - Number(b.displayOrder ?? 100);
    if (orderDiff !== 0) return orderDiff;
    const prioDiff =
      (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0);
    if (prioDiff !== 0) return prioDiff;
    return Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
  });
}

export function shouldShowPopupAnnouncement(
  announcement: SiteAnnouncement,
  dismissedAtIso?: string | null,
  sessionDismissedIds?: Set<string>,
  nowMs: number = Date.now()
): boolean {
  if (!announcement.showInPopup) return false;
  if (sessionDismissedIds && sessionDismissedIds.has(announcement.id)) {
    return false;
  }
  if (announcement.popupFrequency === 'always') {
    return true;
  }
  if (announcement.popupFrequency === 'every_session') {
    return !(sessionDismissedIds && sessionDismissedIds.has(announcement.id));
  }
  if (!dismissedAtIso) return true;
  const dismissedMs = Date.parse(dismissedAtIso);
  if (!Number.isFinite(dismissedMs)) return true;

  if (announcement.popupFrequency === 'once') {
    return false;
  }
  if (announcement.popupFrequency === 'daily') {
    return nowMs - dismissedMs >= 24 * 60 * 60 * 1000;
  }
  return false;
}

async function supabaseRest(
  env: AnnouncementEngineEnv,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  if (!env.supabaseUrl || !env.supabaseKey) {
    throw new Error('Supabase database is not configured on the server.');
  }
  const baseUrl = env.supabaseUrl.replace(/\/+$/, '');
  const headers = new Headers(init.headers || {});
  headers.set('apikey', env.supabaseKey);
  if (!env.supabaseKey.startsWith('sb_')) {
    headers.set('Authorization', `Bearer ${env.supabaseKey}`);
  }
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(`${baseUrl}/rest/v1/${path}`, { ...init, headers });
}

async function readSettingValue<T>(
  env: AnnouncementEngineEnv,
  key: string,
  fallback: T
): Promise<T> {
  try {
    const res = await supabaseRest(
      env,
      `admin_settings?key=eq.${encodeURIComponent(key)}&select=value`
    );
    if (!res.ok) return fallback;
    const rows = (await res.json()) as Array<{ value?: T }>;
    return rows?.[0]?.value ?? fallback;
  } catch {
    return fallback;
  }
}

async function writeSettingValue(
  env: AnnouncementEngineEnv,
  key: string,
  value: unknown
): Promise<void> {
  const res = await supabaseRest(env, 'admin_settings?on_conflict=key', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      key,
      value,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(txt || `Failed persisting ${key} in Supabase`);
  }
}

export async function readAllAnnouncementsFromDb(
  env: AnnouncementEngineEnv
): Promise<SiteAnnouncement[]> {
  const raw = await readSettingValue<{ items?: SiteAnnouncement[] } | SiteAnnouncement[]>(
    env,
    ANNOUNCEMENTS_SETTING_KEY,
    { items: [] }
  );
  const items = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
  return sortAnnouncements(items);
}

export async function listAnnouncementsForAdmin(
  env: AnnouncementEngineEnv
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const [items, viewsRoot, dismissalsRoot, userDirectory] = await Promise.all([
    readAllAnnouncementsFromDb(env),
    readSettingValue<Record<string, Record<string, AnnouncementViewEntry>>>(
      env,
      VIEWS_SETTING_KEY,
      {}
    ),
    readSettingValue<Record<string, Record<string, string>>>(env, DISMISSALS_SETTING_KEY, {}),
    readSettingValue<Record<string, { uid?: string }>>(env, 'user_directory', {}),
  ]);

  const nowMs = Date.now();
  const counts = {
    total: items.length,
    active: 0,
    scheduled: 0,
    expired: 0,
    disabled: 0,
  };
  for (const item of items) {
    const st = getAnnouncementLifecycleStatus(item, nowMs);
    counts[st]++;
  }

  const allUserIds = Object.keys(userDirectory || {}).filter(Boolean);
  const perAnnouncementStats: Record<string, PerAnnouncementStat> = {};
  let totalViews = 0;
  let totalDismissed = 0;
  const usersWhoSawAny = new Set<string>();
  const eligibleUserUnion = new Set<string>();

  for (const item of items) {
    let views = 0;
    let uniqueViewers = 0;
    let dismissals = 0;

    for (const [uid, uViews] of Object.entries(viewsRoot || {})) {
      const entry = uViews?.[item.id];
      if (entry && Number(entry.count || 0) > 0) {
        views += Number(entry.count || 0);
        uniqueViewers++;
        usersWhoSawAny.add(uid);
      }
    }
    for (const uDis of Object.values(dismissalsRoot || {})) {
      if (uDis && uDis[item.id]) {
        dismissals++;
      }
    }

    const eligibleList =
      item.targetType === 'selected'
        ? (item.targetUserIds || []).filter(Boolean)
        : allUserIds;
    for (const uid of eligibleList) {
      eligibleUserUnion.add(uid);
    }

    const eligibleCount = eligibleList.length;
    const unseenCount = Math.max(0, eligibleCount - uniqueViewers);

    totalViews += views;
    totalDismissed += dismissals;
    perAnnouncementStats[item.id] = {
      views,
      uniqueViewers,
      dismissals,
      eligibleCount,
      unseenCount,
    };
  }

  const totalEligibleUsers = eligibleUserUnion.size || allUserIds.length;
  const unseenUsers = Math.max(0, totalEligibleUsers - usersWhoSawAny.size);

  const analytics: AnnouncementAnalyticsSummary = {
    totalAnnouncements: items.length,
    totalEligibleUsers,
    totalViews,
    totalDismissed,
    unseenUsers,
  };

  return {
    statusCode: 200,
    body: {
      success: true,
      announcements: items,
      counts,
      analytics,
      perAnnouncementStats,
    },
  };
}

export interface SaveAnnouncementInput {
  id?: string;
  title: string;
  message: string;
  imageUrl?: string;
  badge?: AnnouncementLabel;
  ctaText?: string;
  ctaUrl?: string;
  showInSlider?: boolean;
  showInPopup?: boolean;
  popupFrequency?: PopupFrequency;
  priority?: AnnouncementPriority;
  displayOrder?: number;
  targetType?: 'all' | 'selected';
  targetUserIds?: string[];
  startsAt?: string | null;
  expiresAt?: string | null;
  enabled?: boolean;
}

export async function saveAnnouncementForAdmin(
  env: AnnouncementEngineEnv,
  input: SaveAnnouncementInput,
  adminIdentifier?: string
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const title = String(input.title || '').trim();
  const message = String(input.message || '').trim();
  if (!title || title.length < 2) {
    return { statusCode: 400, body: { error: 'Announcement title is required.' } };
  }
  if (!message || message.length < 2) {
    return { statusCode: 400, body: { error: 'Announcement message is required.' } };
  }

  const startsAt = normalizeIsoOrNull(input.startsAt);
  const expiresAt = normalizeIsoOrNull(input.expiresAt);
  if (startsAt && expiresAt && Date.parse(expiresAt) <= Date.parse(startsAt)) {
    return {
      statusCode: 400,
      body: { error: 'Expiry date/time must be after start date/time.' },
    };
  }

  const allowedBadges: AnnouncementLabel[] = ['NONE', 'NEW', 'IMPORTANT', 'URGENT'];
  const badge: AnnouncementLabel = allowedBadges.includes(input.badge as AnnouncementLabel)
    ? (input.badge as AnnouncementLabel)
    : 'NONE';

  const allowedPrio: AnnouncementPriority[] = ['low', 'normal', 'high', 'urgent'];
  const priority: AnnouncementPriority = allowedPrio.includes(
    input.priority as AnnouncementPriority
  )
    ? (input.priority as AnnouncementPriority)
    : 'normal';

  const allowedFreq: PopupFrequency[] = ['once', 'daily', 'every_session', 'always'];
  const popupFrequency: PopupFrequency = allowedFreq.includes(
    input.popupFrequency as PopupFrequency
  )
    ? (input.popupFrequency as PopupFrequency)
    : 'once';

  const targetType: 'all' | 'selected' =
    input.targetType === 'selected' ? 'selected' : 'all';
  const targetUserIds =
    targetType === 'selected' && Array.isArray(input.targetUserIds)
      ? Array.from(new Set(input.targetUserIds.map((u) => String(u).trim()).filter(Boolean)))
      : [];

  if (targetType === 'selected' && targetUserIds.length === 0) {
    return {
      statusCode: 400,
      body: { error: 'Please select at least one target user or choose All Users.' },
    };
  }

  const ctaUrl = sanitizeCtaUrl(input.ctaUrl);
  const ctaText = ctaUrl ? String(input.ctaText || '').trim().slice(0, 60) : '';
  const imageUrl = sanitizeCtaUrl(input.imageUrl);

  const list = await readAllAnnouncementsFromDb(env);
  const nowIso = new Date().toISOString();
  const cleanId = String(input.id || '').trim();
  const existing = cleanId ? list.find((a) => a.id === cleanId) : undefined;

  const record: SiteAnnouncement = {
    id: existing?.id || `ANN-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`,
    title: title.slice(0, 140),
    message: message.slice(0, 1200),
    imageUrl: imageUrl || undefined,
    badge,
    ctaText: ctaText || undefined,
    ctaUrl: ctaUrl || undefined,
    showInSlider: input.showInSlider !== undefined ? Boolean(input.showInSlider) : true,
    showInPopup: input.showInPopup !== undefined ? Boolean(input.showInPopup) : false,
    popupFrequency,
    priority,
    displayOrder: Number.isFinite(Number(input.displayOrder))
      ? Math.max(0, Math.min(9999, Math.round(Number(input.displayOrder))))
      : 10,
    targetType,
    targetUserIds,
    startsAt,
    expiresAt,
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : true,
    createdBy: existing?.createdBy || adminIdentifier || 'admin',
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  const nextList = existing
    ? list.map((a) => (a.id === existing.id ? record : a))
    : [record, ...list];

  await writeSettingValue(env, ANNOUNCEMENTS_SETTING_KEY, {
    items: sortAnnouncements(nextList),
    updatedAt: nowIso,
  });

  return {
    statusCode: existing ? 200 : 201,
    body: {
      success: true,
      announcement: record,
      announcements: sortAnnouncements(nextList),
    },
  };
}

export async function deleteAnnouncementForAdmin(
  env: AnnouncementEngineEnv,
  id: string
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const cleanId = String(id || '').trim();
  if (!cleanId) {
    return { statusCode: 400, body: { error: 'Announcement ID is required.' } };
  }
  const list = await readAllAnnouncementsFromDb(env);
  const nextList = list.filter((a) => a.id !== cleanId);
  if (nextList.length === list.length) {
    return { statusCode: 404, body: { error: 'Announcement not found.' } };
  }
  await writeSettingValue(env, ANNOUNCEMENTS_SETTING_KEY, {
    items: nextList,
    updatedAt: new Date().toISOString(),
  });
  return {
    statusCode: 200,
    body: {
      success: true,
      deletedId: cleanId,
      announcements: nextList,
    },
  };
}

export async function getActiveAnnouncementsForVisitor(
  env: AnnouncementEngineEnv,
  userId?: string | null
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const [all, dismissalsRoot] = await Promise.all([
    readAllAnnouncementsFromDb(env),
    userId
      ? readSettingValue<Record<string, Record<string, string>>>(
          env,
          DISMISSALS_SETTING_KEY,
          {}
        )
      : Promise.resolve({} as Record<string, Record<string, string>>),
  ]);

  const nowMs = Date.now();
  const visible = sortAnnouncements(
    all.filter((a) => isAnnouncementVisibleToVisitor(a, userId, nowMs))
  );
  const dismissedMap = userId && dismissalsRoot[userId] ? dismissalsRoot[userId] : {};

  return {
    statusCode: 200,
    body: {
      success: true,
      announcements: visible,
      dismissedMap,
      fetchedAt: new Date(nowMs).toISOString(),
    },
  };
}

export async function dismissAnnouncementForUser(
  env: AnnouncementEngineEnv,
  userId: string,
  announcementId: string
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const cleanUid = String(userId || '').trim();
  const cleanAnnId = String(announcementId || '').trim();
  if (!cleanUid || !cleanAnnId) {
    return { statusCode: 400, body: { error: 'Missing userId or announcementId.' } };
  }

  const root = await readSettingValue<Record<string, Record<string, string>>>(
    env,
    DISMISSALS_SETTING_KEY,
    {}
  );
  const nowIso = new Date().toISOString();
  const userMap = { ...(root[cleanUid] || {}), [cleanAnnId]: nowIso };

  // Keep per-user map compact (latest 80 entries)
  const entries = Object.entries(userMap)
    .sort((a, b) => Date.parse(b[1]) - Date.parse(a[1]))
    .slice(0, 80);

  root[cleanUid] = Object.fromEntries(entries);
  await writeSettingValue(env, DISMISSALS_SETTING_KEY, root);

  return {
    statusCode: 200,
    body: {
      success: true,
      announcementId: cleanAnnId,
      dismissedAt: nowIso,
    },
  };
}

export async function recordAnnouncementViewForUser(
  env: AnnouncementEngineEnv,
  userId: string,
  announcementId: string
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const cleanUid = String(userId || '').trim();
  const cleanAnnId = String(announcementId || '').trim();
  if (!cleanUid || !cleanAnnId) {
    return { statusCode: 400, body: { error: 'Missing userId or announcementId.' } };
  }

  const root = await readSettingValue<Record<string, Record<string, AnnouncementViewEntry>>>(
    env,
    VIEWS_SETTING_KEY,
    {}
  );
  const nowIso = new Date().toISOString();
  const prev = root[cleanUid]?.[cleanAnnId];
  const nextEntry: AnnouncementViewEntry = {
    count: Number(prev?.count || 0) + 1,
    lastViewedAt: nowIso,
  };
  const userMap = { ...(root[cleanUid] || {}), [cleanAnnId]: nextEntry };
  const entries = Object.entries(userMap)
    .sort((a, b) => Date.parse(b[1].lastViewedAt) - Date.parse(a[1].lastViewedAt))
    .slice(0, 80);

  root[cleanUid] = Object.fromEntries(entries);
  await writeSettingValue(env, VIEWS_SETTING_KEY, root);

  return {
    statusCode: 200,
    body: {
      success: true,
      announcementId: cleanAnnId,
      viewCount: nextEntry.count,
      lastViewedAt: nowIso,
    },
  };
}
