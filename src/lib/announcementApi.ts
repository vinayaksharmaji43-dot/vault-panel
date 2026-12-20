/**
 * Frontend Client Helpers for Announcement Management System
 *
 * - Fetches active announcements dynamically with short TTL caching (avoids redundant DB hits).
 * - Admin CRUD calls authenticated server-side endpoints (`/api/admin/announcements`) with Firebase ID token.
 * - Never embeds or exposes Supabase service-role keys.
 */

import { auth } from './firebase';
import { supabase } from './supabase';
import { getApiBase } from './walletApi';
import {
  ANNOUNCEMENTS_SETTING_KEY,
  isAnnouncementVisibleToVisitor,
  sortAnnouncements,
  type AnnouncementAnalyticsSummary,
  type PerAnnouncementStat,
  type SaveAnnouncementInput,
  type SiteAnnouncement,
} from './announcementEngine';

const CACHE_TTL_MS = 60_000;

interface ActiveAnnouncementsPayload {
  announcements: SiteAnnouncement[];
  dismissedMap: Record<string, string>;
  fetchedAtMs: number;
  userKey: string;
}

let memoryCache: ActiveAnnouncementsPayload | null = null;
let inflightPromise: Promise<{
  announcements: SiteAnnouncement[];
  dismissedMap: Record<string, string>;
}> | null = null;

export function invalidateAnnouncementsCache(): void {
  memoryCache = null;
  inflightPromise = null;
}

export function getLocalDismissedStorageKey(userId?: string | null): string {
  return `vp_ann_dismissed_${userId || 'guest'}`;
}

export function getLocalDismissedMap(userId?: string | null): Record<string, string> {
  try {
    const raw = localStorage.getItem(getLocalDismissedStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalDismissed(announcementId: string, userId?: string | null): string {
  const nowIso = new Date().toISOString();
  try {
    const key = getLocalDismissedStorageKey(userId);
    const current = getLocalDismissedMap(userId);
    const next = { ...current, [announcementId]: nowIso };
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return nowIso;
}

export function getSessionDismissedSet(userId?: string | null): Set<string> {
  try {
    const raw = sessionStorage.getItem(`vp_ann_session_${userId || 'guest'}`);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function addSessionDismissed(announcementId: string, userId?: string | null): void {
  try {
    const set = getSessionDismissedSet(userId);
    set.add(announcementId);
    sessionStorage.setItem(
      `vp_ann_session_${userId || 'guest'}`,
      JSON.stringify(Array.from(set))
    );
  } catch {
    // ignore storage errors
  }
}

function getLoginAnnouncementSessionKey(userId?: string | null): string {
  return `vp_login_ann_seen_${userId || 'guest'}`;
}

export function hasSeenLoginAnnouncementThisSession(userId?: string | null): boolean {
  try {
    return sessionStorage.getItem(getLoginAnnouncementSessionKey(userId)) === '1';
  } catch {
    return false;
  }
}

export function markLoginAnnouncementSeenThisSession(userId?: string | null): void {
  try {
    sessionStorage.setItem(getLoginAnnouncementSessionKey(userId), '1');
  } catch {
    // ignore storage errors
  }
}

export function clearLoginAnnouncementSession(userId?: string | null): void {
  try {
    sessionStorage.removeItem(getLoginAnnouncementSessionKey(userId));
    sessionStorage.removeItem(`vp_ann_session_${userId || 'guest'}`);
    if (userId) {
      sessionStorage.removeItem(getLoginAnnouncementSessionKey(null));
      sessionStorage.removeItem('vp_ann_session_guest');
    }
  } catch {
    // ignore storage errors
  }
}

async function getOptionalAuthToken(): Promise<string | null> {
  try {
    if (!auth.currentUser) return null;
    return await auth.currentUser.getIdToken();
  } catch {
    return null;
  }
}

async function getRequiredAuthToken(): Promise<string> {
  if (!auth.currentUser) {
    throw new Error('Authentication required. Please sign in again.');
  }
  return auth.currentUser.getIdToken();
}

export async function fetchActiveAnnouncements(options?: {
  force?: boolean;
  userId?: string | null;
}): Promise<{
  announcements: SiteAnnouncement[];
  dismissedMap: Record<string, string>;
}> {
  const userKey = options?.userId || auth.currentUser?.uid || 'guest';
  const nowMs = Date.now();

  if (
    !options?.force &&
    memoryCache &&
    memoryCache.userKey === userKey &&
    nowMs - memoryCache.fetchedAtMs < CACHE_TTL_MS
  ) {
    return {
      announcements: memoryCache.announcements,
      dismissedMap: {
        ...getLocalDismissedMap(userKey === 'guest' ? null : userKey),
        ...memoryCache.dismissedMap,
      },
    };
  }

  if (!options?.force && inflightPromise) {
    return inflightPromise;
  }

  const promise = (async () => {
    const token = await getOptionalAuthToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    try {
      const res = await fetch(`${getApiBase()}/api/announcements/active`, {
        method: 'GET',
        headers,
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = (await res.json()) as {
          announcements?: SiteAnnouncement[];
          dismissedMap?: Record<string, string>;
        };
        const announcements = Array.isArray(data.announcements) ? data.announcements : [];
        const serverDismissed =
          data.dismissedMap && typeof data.dismissedMap === 'object' ? data.dismissedMap : {};
        memoryCache = {
          announcements,
          dismissedMap: serverDismissed,
          fetchedAtMs: Date.now(),
          userKey,
        };
        return {
          announcements,
          dismissedMap: {
            ...getLocalDismissedMap(userKey === 'guest' ? null : userKey),
            ...serverDismissed,
          },
        };
      }
    } catch {
      // Fallback below
    }

    // Safe read-only fallback via Supabase anon key (public active announcements only)
    try {
      const { data } = await supabase
        .from('admin_settings')
        .select('value')
        .eq('key', ANNOUNCEMENTS_SETTING_KEY)
        .maybeSingle();

      const rawVal = data?.value as { items?: SiteAnnouncement[] } | SiteAnnouncement[] | undefined;
      const allItems = Array.isArray(rawVal)
        ? rawVal
        : Array.isArray(rawVal?.items)
        ? rawVal.items
        : [];
      const uid = userKey === 'guest' ? null : userKey;
      const visible = sortAnnouncements(
        allItems.filter((a) => isAnnouncementVisibleToVisitor(a, uid))
      );
      memoryCache = {
        announcements: visible,
        dismissedMap: {},
        fetchedAtMs: Date.now(),
        userKey,
      };
      return {
        announcements: visible,
        dismissedMap: getLocalDismissedMap(uid),
      };
    } catch {
      return {
        announcements: [],
        dismissedMap: getLocalDismissedMap(userKey === 'guest' ? null : userKey),
      };
    }
  })();

  inflightPromise = promise;
  try {
    return await promise;
  } finally {
    if (inflightPromise === promise) {
      inflightPromise = null;
    }
  }
}

export async function dismissAnnouncement(
  announcementId: string,
  userId?: string | null
): Promise<void> {
  const uid = userId || auth.currentUser?.uid || null;
  const nowIso = saveLocalDismissed(announcementId, uid);
  addSessionDismissed(announcementId, uid);

  if (memoryCache) {
    memoryCache = {
      ...memoryCache,
      dismissedMap: {
        ...memoryCache.dismissedMap,
        [announcementId]: nowIso,
      },
    };
  }

  const token = await getOptionalAuthToken();
  if (!token) return;

  try {
    await fetch(`${getApiBase()}/api/announcements/dismiss`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ announcementId }),
    });
  } catch {
    // Local dismissal already recorded
  }
}

export async function recordAnnouncementView(
  announcementId: string,
  userId?: string | null
): Promise<void> {
  const uid = userId || auth.currentUser?.uid || null;
  if (!uid || !announcementId) return;

  try {
    const viewKey = `vp_ann_viewed_${uid}_${announcementId}`;
    if (sessionStorage.getItem(viewKey) === '1') return;
    sessionStorage.setItem(viewKey, '1');
  } catch {
    // ignore storage errors
  }

  const token = await getOptionalAuthToken();
  if (!token) return;

  try {
    await fetch(`${getApiBase()}/api/announcements/view`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ announcementId }),
    });
  } catch {
    // Non-blocking view telemetry
  }
}

export async function adminFetchAllAnnouncements(): Promise<{
  announcements: SiteAnnouncement[];
  counts: { total: number; active: number; scheduled: number; expired: number; disabled: number };
  analytics: AnnouncementAnalyticsSummary;
  perAnnouncementStats: Record<string, PerAnnouncementStat>;
}> {
  const token = await getRequiredAuthToken();
  const res = await fetch(`${getApiBase()}/api/admin/announcements`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to load announcements.');
  }
  return {
    announcements: data.announcements || [],
    counts: data.counts || { total: 0, active: 0, scheduled: 0, expired: 0, disabled: 0 },
    analytics: data.analytics || {
      totalAnnouncements: (data.announcements || []).length,
      totalEligibleUsers: 0,
      totalViews: 0,
      totalDismissed: 0,
      unseenUsers: 0,
    },
    perAnnouncementStats: data.perAnnouncementStats || {},
  };
}

export async function adminSaveAnnouncement(
  input: SaveAnnouncementInput
): Promise<{ announcement: SiteAnnouncement; announcements: SiteAnnouncement[] }> {
  const token = await getRequiredAuthToken();
  const res = await fetch(`${getApiBase()}/api/admin/announcements`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to save announcement.');
  }
  invalidateAnnouncementsCache();
  window.dispatchEvent(new CustomEvent('vault:announcements-updated'));
  return {
    announcement: data.announcement,
    announcements: data.announcements || [],
  };
}

export async function adminDeleteAnnouncement(id: string): Promise<SiteAnnouncement[]> {
  const token = await getRequiredAuthToken();
  const res = await fetch(
    `${getApiBase()}/api/admin/announcements?id=${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to delete announcement.');
  }
  invalidateAnnouncementsCache();
  window.dispatchEvent(new CustomEvent('vault:announcements-updated'));
  return data.announcements || [];
}
