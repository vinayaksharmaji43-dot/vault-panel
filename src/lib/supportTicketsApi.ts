/**
 * Support Tickets API (Supabase Primary + Best-Effort Firestore Sync)
 *
 * Stores customer support tickets in Supabase `admin_settings`
 * (`key = 'platform_support_tickets'`) so ticket creation, attachments,
 * and admin replies work instantaneously without hanging on Firestore.
 */

import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { supabase } from './supabase';
import type { AdminSupportTicket, TicketStatus } from '../types/admin';
import type { SupportTicketDoc } from '../types/dashboard';

export const SUPPORT_TICKETS_SETTING_KEY = 'platform_support_tickets';
const MAX_STORED_TICKETS = 500;
const FIRESTORE_TIMEOUT_MS = 2500;

export interface StoredSupportTicket extends AdminSupportTicket {
  attachmentUrl?: string | null;
  attachmentName?: string | null;
}

export interface CreateSupportTicketInput {
  userId: string;
  userEmail: string;
  subject: string;
  message: string;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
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

async function readSupabaseTickets(): Promise<StoredSupportTicket[]> {
  const { data, error } = await supabase
    .from('admin_settings')
    .select('value')
    .eq('key', SUPPORT_TICKETS_SETTING_KEY)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  const raw = data?.value as
    | { items?: StoredSupportTicket[] }
    | StoredSupportTicket[]
    | undefined;
  const items = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
  return items.filter((item) => item && typeof item.id === 'string');
}

async function writeSupabaseTickets(items: StoredSupportTicket[]): Promise<void> {
  const trimmed = items.slice(0, MAX_STORED_TICKETS);
  const { error } = await supabase.from('admin_settings').upsert(
    {
      key: SUPPORT_TICKETS_SETTING_KEY,
      value: { items: trimmed },
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  );

  if (error) {
    throw new Error(error.message);
  }
}

function mergeTickets(
  primary: StoredSupportTicket[],
  secondary: StoredSupportTicket[]
): StoredSupportTicket[] {
  const map = new Map<string, StoredSupportTicket>();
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
 * Create a new support ticket for a user (Supabase primary + best-effort Firestore sync).
 */
export async function createSupportTicket(
  input: CreateSupportTicketInput
): Promise<StoredSupportTicket> {
  const nowIso = new Date().toISOString();
  const shortSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const id = `tkt_${Date.now()}_${shortSuffix.toLowerCase()}`;
  const ticketId = `TKT-${Date.now().toString().slice(-6)}-${shortSuffix}`;

  const record: StoredSupportTicket = {
    id,
    ticketId,
    userId: input.userId,
    userEmail: input.userEmail,
    subject: input.subject.trim(),
    message: input.message.trim(),
    attachmentUrl: input.attachmentUrl || null,
    attachmentName: input.attachmentName || null,
    status: 'Open',
    adminReply: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  let existing: StoredSupportTicket[] = [];
  try {
    existing = await readSupabaseTickets();
  } catch {
    existing = [];
  }

  await writeSupabaseTickets([record, ...existing.filter((t) => t.id !== id)]);

  // Best-effort Firestore mirror (uses exact schema fields allowed by firestore.rules)
  void withTimeout(
    setDoc(doc(db, 'supportTickets', id), {
      userId: input.userId,
      userEmail: input.userEmail,
      subject: input.subject.trim(),
      message: input.message.trim(),
      status: 'Open',
      adminReply: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).then(() => true),
    false
  );

  return record;
}

/**
 * Fetch all support tickets belonging to a specific user.
 */
export async function fetchUserSupportTickets(userId: string): Promise<SupportTicketDoc[]> {
  if (!userId) return [];

  const [sbTickets, fsTickets] = await Promise.all([
    readSupabaseTickets()
      .then((items) => items.filter((t) => t.userId === userId))
      .catch(() => [] as StoredSupportTicket[]),
    withTimeout(
      (async () => {
        const q = query(collection(db, 'supportTickets'), where('userId', '==', userId));
        const snap = await getDocs(q);
        return snap.docs.map(
          (d) => ({ id: d.id, ...(d.data() as Omit<StoredSupportTicket, 'id'>) })
        );
      })(),
      [] as StoredSupportTicket[]
    ),
  ]);

  return mergeTickets(sbTickets, fsTickets);
}

/**
 * Fetch all support tickets for Admin Ticket Management.
 */
export async function fetchAllSupportTicketsForAdmin(): Promise<AdminSupportTicket[]> {
  const [sbTickets, fsTickets] = await Promise.all([
    readSupabaseTickets().catch(() => [] as StoredSupportTicket[]),
    withTimeout(
      (async () => {
        const snap = await getDocs(collection(db, 'supportTickets'));
        return snap.docs.map(
          (d) => ({ id: d.id, ...(d.data() as Omit<StoredSupportTicket, 'id'>) })
        );
      })(),
      [] as StoredSupportTicket[]
    ),
  ]);

  return mergeTickets(sbTickets, fsTickets);
}

/**
 * Reply to a support ticket as Admin (updates Supabase + best-effort Firestore).
 */
export async function replyToSupportTicket(params: {
  ticket: AdminSupportTicket;
  adminReply: string;
  assignedToName: string;
  internalNotes: string;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  const existing = await readSupabaseTickets().catch(() => [] as StoredSupportTicket[]);
  const found = existing.some((t) => t.id === params.ticket.id);

  const updatedEntry: StoredSupportTicket = {
    ...params.ticket,
    adminReply: params.adminReply.trim(),
    status: 'In Progress',
    assignedToName: params.assignedToName,
    internalNotes: params.internalNotes,
    updatedAt: nowIso,
  };

  const next = found
    ? existing.map((t) => (t.id === params.ticket.id ? updatedEntry : t))
    : [updatedEntry, ...existing];

  await writeSupabaseTickets(next);

  void withTimeout(
    updateDoc(doc(db, 'supportTickets', params.ticket.id), {
      adminReply: params.adminReply.trim(),
      status: 'In Progress',
      assignedToName: params.assignedToName,
      internalNotes: params.internalNotes,
      updatedAt: serverTimestamp(),
    }).then(() => true),
    false
  );
}

/**
 * Update ticket status as Admin (updates Supabase + best-effort Firestore).
 */
export async function updateSupportTicketStatus(
  ticket: AdminSupportTicket,
  newStatus: TicketStatus
): Promise<void> {
  const nowIso = new Date().toISOString();
  const existing = await readSupabaseTickets().catch(() => [] as StoredSupportTicket[]);
  const found = existing.some((t) => t.id === ticket.id);

  const updatedEntry: StoredSupportTicket = {
    ...ticket,
    status: newStatus,
    updatedAt: nowIso,
  };

  const next = found
    ? existing.map((t) => (t.id === ticket.id ? updatedEntry : t))
    : [updatedEntry, ...existing];

  await writeSupabaseTickets(next);

  void withTimeout(
    updateDoc(doc(db, 'supportTickets', ticket.id), {
      status: newStatus,
      updatedAt: serverTimestamp(),
    }).then(() => true),
    false
  );
}
