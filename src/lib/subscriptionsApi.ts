/**
 * Frontend API & Supabase Realtime Client for Digital Subscriptions Marketplace
 *
 * SECURITY:
 * - Never embeds service-role keys.
 * - Attaches Firebase ID Token (`Authorization: Bearer <token>`) to all protected requests.
 * - Private orders, chats, notes, and private attachments are never queried via anon client.
 */

import { auth } from './firebase';
import { supabase } from './supabase';
import { getApiBase } from './walletApi';
import { calculateDiscountPercent } from './subscriptionPricing';
import type {
  CreateSubscriptionOrderPayload,
  SubscriptionAvailability,
  SubscriptionCategory,
  SubscriptionContactSettings,
  SubscriptionOrder,
  SubscriptionOrderMessage,
  SubscriptionOrderNote,
  SubscriptionOrderStatus,
  SubscriptionPlan,
  SubscriptionService,
} from '../types/subscriptions';

async function getFirebaseTokenOrThrow(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to continue.');
  }
  return user.getIdToken();
}

async function apiRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown; requireAuth?: boolean } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.requireAuth !== false) {
    const token = await getFirebaseTokenOrThrow();
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${getApiBase()}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      'Subscriptions API (/api/subscriptions/*) requires the Node.js server or Cloudflare Worker backend.'
    );
  }

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || data?.message || `Request failed (HTTP ${res.status})`);
  }
  return data as T;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

function normalizePlansList(plans: SubscriptionPlan[]): SubscriptionPlan[] {
  return plans.map((p) => ({
    ...p,
    reference_price: Number(p.reference_price || 0),
    other_platform_price:
      p.other_platform_price !== null && p.other_platform_price !== undefined
        ? Number(p.other_platform_price)
        : null,
    selling_price: Number(p.selling_price || 0),
    discount_percent: calculateDiscountPercent(p.reference_price, p.selling_price),
    features: Array.isArray(p.features) ? p.features : [],
  }));
}

/* ============================================================================
 * PUBLIC MARKETPLACE QUERIES (Zero hardcoded prices — fetched from Supabase)
 * ============================================================================ */

export async function fetchPublicSubscriptionCatalog(options: { featuredOnly?: boolean } = {}): Promise<{
  categories: SubscriptionCategory[];
  services: SubscriptionService[];
  contactSettings: SubscriptionContactSettings;
}> {
  // Primary: Backend API
  try {
    const qs = options.featuredOnly ? '?featured=true' : '';
    return await apiRequest<{
      categories: SubscriptionCategory[];
      services: SubscriptionService[];
      contactSettings: SubscriptionContactSettings;
    }>(`/api/subscriptions/catalog${qs}`, { requireAuth: false });
  } catch {
    // Public catalog fallback via public Supabase RLS SELECT policies (read-only)
    const [catRes, svcRes, planRes, settingsRes] = await Promise.all([
      supabase
        .from('subscription_categories')
        .select('*')
        .eq('is_active', true)
        .order('display_order', { ascending: true }),
      options.featuredOnly
        ? supabase
            .from('subscription_services')
            .select('*')
            .eq('is_active', true)
            .eq('is_featured', true)
            .order('display_order', { ascending: true })
        : supabase
            .from('subscription_services')
            .select('*')
            .eq('is_active', true)
            .order('is_featured', { ascending: false })
            .order('display_order', { ascending: true }),
      supabase
        .from('subscription_plans')
        .select('*')
        .eq('is_active', true)
        .order('display_order', { ascending: true })
        .order('selling_price', { ascending: true }),
      supabase
        .from('admin_settings')
        .select('value')
        .eq('key', 'subscription_contact_settings')
        .maybeSingle(),
    ]);

    if (svcRes.error) {
      throw new Error(svcRes.error.message || 'Unable to load digital subscriptions catalog.');
    }

    const categories = (catRes.data || []) as SubscriptionCategory[];
    const services = (svcRes.data || []) as SubscriptionService[];
    const plans = normalizePlansList((planRes.data || []) as SubscriptionPlan[]);
    const catMap = new Map(categories.map((c) => [c.id, c]));
    const planMap = new Map<string, SubscriptionPlan[]>();

    for (const p of plans) {
      const arr = planMap.get(p.service_id) || [];
      arr.push(p);
      planMap.set(p.service_id, arr);
    }

    const contactVal = (settingsRes.data?.value || {}) as Partial<SubscriptionContactSettings>;
    const contactSettings: SubscriptionContactSettings = {
      whatsapp_enabled: Boolean(contactVal.whatsapp_enabled),
      whatsapp_url: contactVal.whatsapp_url || '',
      whatsapp_label: contactVal.whatsapp_label || 'Official WhatsApp',
      telegram_enabled: Boolean(contactVal.telegram_enabled),
      telegram_url: contactVal.telegram_url || '',
      telegram_label: contactVal.telegram_label || 'Official Telegram',
      instagram_enabled: Boolean(contactVal.instagram_enabled),
      instagram_url: contactVal.instagram_url || '',
      instagram_label: contactVal.instagram_label || 'Official Instagram',
      chat_retention_days: contactVal.chat_retention_days ?? null,
      primary_channel_notice:
        contactVal.primary_channel_notice ||
        'Vault Panel Private Order Chat is our primary, secure communication channel for all subscription orders.',
    };

    return {
      categories,
      services: services.map((s) => ({
        ...s,
        category: catMap.get(s.category_id) || null,
        plans: planMap.get(s.id) || [],
      })),
      contactSettings,
    };
  }
}

export async function fetchSubscriptionServiceDetail(slugOrId: string): Promise<{
  service: SubscriptionService;
  contactSettings: SubscriptionContactSettings;
}> {
  try {
    return await apiRequest<{
      service: SubscriptionService;
      contactSettings: SubscriptionContactSettings;
    }>(`/api/subscriptions/services/${encodeURIComponent(slugOrId)}`, { requireAuth: false });
  } catch {
    const { data: svcData, error } = await supabase
      .from('subscription_services')
      .select('*')
      .or(`id.eq.${slugOrId},slug.eq.${slugOrId}`)
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();

    if (error || !svcData) {
      throw new Error('Subscription service not found.');
    }

    const [catRes, planRes, settingsRes] = await Promise.all([
      supabase
        .from('subscription_categories')
        .select('*')
        .eq('id', svcData.category_id)
        .maybeSingle(),
      supabase
        .from('subscription_plans')
        .select('*')
        .eq('service_id', svcData.id)
        .eq('is_active', true)
        .order('display_order', { ascending: true })
        .order('selling_price', { ascending: true }),
      supabase
        .from('admin_settings')
        .select('value')
        .eq('key', 'subscription_contact_settings')
        .maybeSingle(),
    ]);

    const contactVal = (settingsRes.data?.value || {}) as Partial<SubscriptionContactSettings>;
    return {
      service: {
        ...(svcData as SubscriptionService),
        category: (catRes.data as SubscriptionCategory) || null,
        plans: normalizePlansList((planRes.data || []) as SubscriptionPlan[]),
      },
      contactSettings: {
        whatsapp_enabled: Boolean(contactVal.whatsapp_enabled),
        whatsapp_url: contactVal.whatsapp_url || '',
        whatsapp_label: contactVal.whatsapp_label || 'Official WhatsApp',
        telegram_enabled: Boolean(contactVal.telegram_enabled),
        telegram_url: contactVal.telegram_url || '',
        telegram_label: contactVal.telegram_label || 'Official Telegram',
        instagram_enabled: Boolean(contactVal.instagram_enabled),
        instagram_url: contactVal.instagram_url || '',
        instagram_label: contactVal.instagram_label || 'Official Instagram',
        chat_retention_days: contactVal.chat_retention_days ?? null,
        primary_channel_notice:
          contactVal.primary_channel_notice ||
          'Vault Panel Private Order Chat is our primary, secure communication channel for all subscription orders.',
      },
    };
  }
}

/* ============================================================================
 * CUSTOMER ORDERS & PRIVATE CHAT
 * ============================================================================ */

export async function placeSubscriptionOrder(
  payload: CreateSubscriptionOrderPayload
): Promise<{ order: SubscriptionOrder; duplicate?: boolean }> {
  return apiRequest<{ order: SubscriptionOrder; duplicate?: boolean }>(
    '/api/subscriptions/orders',
    { method: 'POST', body: payload }
  );
}

export async function fetchMySubscriptionOrders(): Promise<SubscriptionOrder[]> {
  const res = await apiRequest<{ orders: SubscriptionOrder[] }>('/api/subscriptions/orders');
  return res.orders || [];
}

export async function fetchSubscriptionOrderDetail(orderId: string): Promise<SubscriptionOrder> {
  const res = await apiRequest<{ order: SubscriptionOrder }>(
    `/api/subscriptions/orders/${encodeURIComponent(orderId)}`
  );
  return res.order;
}

export async function fetchOrderChatMessages(orderId: string): Promise<{
  order: SubscriptionOrder;
  messages: SubscriptionOrderMessage[];
}> {
  return apiRequest<{ order: SubscriptionOrder; messages: SubscriptionOrderMessage[] }>(
    `/api/subscriptions/orders/${encodeURIComponent(orderId)}/messages`
  );
}

export async function sendOrderChatMessage(
  orderId: string,
  payload: {
    messageText?: string;
    senderRolePreference?: 'customer' | 'admin';
    attachment?: {
      storagePath: string;
      fileName: string;
      mimeType: string;
      fileSize: number;
    } | null;
  }
): Promise<SubscriptionOrderMessage> {
  const res = await apiRequest<{ message: SubscriptionOrderMessage }>(
    `/api/subscriptions/orders/${encodeURIComponent(orderId)}/messages`,
    { method: 'POST', body: payload }
  );
  return res.message;
}

export async function markOrderChatRead(
  orderId: string,
  readerRole?: 'customer' | 'admin'
): Promise<void> {
  await apiRequest(`/api/subscriptions/orders/${encodeURIComponent(orderId)}/read`, {
    method: 'POST',
    body: { readerRole },
  });
}

export async function uploadOrderAttachmentFile(
  orderId: string,
  file: File
): Promise<{
  storageBucket: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
}> {
  const base64 = await fileToBase64(file);
  return apiRequest(
    `/api/subscriptions/orders/${encodeURIComponent(orderId)}/attachments`,
    {
      method: 'POST',
      body: {
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64,
      },
    }
  );
}

export async function fetchOrderAttachmentSignedUrl(
  orderId: string,
  attachmentId: string
): Promise<{ url: string; fileName: string; mimeType: string }> {
  return apiRequest(
    `/api/subscriptions/orders/${encodeURIComponent(orderId)}/attachments/${encodeURIComponent(attachmentId)}/url`
  );
}

/* ============================================================================
 * SUPABASE REALTIME SUBSCRIPTION (WITH TOKEN AUTH & POLLING FALLBACK)
 * ============================================================================ */

export async function subscribeToOrderChat(
  orderId: string,
  callbacks: {
    onNewMessage: () => void;
    onOrderUpdate?: () => void;
    onModeChange?: (mode: 'realtime' | 'polling') => void;
  }
): Promise<() => void> {
  let active = true;
  let channel: ReturnType<typeof supabase.channel> | null = null;
  let pollTimer: number | null = null;

  const startPolling = (intervalMs = 3500) => {
    if (!active) return;
    callbacks.onModeChange?.('polling');
    if (pollTimer !== null) window.clearInterval(pollTimer);
    pollTimer = window.setInterval(() => {
      if (active) {
        callbacks.onNewMessage();
      }
    }, intervalMs);
  };

  try {
    const tokenRes = await apiRequest<{ token: string | null; mode: 'realtime' | 'polling' }>(
      '/api/subscriptions/realtime-token'
    );

    if (!active) return () => {};

    if (tokenRes.token) {
      await supabase.realtime.setAuth(tokenRes.token);
      channel = supabase
        .channel(`sub-order-chat-${orderId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'subscription_order_messages',
            filter: `order_id=eq.${orderId}`,
          },
          () => {
            callbacks.onNewMessage();
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'subscription_orders',
            filter: `id=eq.${orderId}`,
          },
          () => {
            callbacks.onOrderUpdate?.();
          }
        )
        .subscribe((status) => {
          if (!active) return;
          if (status === 'SUBSCRIBED') {
            callbacks.onModeChange?.('realtime');
            if (pollTimer !== null) {
              window.clearInterval(pollTimer);
              pollTimer = null;
            }
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            startPolling(4000);
          }
        });
    } else {
      startPolling(3500);
    }
  } catch {
    startPolling(4000);
  }

  return () => {
    active = false;
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
    }
    if (channel) {
      supabase.removeChannel(channel).catch(() => {});
    }
  };
}

/* ============================================================================
 * ADMIN MANAGEMENT API
 * ============================================================================ */

export async function fetchAdminSubscriptionCatalog(): Promise<{
  categories: SubscriptionCategory[];
  services: SubscriptionService[];
  contactSettings: SubscriptionContactSettings;
}> {
  return apiRequest('/api/subscriptions/admin/catalog');
}

export async function saveAdminSubscriptionService(payload: {
  id?: string;
  category_id: string;
  name: string;
  slug?: string;
  description?: string;
  logo_url?: string | null;
  terms_and_conditions?: string;
  availability_status: SubscriptionAvailability;
  is_featured: boolean;
  is_active: boolean;
  display_order?: number;
}): Promise<SubscriptionService> {
  const res = await apiRequest<{ service: SubscriptionService }>(
    '/api/subscriptions/admin/services',
    { method: 'POST', body: payload }
  );
  return res.service;
}

export async function removeAdminSubscriptionService(serviceId: string): Promise<void> {
  await apiRequest(`/api/subscriptions/admin/services/${encodeURIComponent(serviceId)}`, {
    method: 'DELETE',
  });
}

export async function saveAdminSubscriptionPlan(payload: {
  id?: string;
  service_id: string;
  name: string;
  duration_label: string;
  duration_days?: number | null;
  reference_price: number;
  other_platform_price?: number | null;
  selling_price: number;
  currency?: string;
  availability_status: 'available' | 'limited' | 'out_of_stock';
  is_active: boolean;
  features?: string[];
  display_order?: number;
}): Promise<SubscriptionPlan> {
  const res = await apiRequest<{ plan: SubscriptionPlan }>(
    '/api/subscriptions/admin/plans',
    { method: 'POST', body: payload }
  );
  return res.plan;
}

export async function removeAdminSubscriptionPlan(planId: string): Promise<void> {
  await apiRequest(`/api/subscriptions/admin/plans/${encodeURIComponent(planId)}`, {
    method: 'DELETE',
  });
}

export async function uploadSubscriptionServiceLogo(
  file: File
): Promise<{ url: string; path: string }> {
  const base64 = await fileToBase64(file);
  return apiRequest('/api/subscriptions/admin/upload-logo', {
    method: 'POST',
    body: {
      fileName: file.name,
      mimeType: file.type || 'image/png',
      base64,
    },
  });
}

export async function fetchAdminSubscriptionOrders(filters: {
  status?: string;
  serviceId?: string;
  search?: string;
} = {}): Promise<SubscriptionOrder[]> {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== 'All') params.set('status', filters.status);
  if (filters.serviceId && filters.serviceId !== 'All') params.set('serviceId', filters.serviceId);
  if (filters.search?.trim()) params.set('search', filters.search.trim());
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiRequest<{ orders: SubscriptionOrder[] }>(
    `/api/subscriptions/admin/orders${qs}`
  );
  return res.orders || [];
}

export async function updateAdminSubscriptionOrderStatus(
  orderId: string,
  status: SubscriptionOrderStatus
): Promise<SubscriptionOrder> {
  const res = await apiRequest<{ order: SubscriptionOrder }>(
    `/api/subscriptions/admin/orders/${encodeURIComponent(orderId)}/status`,
    { method: 'POST', body: { status } }
  );
  return res.order;
}

export async function fetchAdminOrderNotes(orderId: string): Promise<SubscriptionOrderNote[]> {
  const res = await apiRequest<{ notes: SubscriptionOrderNote[] }>(
    `/api/subscriptions/admin/orders/${encodeURIComponent(orderId)}/notes`
  );
  return res.notes || [];
}

export async function addAdminOrderNote(
  orderId: string,
  noteText: string
): Promise<SubscriptionOrderNote> {
  const res = await apiRequest<{ note: SubscriptionOrderNote }>(
    `/api/subscriptions/admin/orders/${encodeURIComponent(orderId)}/notes`,
    { method: 'POST', body: { noteText } }
  );
  return res.note;
}

export async function deleteAdminOrderNote(noteId: string): Promise<void> {
  await apiRequest(`/api/subscriptions/admin/notes/${encodeURIComponent(noteId)}`, {
    method: 'DELETE',
  });
}

export async function saveAdminSubscriptionContactSettings(
  settings: SubscriptionContactSettings
): Promise<SubscriptionContactSettings> {
  const res = await apiRequest<{ settings: SubscriptionContactSettings }>(
    '/api/subscriptions/admin/contact-settings',
    { method: 'POST', body: settings }
  );
  return res.settings;
}
