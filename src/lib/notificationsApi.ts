/**
 * Platform Notifications API (Supabase Primary + Best-Effort Firestore Sync)
 *
 * Stores dispatched broadcast and targeted notifications in Supabase `admin_settings`
 * (`key = 'platform_notifications'`) so dispatch, history, and user inbox loading
 * work reliably even when Firestore client connections are blocked or slow.
 */

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { supabase } from './supabase';
import type { NotificationDoc } from '../types/dashboard';

export const NOTIFICATIONS_SETTING_KEY = 'platform_notifications';
const MAX_STORED_NOTIFICATIONS = 200;
const FIRESTORE_TIMEOUT_MS = 2500;

export interface ExtendedNotificationDoc extends NotificationDoc {
  sentBy?: string;
  recipientEmail?: string;
  recipientName?: string;
}

export interface DispatchNotificationInput {
  targetType: 'all' | 'selected';
  userId?: string | null;
  recipientEmail?: string;
  recipientName?: string;
  type: NotificationDoc['type'];
  title: string;
  message: string;
  sentBy?: string;
}

function toTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof (val as { toDate?: () => Date })?.toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().getTime();
  }
  if (typeof (val as { seconds?: number })?.seconds === 'number') {
    return (val as { seconds: number }).seconds * 1000;
  }
  return 0;
}

function withTimeout<T>(promise: Promise<T>, fallback: T, ms = FIRESTORE_TIMEOUT_MS): Promise<T> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

async function readSupabaseNotifications(): Promise<ExtendedNotificationDoc[]> {
  const { data, error } = await supabase
    .from('admin_settings')
    .select('value')
    .eq('key', NOTIFICATIONS_SETTING_KEY)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  const raw = data?.value as
    | { items?: ExtendedNotificationDoc[] }
    | ExtendedNotificationDoc[]
    | undefined;
  const items = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
  return items.filter((item) => item && typeof item.id === 'string');
}

async function writeSupabaseNotifications(items: ExtendedNotificationDoc[]): Promise<void> {
  const trimmed = items.slice(0, MAX_STORED_NOTIFICATIONS);
  const { error } = await supabase.from('admin_settings').upsert(
    {
      key: NOTIFICATIONS_SETTING_KEY,
      value: { items: trimmed },
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  );

  if (error) {
    throw new Error(error.message);
  }
}

function mergeNotifications(
  primary: ExtendedNotificationDoc[],
  secondary: ExtendedNotificationDoc[]
): ExtendedNotificationDoc[] {
  const map = new Map<string, ExtendedNotificationDoc>();
  for (const item of secondary) {
    if (item?.id) map.set(item.id, item);
  }
  for (const item of primary) {
    if (item?.id) map.set(item.id, item);
  }
  return Array.from(map.values()).sort(
    (a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)
  );
}

/**
 * Fetch recent notifications for the Admin history table (Supabase + bounded Firestore fallback).
 */
export async function fetchAdminNotificationsHistory(
  maxItems = 50
): Promise<ExtendedNotificationDoc[]> {
  const [sbItems, fsItems] = await Promise.all([
    readSupabaseNotifications().catch(() => [] as ExtendedNotificationDoc[]),
    withTimeout(
      (async () => {
        const q = query(
          collection(db, 'notifications'),
          orderBy('createdAt', 'desc'),
          limit(maxItems)
        );
        const snap = await getDocs(q);
        return snap.docs.map(
          (d) => ({ id: d.id, ...(d.data() as Omit<ExtendedNotificationDoc, 'id'>) })
        );
      })(),
      [] as ExtendedNotificationDoc[]
    ),
  ]);

  return mergeNotifications(sbItems, fsItems).slice(0, maxItems);
}

/**
 * Dispatch a broadcast or targeted notification.
 * Persists to Supabase immediately so UI never hangs, and best-effort mirrors to Firestore.
 */
export async function dispatchNotification(
  input: DispatchNotificationInput
): Promise<ExtendedNotificationDoc> {
  const cleanTitle = input.title.trim();
  const cleanMessage = input.message.trim();
  if (!cleanTitle || !cleanMessage) {
    throw new Error('Please provide both title and message.');
  }

  const isBroadcast = input.targetType === 'all';
  const targetUid = isBroadcast ? null : (input.userId || '').trim();
  if (!isBroadcast && !targetUid) {
    throw new Error('Please select a target customer.');
  }

  const nowIso = new Date().toISOString();
  const id = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const record: ExtendedNotificationDoc = {
    id,
    userId: targetUid,
    broadcast: isBroadcast,
    type: input.type,
    title: cleanTitle,
    message: cleanMessage,
    read: false,
    sentBy: input.sentBy || 'admin',
    ...(input.recipientEmail ? { recipientEmail: input.recipientEmail } : {}),
    ...(input.recipientName ? { recipientName: input.recipientName } : {}),
    createdAt: nowIso,
  };

  let existing: ExtendedNotificationDoc[] = [];
  try {
    existing = await readSupabaseNotifications();
  } catch {
    existing = [];
  }

  const nextItems = [record, ...existing.filter((item) => item.id !== id)];
  await writeSupabaseNotifications(nextItems);

  // Best-effort Firestore mirror (uses exact schema fields allowed by firestore.rules)
  void withTimeout(
    setDoc(doc(db, 'notifications', id), {
      userId: targetUid,
      broadcast: isBroadcast,
      type: input.type,
      title: cleanTitle,
      message: cleanMessage,
      read: false,
      createdAt: serverTimestamp(),
    }).then(() => true),
    false
  );

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('vault:notifications-updated'));
  }

  return record;
}

/**
 * Delete a notification from Admin history (Supabase + best-effort Firestore).
 */
export async function deleteAdminNotification(notificationId: string): Promise<void> {
  const existing = await readSupabaseNotifications().catch(() => [] as ExtendedNotificationDoc[]);
  const nextItems = existing.filter((item) => item.id !== notificationId);
  await writeSupabaseNotifications(nextItems);

  void withTimeout(
    deleteDoc(doc(db, 'notifications', notificationId)).then(() => true),
    false
  );

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('vault:notifications-updated'));
  }
}

/**
 * Fetch broadcast announcement notifications from Supabase for top-bar display.
 */
export async function fetchBroadcastTopAnnouncements(): Promise<ExtendedNotificationDoc[]> {
  try {
    const items = await readSupabaseNotifications();
    return items.filter(
      (item) => item.broadcast === true && item.type === 'announcement'
    );
  } catch {
    return [];
  }
}

/**
 * Fetch user-targeted + broadcast notifications for a logged-in user.
 */
export async function fetchUserNotifications(
  userId: string
): Promise<ExtendedNotificationDoc[]> {
  if (!userId) return [];

  const [sbItems, fsItems] = await Promise.all([
    readSupabaseNotifications()
      .then((items) =>
        items.filter((item) => item.broadcast === true || item.userId === userId)
      )
      .catch(() => [] as ExtendedNotificationDoc[]),
    withTimeout(
      (async () => {
        const [userSnap, broadcastSnap] = await Promise.all([
          getDocs(query(collection(db, 'notifications'), where('userId', '==', userId))),
          getDocs(query(collection(db, 'notifications'), where('broadcast', '==', true))),
        ]);
        const list: ExtendedNotificationDoc[] = [];
        [...userSnap.docs, ...broadcastSnap.docs].forEach((d) => {
          list.push({ id: d.id, ...(d.data() as Omit<ExtendedNotificationDoc, 'id'>) });
        });
        return list;
      })(),
      [] as ExtendedNotificationDoc[]
    ),
  ]);

  return mergeNotifications(sbItems, fsItems);
}

/**
 * Mark a user-owned notification as read in Supabase and best-effort Firestore.
 */
export async function markUserOwnedNotificationRead(
  notificationId: string,
  userId: string
): Promise<void> {
  try {
    const existing = await readSupabaseNotifications();
    let changed = false;
    const next = existing.map((item) => {
      if (item.id === notificationId && item.userId === userId && !item.read) {
        changed = true;
        return { ...item, read: true };
      }
      return item;
    });
    if (changed) {
      await writeSupabaseNotifications(next);
    }
  } catch {
    // Non-fatal
  }

  void withTimeout(
    updateDoc(doc(db, 'notifications', notificationId), { read: true }).then(() => true),
    false
  );
}

function getLocalReadStorageKey(uid?: string): string {
  return `vp_notif_read_${uid || 'guest'}`;
}

export function readLocalNotificationReadSet(uid?: string): Set<string> {
  try {
    const raw = localStorage.getItem(getLocalReadStorageKey(uid));
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function saveLocalNotificationReadSet(set: Set<string>, uid?: string): void {
  try {
    const recent = Array.from(set).slice(-150);
    localStorage.setItem(getLocalReadStorageKey(uid), JSON.stringify(recent));
  } catch {
    // ignore storage errors
  }
}

