/**
 * Server-Side Digital Subscriptions Marketplace, Order & Private Chat Engine
 * Pure TypeScript (compatible with both Cloudflare Workers and Node.js server.mjs).
 *
 * SECURITY:
 * - Never exposes service-role keys to clients.
 * - Verifies caller identity and order ownership / admin role on every sensitive operation.
 * - Computes authoritative prices and discounts from Supabase database records.
 * - Enforces private attachment storage access via short-lived signed URLs.
 */

import {
  calculateDiscountPercent,
  slugifyServiceName,
  SUBSCRIPTION_ORDER_STATUSES,
  validateContactDetails,
} from './subscriptionPricing.ts';
import type {
  CreateSubscriptionOrderPayload,
  SubscriptionAvailability,
  SubscriptionCategory,
  SubscriptionContactSettings,
  SubscriptionOrder,
  SubscriptionOrderAttachment,
  SubscriptionOrderMessage,
  SubscriptionOrderNote,
  SubscriptionOrderStatus,
  SubscriptionPlan,
  SubscriptionService,
} from '../types/subscriptions.ts';

export interface SubscriptionEnv {
  supabaseUrl?: string;
  supabaseKey?: string;
  supabaseJwtSecret?: string;
}

export interface SubscriptionCaller {
  uid: string;
  email?: string;
  name?: string;
  isAdmin: boolean;
  role: string;
}

export interface EngineResult<T = unknown> {
  statusCode: number;
  body: T;
}

const DEFAULT_CONTACT_SETTINGS: SubscriptionContactSettings = {
  whatsapp_enabled: false,
  whatsapp_url: '',
  whatsapp_label: 'Official WhatsApp',
  telegram_enabled: false,
  telegram_url: '',
  telegram_label: 'Official Telegram',
  instagram_enabled: false,
  instagram_url: '',
  instagram_label: 'Official Instagram',
  chat_retention_days: null,
  primary_channel_notice:
    'Vault Panel Private Order Chat is our primary, secure communication channel for all subscription orders.',
};

const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_LOGO_BYTES = 5 * 1024 * 1024; // 5 MB

function ensureConfig(env: SubscriptionEnv): { baseUrl: string; key: string } {
  const baseUrl = (env.supabaseUrl || '').trim().replace(/\/+$/, '');
  const key = (env.supabaseKey || '').trim();
  if (!baseUrl || !key) {
    throw new Error('Supabase server configuration is missing.');
  }
  return { baseUrl, key };
}

async function sbRest(
  env: SubscriptionEnv,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const { baseUrl, key } = ensureConfig(env);
  const headers = new Headers(init.headers || {});
  headers.set('apikey', key);
  headers.set('Authorization', `Bearer ${key}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(`${baseUrl}/rest/v1/${path}`, { ...init, headers });
}

async function readJsonSafe<T>(res: Response): Promise<T | null> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function normalizePlan(p: SubscriptionPlan): SubscriptionPlan {
  const ref = Number(p.reference_price || 0);
  const sell = Number(p.selling_price || 0);
  return {
    ...p,
    reference_price: ref,
    other_platform_price:
      p.other_platform_price !== null && p.other_platform_price !== undefined
        ? Number(p.other_platform_price)
        : null,
    selling_price: sell,
    discount_percent: calculateDiscountPercent(ref, sell),
    features: Array.isArray(p.features) ? p.features : [],
  };
}

function generateOrderCode(): string {
  const now = new Date();
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const randBytes = new Uint8Array(3);
  globalThis.crypto.getRandomValues(randBytes);
  const hex = Array.from(randBytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
    .slice(0, 5);
  return `SUB-${yy}${mm}${dd}-${hex}`;
}

function stringToBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  return bytesToBase64Url(bytes);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sanitizeFileName(name: string): string {
  return String(name || 'file')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
}

function encodeStoragePath(path: string): string {
  return path
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

/* ============================================================================
 * PUBLIC CATALOG & CONTACT SETTINGS
 * ============================================================================ */

export async function getSubscriptionContactSettings(
  env: SubscriptionEnv
): Promise<EngineResult<{ settings: SubscriptionContactSettings }>> {
  try {
    const res = await sbRest(
      env,
      'admin_settings?key=eq.subscription_contact_settings&select=value'
    );
    if (!res.ok) {
      return { statusCode: 200, body: { settings: DEFAULT_CONTACT_SETTINGS } };
    }
    const rows = (await readJsonSafe<Array<{ value?: Partial<SubscriptionContactSettings> }>>(res)) || [];
    const val = rows[0]?.value || {};
    return {
      statusCode: 200,
      body: {
        settings: {
          ...DEFAULT_CONTACT_SETTINGS,
          ...val,
          chat_retention_days:
            val.chat_retention_days !== undefined && val.chat_retention_days !== null
              ? Number(val.chat_retention_days)
              : null,
        },
      },
    };
  } catch {
    return { statusCode: 200, body: { settings: DEFAULT_CONTACT_SETTINGS } };
  }
}

export async function saveSubscriptionContactSettings(
  env: SubscriptionEnv,
  payload: Partial<SubscriptionContactSettings>
): Promise<EngineResult<{ settings: SubscriptionContactSettings } | { error: string }>> {
  const retentionRaw = payload.chat_retention_days;
  let retentionDays: number | null = null;
  if (retentionRaw !== null && retentionRaw !== undefined && String(retentionRaw).trim() !== '') {
    const n = Number(retentionRaw);
    if (!Number.isInteger(n) || n < 1 || n > 3650) {
      return {
        statusCode: 400,
        body: { error: 'Chat retention days must be blank (permanent) or between 1 and 3650 days.' },
      };
    }
    retentionDays = n;
  }

  const nextSettings: SubscriptionContactSettings = {
    whatsapp_enabled: Boolean(payload.whatsapp_enabled),
    whatsapp_url: String(payload.whatsapp_url || '').trim(),
    whatsapp_label: String(payload.whatsapp_label || 'Official WhatsApp').trim() || 'Official WhatsApp',
    telegram_enabled: Boolean(payload.telegram_enabled),
    telegram_url: String(payload.telegram_url || '').trim(),
    telegram_label: String(payload.telegram_label || 'Official Telegram').trim() || 'Official Telegram',
    instagram_enabled: Boolean(payload.instagram_enabled),
    instagram_url: String(payload.instagram_url || '').trim(),
    instagram_label: String(payload.instagram_label || 'Official Instagram').trim() || 'Official Instagram',
    chat_retention_days: retentionDays,
    primary_channel_notice:
      String(payload.primary_channel_notice || DEFAULT_CONTACT_SETTINGS.primary_channel_notice).trim(),
  };

  for (const [label, enabled, url] of [
    ['WhatsApp', nextSettings.whatsapp_enabled, nextSettings.whatsapp_url],
    ['Telegram', nextSettings.telegram_enabled, nextSettings.telegram_url],
    ['Instagram', nextSettings.instagram_enabled, nextSettings.instagram_url],
  ] as const) {
    if (enabled && !url) {
      return { statusCode: 400, body: { error: `${label} link URL is required when ${label} is enabled.` } };
    }
    if (url && !/^https?:\/\//i.test(url)) {
      return { statusCode: 400, body: { error: `${label} URL must start with http:// or https://.` } };
    }
  }

  const res = await sbRest(env, 'admin_settings?on_conflict=key', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({
      key: 'subscription_contact_settings',
      value: nextSettings,
      updated_at: new Date().toISOString(),
    }),
  });

  if (!res.ok) {
    const err = await readJsonSafe<{ message?: string }>(res);
    return { statusCode: 500, body: { error: err?.message || 'Failed to save contact settings.' } };
  }

  return { statusCode: 200, body: { settings: nextSettings } };
}

export async function getPublicSubscriptionCatalog(
  env: SubscriptionEnv,
  options: { featuredOnly?: boolean } = {}
): Promise<
  EngineResult<
    | {
        categories: SubscriptionCategory[];
        services: SubscriptionService[];
        contactSettings: SubscriptionContactSettings;
      }
    | { error: string }
  >
> {
  try {
    const [catRes, svcRes, planRes, settingsRes] = await Promise.all([
      sbRest(env, 'subscription_categories?is_active=eq.true&order=display_order.asc,name.asc'),
      sbRest(
        env,
        `subscription_services?is_active=eq.true${
          options.featuredOnly ? '&is_featured=eq.true' : ''
        }&order=is_featured.desc,display_order.asc,name.asc`
      ),
      sbRest(env, 'subscription_plans?is_active=eq.true&order=display_order.asc,selling_price.asc'),
      getSubscriptionContactSettings(env),
    ]);

    if (!catRes.ok || !svcRes.ok || !planRes.ok) {
      const errBody = await readJsonSafe<{ message?: string }>(!svcRes.ok ? svcRes : !catRes.ok ? catRes : planRes);
      return {
        statusCode: 500,
        body: { error: errBody?.message || 'Failed to load digital subscriptions catalog.' },
      };
    }

    const categories = (await readJsonSafe<SubscriptionCategory[]>(catRes)) || [];
    const services = (await readJsonSafe<SubscriptionService[]>(svcRes)) || [];
    const rawPlans = (await readJsonSafe<SubscriptionPlan[]>(planRes)) || [];
    const plans = rawPlans.map(normalizePlan);

    const catMap = new Map(categories.map((c) => [c.id, c]));
    const planMap = new Map<string, SubscriptionPlan[]>();
    for (const p of plans) {
      const arr = planMap.get(p.service_id) || [];
      arr.push(p);
      planMap.set(p.service_id, arr);
    }

    const enrichedServices: SubscriptionService[] = services.map((s) => ({
      ...s,
      category: catMap.get(s.category_id) || null,
      plans: planMap.get(s.id) || [],
    }));

    return {
      statusCode: 200,
      body: {
        categories,
        services: enrichedServices,
        contactSettings: settingsRes.body.settings,
      },
    };
  } catch (err: unknown) {
    return {
      statusCode: 500,
      body: { error: (err as Error)?.message || 'Failed to fetch catalog.' },
    };
  }
}

export async function getSubscriptionServiceDetail(
  env: SubscriptionEnv,
  slugOrId: string,
  includeInactive = false
): Promise<
  EngineResult<
    | { service: SubscriptionService; contactSettings: SubscriptionContactSettings }
    | { error: string }
  >
> {
  const key = String(slugOrId || '').trim();
  if (!key) {
    return { statusCode: 400, body: { error: 'Service identifier is required.' } };
  }

  const activeClause = includeInactive ? '' : '&is_active=eq.true';
  const svcRes = await sbRest(
    env,
    `subscription_services?or=(id.eq.${encodeURIComponent(key)},slug.eq.${encodeURIComponent(key)})${activeClause}&limit=1`
  );

  if (!svcRes.ok) {
    return { statusCode: 500, body: { error: 'Failed to load service detail.' } };
  }

  const rows = (await readJsonSafe<SubscriptionService[]>(svcRes)) || [];
  const service = rows[0];
  if (!service) {
    return { statusCode: 404, body: { error: 'Subscription service not found.' } };
  }

  const [catRes, planRes, settingsRes] = await Promise.all([
    sbRest(env, `subscription_categories?id=eq.${encodeURIComponent(service.category_id)}&limit=1`),
    sbRest(
      env,
      `subscription_plans?service_id=eq.${encodeURIComponent(service.id)}${activeClause}&order=display_order.asc,selling_price.asc`
    ),
    getSubscriptionContactSettings(env),
  ]);

  const cats = (await readJsonSafe<SubscriptionCategory[]>(catRes)) || [];
  const plans = ((await readJsonSafe<SubscriptionPlan[]>(planRes)) || []).map(normalizePlan);

  return {
    statusCode: 200,
    body: {
      service: {
        ...service,
        category: cats[0] || null,
        plans,
      },
      contactSettings: settingsRes.body.settings,
    },
  };
}

/* ============================================================================
 * ADMIN CATALOG MANAGEMENT
 * ============================================================================ */

export async function getAdminSubscriptionCatalog(
  env: SubscriptionEnv
): Promise<
  EngineResult<
    | {
        categories: SubscriptionCategory[];
        services: SubscriptionService[];
        contactSettings: SubscriptionContactSettings;
      }
    | { error: string }
  >
> {
  const [catRes, svcRes, planRes, settingsRes] = await Promise.all([
    sbRest(env, 'subscription_categories?order=display_order.asc,name.asc'),
    sbRest(env, 'subscription_services?order=display_order.asc,created_at.desc'),
    sbRest(env, 'subscription_plans?order=display_order.asc,selling_price.asc'),
    getSubscriptionContactSettings(env),
  ]);

  if (!catRes.ok || !svcRes.ok || !planRes.ok) {
    const err = await readJsonSafe<{ message?: string }>(!svcRes.ok ? svcRes : !catRes.ok ? catRes : planRes);
    return { statusCode: 500, body: { error: err?.message || 'Failed loading admin catalog.' } };
  }

  const categories = (await readJsonSafe<SubscriptionCategory[]>(catRes)) || [];
  const services = (await readJsonSafe<SubscriptionService[]>(svcRes)) || [];
  const plans = ((await readJsonSafe<SubscriptionPlan[]>(planRes)) || []).map(normalizePlan);

  const catMap = new Map(categories.map((c) => [c.id, c]));
  const planMap = new Map<string, SubscriptionPlan[]>();
  for (const p of plans) {
    const arr = planMap.get(p.service_id) || [];
    arr.push(p);
    planMap.set(p.service_id, arr);
  }

  return {
    statusCode: 200,
    body: {
      categories,
      services: services.map((s) => ({
        ...s,
        category: catMap.get(s.category_id) || null,
        plans: planMap.get(s.id) || [],
      })),
      contactSettings: settingsRes.body.settings,
    },
  };
}

export async function upsertSubscriptionService(
  env: SubscriptionEnv,
  payload: {
    id?: string;
    category_id: string;
    name: string;
    slug?: string;
    description?: string;
    logo_url?: string | null;
    terms_and_conditions?: string;
    availability_status?: SubscriptionAvailability;
    is_featured?: boolean;
    is_active?: boolean;
    display_order?: number;
  }
): Promise<EngineResult<{ service: SubscriptionService } | { error: string }>> {
  const name = String(payload.name || '').trim();
  const categoryId = String(payload.category_id || '').trim();
  if (name.length < 2 || name.length > 120) {
    return { statusCode: 400, body: { error: 'Service name must be between 2 and 120 characters.' } };
  }
  if (!categoryId) {
    return { statusCode: 400, body: { error: 'Please select a category.' } };
  }

  const availability = payload.availability_status || 'available';
  if (!['available', 'limited', 'out_of_stock', 'coming_soon'].includes(availability)) {
    return { statusCode: 400, body: { error: 'Invalid availability status.' } };
  }

  const baseSlug = slugifyServiceName(payload.slug || name);
  if (!baseSlug) {
    return { statusCode: 400, body: { error: 'Invalid service slug or name.' } };
  }

  const isEdit = Boolean(payload.id);
  const serviceId = payload.id?.trim() || `svc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  // Ensure unique slug if creating or changing slug
  let finalSlug = baseSlug;
  const dupRes = await sbRest(
    env,
    `subscription_services?slug=eq.${encodeURIComponent(finalSlug)}&select=id`
  );
  if (dupRes.ok) {
    const dupRows = (await readJsonSafe<Array<{ id: string }>>(dupRes)) || [];
    if (dupRows.some((r) => r.id !== serviceId)) {
      if (isEdit) {
        return { statusCode: 409, body: { error: `Slug "${finalSlug}" is already in use by another service.` } };
      }
      finalSlug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;
    }
  }

  const record = {
    id: serviceId,
    category_id: categoryId,
    name,
    slug: finalSlug,
    description: String(payload.description || '').trim(),
    logo_url: payload.logo_url ? String(payload.logo_url).trim() : null,
    terms_and_conditions: String(payload.terms_and_conditions || '').trim(),
    availability_status: availability,
    is_featured: Boolean(payload.is_featured),
    is_active: payload.is_active !== false,
    display_order: Number.isFinite(Number(payload.display_order)) ? Number(payload.display_order) : 0,
  };

  const res = await sbRest(env, 'subscription_services?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(record),
  });

  if (!res.ok) {
    const err = await readJsonSafe<{ message?: string }>(res);
    return { statusCode: 500, body: { error: err?.message || 'Failed to save service.' } };
  }

  const saved = (await readJsonSafe<SubscriptionService[]>(res)) || [];
  return { statusCode: isEdit ? 200 : 201, body: { service: saved[0] || (record as SubscriptionService) } };
}

export async function deleteSubscriptionService(
  env: SubscriptionEnv,
  serviceId: string
): Promise<EngineResult<{ deleted: boolean } | { error: string }>> {
  const id = String(serviceId || '').trim();
  if (!id) return { statusCode: 400, body: { error: 'Service ID is required.' } };

  const res = await sbRest(env, `subscription_services?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const err = await readJsonSafe<{ message?: string }>(res);
    return { statusCode: 500, body: { error: err?.message || 'Failed to delete service.' } };
  }
  return { statusCode: 200, body: { deleted: true } };
}

export async function upsertSubscriptionPlan(
  env: SubscriptionEnv,
  payload: {
    id?: string;
    service_id: string;
    name: string;
    duration_label: string;
    duration_days?: number | null;
    reference_price: number;
    other_platform_price?: number | null;
    selling_price: number;
    currency?: string;
    availability_status?: 'available' | 'limited' | 'out_of_stock';
    is_active?: boolean;
    features?: string[];
    display_order?: number;
  }
): Promise<EngineResult<{ plan: SubscriptionPlan } | { error: string }>> {
  const serviceId = String(payload.service_id || '').trim();
  const name = String(payload.name || '').trim();
  const durationLabel = String(payload.duration_label || '').trim();
  const referencePrice = Number(payload.reference_price);
  const sellingPrice = Number(payload.selling_price);
  const otherPlatformPrice =
    payload.other_platform_price !== null &&
    payload.other_platform_price !== undefined &&
    String(payload.other_platform_price) !== ''
      ? Number(payload.other_platform_price)
      : null;

  if (!serviceId) return { statusCode: 400, body: { error: 'Service ID is required.' } };
  if (name.length < 2 || name.length > 100) {
    return { statusCode: 400, body: { error: 'Plan name must be between 2 and 100 characters.' } };
  }
  if (!durationLabel) {
    return { statusCode: 400, body: { error: 'Plan duration is required (e.g. 1 Month).' } };
  }
  if (!Number.isFinite(referencePrice) || referencePrice < 0) {
    return { statusCode: 400, body: { error: 'Reference price must be a non-negative number.' } };
  }
  if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
    return { statusCode: 400, body: { error: 'Selling price must be a non-negative number.' } };
  }
  if (otherPlatformPrice !== null && (!Number.isFinite(otherPlatformPrice) || otherPlatformPrice < 0)) {
    return { statusCode: 400, body: { error: 'Other platform price must be a non-negative number.' } };
  }

  const availability = payload.availability_status || 'available';
  if (!['available', 'limited', 'out_of_stock'].includes(availability)) {
    return { statusCode: 400, body: { error: 'Invalid plan availability status.' } };
  }

  const planId = payload.id?.trim() || `plan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const isEdit = Boolean(payload.id);

  // Note: discount_percent is GENERATED ALWAYS in PostgreSQL, so omit it from write body
  const record = {
    id: planId,
    service_id: serviceId,
    name,
    duration_label: durationLabel,
    duration_days:
      payload.duration_days && Number(payload.duration_days) > 0
        ? Math.round(Number(payload.duration_days))
        : null,
    reference_price: Math.round(referencePrice * 100) / 100,
    other_platform_price:
      otherPlatformPrice !== null ? Math.round(otherPlatformPrice * 100) / 100 : null,
    selling_price: Math.round(sellingPrice * 100) / 100,
    currency: String(payload.currency || 'INR').trim().toUpperCase() || 'INR',
    availability_status: availability,
    is_active: payload.is_active !== false,
    features: Array.isArray(payload.features)
      ? payload.features.map((f) => String(f).trim()).filter(Boolean)
      : [],
    display_order: Number.isFinite(Number(payload.display_order)) ? Number(payload.display_order) : 0,
  };

  const res = await sbRest(env, 'subscription_plans?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(record),
  });

  if (!res.ok) {
    const err = await readJsonSafe<{ message?: string }>(res);
    return { statusCode: 500, body: { error: err?.message || 'Failed to save subscription plan.' } };
  }

  const rows = (await readJsonSafe<SubscriptionPlan[]>(res)) || [];
  const saved = normalizePlan(
    rows[0] || {
      ...record,
      discount_percent: calculateDiscountPercent(record.reference_price, record.selling_price),
    }
  );
  return { statusCode: isEdit ? 200 : 201, body: { plan: saved } };
}

export async function deleteSubscriptionPlan(
  env: SubscriptionEnv,
  planId: string
): Promise<EngineResult<{ deleted: boolean } | { error: string }>> {
  const id = String(planId || '').trim();
  if (!id) return { statusCode: 400, body: { error: 'Plan ID is required.' } };

  const res = await sbRest(env, `subscription_plans?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const err = await readJsonSafe<{ message?: string }>(res);
    return { statusCode: 500, body: { error: err?.message || 'Failed to delete plan.' } };
  }
  return { statusCode: 200, body: { deleted: true } };
}

export async function uploadServiceLogo(
  env: SubscriptionEnv,
  bytes: Uint8Array,
  fileName: string,
  mimeType: string
): Promise<EngineResult<{ url: string; path: string } | { error: string }>> {
  if (!bytes || bytes.byteLength === 0) {
    return { statusCode: 400, body: { error: 'Logo file is empty.' } };
  }
  if (bytes.byteLength > MAX_LOGO_BYTES) {
    return { statusCode: 400, body: { error: 'Logo file must be under 5 MB.' } };
  }
  if (!mimeType.startsWith('image/')) {
    return { statusCode: 400, body: { error: 'Only image files are allowed for service logos.' } };
  }

  const { baseUrl, key } = ensureConfig(env);
  const cleanName = sanitizeFileName(fileName);
  const storagePath = `subscription-logos/${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${cleanName}`;

  const uploadRes = await fetch(
    `${baseUrl}/storage/v1/object/vault-assets/${encodeStoragePath(storagePath)}`,
    {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': mimeType,
        'x-upsert': 'true',
      },
      body: bytes as BodyInit,
    }
  );

  if (!uploadRes.ok) {
    const err = await readJsonSafe<{ message?: string; error?: string }>(uploadRes);
    return {
      statusCode: 500,
      body: { error: err?.message || err?.error || 'Failed to upload service logo to storage.' },
    };
  }

  const publicUrl = `${baseUrl}/storage/v1/object/public/vault-assets/${encodeStoragePath(storagePath)}`;
  return { statusCode: 200, body: { url: publicUrl, path: storagePath } };
}

/* ============================================================================
 * ORDER PLACEMENT & MANAGEMENT
 * ============================================================================ */

export async function createSubscriptionOrder(
  env: SubscriptionEnv,
  caller: SubscriptionCaller,
  payload: CreateSubscriptionOrderPayload
): Promise<EngineResult<{ order: SubscriptionOrder; duplicate?: boolean } | { error: string }>> {
  const serviceId = String(payload.serviceId || '').trim();
  const planId = String(payload.planId || '').trim();
  const customerName = String(payload.customerName || '').trim();
  const contactMethod = payload.contactMethod;
  const additionalMessage = String(payload.additionalMessage || '').trim();
  const idempotencyKey = String(payload.idempotencyKey || '').trim();

  if (!serviceId || !planId) {
    return { statusCode: 400, body: { error: 'Service and plan selection are required.' } };
  }
  if (customerName.length < 2 || customerName.length > 100) {
    return { statusCode: 400, body: { error: 'Customer name must be between 2 and 100 characters.' } };
  }
  if (!['WhatsApp', 'Telegram', 'Instagram'].includes(contactMethod)) {
    return { statusCode: 400, body: { error: 'Select a valid preferred contact method.' } };
  }
  const contactCheck = validateContactDetails(contactMethod, payload.contactInfo);
  if (!contactCheck.valid) {
    return { statusCode: 400, body: { error: contactCheck.error || 'Invalid contact information.' } };
  }
  if (additionalMessage.length > 1000) {
    return { statusCode: 400, body: { error: 'Additional message must be under 1000 characters.' } };
  }
  if (!idempotencyKey || idempotencyKey.length < 8) {
    return { statusCode: 400, body: { error: 'Missing request idempotency token.' } };
  }

  // 1. Duplicate submission check
  const dupRes = await sbRest(
    env,
    `subscription_orders?idempotency_key=eq.${encodeURIComponent(idempotencyKey)}&select=*&limit=1`
  );
  if (dupRes.ok) {
    const dupRows = (await readJsonSafe<SubscriptionOrder[]>(dupRes)) || [];
    if (dupRows[0]) {
      return {
        statusCode: 200,
        body: { order: dupRows[0], duplicate: true },
      };
    }
  }

  // 2. Fetch authoritative service & plan from Supabase
  const [svcRes, planRes] = await Promise.all([
    sbRest(env, `subscription_services?id=eq.${encodeURIComponent(serviceId)}&limit=1`),
    sbRest(env, `subscription_plans?id=eq.${encodeURIComponent(planId)}&limit=1`),
  ]);

  if (!svcRes.ok || !planRes.ok) {
    return { statusCode: 500, body: { error: 'Unable to verify service plan details.' } };
  }

  const service = ((await readJsonSafe<SubscriptionService[]>(svcRes)) || [])[0];
  const rawPlan = ((await readJsonSafe<SubscriptionPlan[]>(planRes)) || [])[0];

  if (!service || !service.is_active) {
    return { statusCode: 404, body: { error: 'Selected subscription service was not found or is inactive.' } };
  }
  if (service.availability_status === 'out_of_stock' || service.availability_status === 'coming_soon') {
    return { statusCode: 400, body: { error: 'This service is not currently available for ordering.' } };
  }
  if (!rawPlan || !rawPlan.is_active || rawPlan.service_id !== service.id) {
    return { statusCode: 404, body: { error: 'Selected subscription plan is invalid or inactive.' } };
  }
  if (rawPlan.availability_status === 'out_of_stock') {
    return { statusCode: 400, body: { error: 'This subscription plan is currently out of stock.' } };
  }

  const plan = normalizePlan(rawPlan);
  const orderId = globalThis.crypto.randomUUID();
  const orderCode = generateOrderCode();

  const orderRow = {
    id: orderId,
    order_code: orderCode,
    user_id: caller.uid,
    user_email: caller.email || null,
    customer_name: customerName,
    service_id: service.id,
    plan_id: plan.id,
    service_name_snapshot: service.name,
    plan_name_snapshot: plan.name,
    plan_duration_snapshot: plan.duration_label,
    reference_price_snapshot: plan.reference_price,
    price_snapshot: plan.selling_price,
    currency: plan.currency || 'INR',
    contact_method: contactMethod,
    contact_info: contactCheck.normalized,
    additional_message: additionalMessage,
    status: 'Pending' as SubscriptionOrderStatus,
    idempotency_key: idempotencyKey,
    unread_customer_count: 0,
    unread_admin_count: additionalMessage ? 1 : 0,
    last_message_at: additionalMessage ? new Date().toISOString() : null,
    last_message_preview: additionalMessage ? additionalMessage.slice(0, 120) : null,
  };

  const insertRes = await sbRest(env, 'subscription_orders', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(orderRow),
  });

  if (!insertRes.ok) {
    const err = await readJsonSafe<{ message?: string; code?: string }>(insertRes);
    if (err?.code === '23505') {
      const existingRes = await sbRest(
        env,
        `subscription_orders?idempotency_key=eq.${encodeURIComponent(idempotencyKey)}&select=*&limit=1`
      );
      const existing = ((await readJsonSafe<SubscriptionOrder[]>(existingRes)) || [])[0];
      if (existing) {
        return { statusCode: 200, body: { order: existing, duplicate: true } };
      }
    }
    return { statusCode: 500, body: { error: err?.message || 'Failed to place subscription order.' } };
  }

  const inserted = ((await readJsonSafe<SubscriptionOrder[]>(insertRes)) || [])[0];

  // If the customer supplied an initial message, record it as the opening message in Private Order Chat
  if (additionalMessage && inserted) {
    await sbRest(env, 'subscription_order_messages', {
      method: 'POST',
      body: JSON.stringify({
        order_id: inserted.id,
        sender_id: caller.uid,
        sender_role: 'customer',
        sender_name: customerName,
        message_text: additionalMessage,
        has_attachment: false,
        is_read_by_customer: true,
        is_read_by_admin: false,
      }),
    }).catch(() => {});
  }

  return { statusCode: 201, body: { order: inserted || (orderRow as unknown as SubscriptionOrder) } };
}

export async function listCustomerSubscriptionOrders(
  env: SubscriptionEnv,
  userId: string
): Promise<EngineResult<{ orders: SubscriptionOrder[] } | { error: string }>> {
  const res = await sbRest(
    env,
    `subscription_orders?user_id=eq.${encodeURIComponent(userId)}&order=created_at.desc`
  );
  if (!res.ok) {
    const err = await readJsonSafe<{ message?: string }>(res);
    return { statusCode: 500, body: { error: err?.message || 'Failed to load your subscription orders.' } };
  }
  const orders = (await readJsonSafe<SubscriptionOrder[]>(res)) || [];
  return { statusCode: 200, body: { orders } };
}

export async function listAdminSubscriptionOrders(
  env: SubscriptionEnv,
  filters: { status?: string; serviceId?: string; search?: string } = {}
): Promise<EngineResult<{ orders: SubscriptionOrder[] } | { error: string }>> {
  const params: string[] = ['order=created_at.desc'];
  if (filters.status && filters.status !== 'All') {
    params.push(`status=eq.${encodeURIComponent(filters.status)}`);
  }
  if (filters.serviceId && filters.serviceId !== 'All') {
    params.push(`service_id=eq.${encodeURIComponent(filters.serviceId)}`);
  }

  const res = await sbRest(env, `subscription_orders?${params.join('&')}`);
  if (!res.ok) {
    const err = await readJsonSafe<{ message?: string }>(res);
    return { statusCode: 500, body: { error: err?.message || 'Failed to load orders.' } };
  }

  let orders = (await readJsonSafe<SubscriptionOrder[]>(res)) || [];
  const q = (filters.search || '').trim().toLowerCase();
  if (q) {
    orders = orders.filter(
      (o) =>
        o.order_code.toLowerCase().includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        (o.user_email || '').toLowerCase().includes(q) ||
        o.contact_info.toLowerCase().includes(q) ||
        o.service_name_snapshot.toLowerCase().includes(q)
    );
  }

  return { statusCode: 200, body: { orders } };
}

async function fetchAuthorizedOrder(
  env: SubscriptionEnv,
  caller: SubscriptionCaller,
  orderIdOrCode: string
): Promise<{ order?: SubscriptionOrder; errorResult?: EngineResult<{ error: string }> }> {
  const key = String(orderIdOrCode || '').trim();
  if (!key) {
    return { errorResult: { statusCode: 400, body: { error: 'Order ID is required.' } } };
  }

  const res = await sbRest(
    env,
    `subscription_orders?or=(id.eq.${encodeURIComponent(key)},order_code.eq.${encodeURIComponent(key)})&limit=1`
  );
  if (!res.ok) {
    return { errorResult: { statusCode: 500, body: { error: 'Failed to load order.' } } };
  }

  const orders = (await readJsonSafe<SubscriptionOrder[]>(res)) || [];
  const order = orders[0];
  if (!order) {
    return { errorResult: { statusCode: 404, body: { error: 'Order not found.' } } };
  }

  if (!caller.isAdmin && order.user_id !== caller.uid) {
    return {
      errorResult: {
        statusCode: 403,
        body: { error: 'Access denied. You can only access your own orders.' },
      },
    };
  }

  return { order };
}

export async function getSubscriptionOrderDetail(
  env: SubscriptionEnv,
  caller: SubscriptionCaller,
  orderIdOrCode: string
): Promise<EngineResult<{ order: SubscriptionOrder } | { error: string }>> {
  const check = await fetchAuthorizedOrder(env, caller, orderIdOrCode);
  if (check.errorResult || !check.order) return check.errorResult!;
  return { statusCode: 200, body: { order: check.order } };
}

export async function updateSubscriptionOrderStatus(
  env: SubscriptionEnv,
  orderId: string,
  status: SubscriptionOrderStatus
): Promise<EngineResult<{ order: SubscriptionOrder } | { error: string }>> {
  if (!SUBSCRIPTION_ORDER_STATUSES.includes(status)) {
    return { statusCode: 400, body: { error: 'Invalid order status.' } };
  }

  const res = await sbRest(env, `subscription_orders?id=eq.${encodeURIComponent(orderId)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ status }),
  });

  if (!res.ok) {
    const err = await readJsonSafe<{ message?: string }>(res);
    return { statusCode: 500, body: { error: err?.message || 'Failed to update order status.' } };
  }

  const rows = (await readJsonSafe<SubscriptionOrder[]>(res)) || [];
  if (!rows[0]) return { statusCode: 404, body: { error: 'Order not found.' } };
  return { statusCode: 200, body: { order: rows[0] } };
}

/* ============================================================================
 * ADMIN-ONLY INTERNAL ORDER NOTES
 * ============================================================================ */

export async function listOrderNotes(
  env: SubscriptionEnv,
  orderId: string
): Promise<EngineResult<{ notes: SubscriptionOrderNote[] } | { error: string }>> {
  const res = await sbRest(
    env,
    `subscription_order_notes?order_id=eq.${encodeURIComponent(orderId)}&order=created_at.desc`
  );
  if (!res.ok) {
    return { statusCode: 500, body: { error: 'Failed to load internal order notes.' } };
  }
  const notes = (await readJsonSafe<SubscriptionOrderNote[]>(res)) || [];
  return { statusCode: 200, body: { notes } };
}

export async function addOrderNote(
  env: SubscriptionEnv,
  caller: SubscriptionCaller,
  orderId: string,
  noteText: string
): Promise<EngineResult<{ note: SubscriptionOrderNote } | { error: string }>> {
  const clean = String(noteText || '').trim();
  if (!clean || clean.length > 2000) {
    return { statusCode: 400, body: { error: 'Internal note must be between 1 and 2000 characters.' } };
  }

  const res = await sbRest(env, 'subscription_order_notes', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      order_id: orderId,
      admin_id: caller.uid,
      admin_email: caller.email || null,
      note_text: clean,
    }),
  });

  if (!res.ok) {
    return { statusCode: 500, body: { error: 'Failed to save internal note.' } };
  }
  const rows = (await readJsonSafe<SubscriptionOrderNote[]>(res)) || [];
  return { statusCode: 201, body: { note: rows[0] } };
}

export async function deleteOrderNote(
  env: SubscriptionEnv,
  noteId: string
): Promise<EngineResult<{ deleted: boolean } | { error: string }>> {
  const res = await sbRest(env, `subscription_order_notes?id=eq.${encodeURIComponent(noteId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    return { statusCode: 500, body: { error: 'Failed to delete internal note.' } };
  }
  return { statusCode: 200, body: { deleted: true } };
}

/* ============================================================================
 * PRIVATE ORDER CHAT & PRIVATE STORAGE ATTACHMENTS
 * ============================================================================ */

export async function listOrderMessages(
  env: SubscriptionEnv,
  caller: SubscriptionCaller,
  orderId: string
): Promise<EngineResult<{ order: SubscriptionOrder; messages: SubscriptionOrderMessage[] } | { error: string }>> {
  const check = await fetchAuthorizedOrder(env, caller, orderId);
  if (check.errorResult || !check.order) return check.errorResult!;
  const order = check.order;

  const [msgRes, attRes] = await Promise.all([
    sbRest(
      env,
      `subscription_order_messages?order_id=eq.${encodeURIComponent(order.id)}&order=created_at.asc`
    ),
    sbRest(
      env,
      `subscription_order_attachments?order_id=eq.${encodeURIComponent(order.id)}&order=created_at.asc`
    ),
  ]);

  if (!msgRes.ok) {
    return { statusCode: 500, body: { error: 'Failed to load chat messages.' } };
  }

  const nowMs = Date.now();
  const rawMessages = (await readJsonSafe<SubscriptionOrderMessage[]>(msgRes)) || [];
  const attachments = (await readJsonSafe<SubscriptionOrderAttachment[]>(attRes)) || [];

  const attMap = new Map<string, SubscriptionOrderAttachment[]>();
  for (const att of attachments) {
    const arr = attMap.get(att.message_id) || [];
    arr.push(att);
    attMap.set(att.message_id, arr);
  }

  // Filter out messages past retention window if retention_until is configured
  const messages = rawMessages
    .filter((m) => !m.retention_until || new Date(m.retention_until).getTime() > nowMs)
    .map((m) => ({
      ...m,
      attachments: attMap.get(m.id) || [],
    }));

  return { statusCode: 200, body: { order, messages } };
}

export async function uploadOrderAttachment(
  env: SubscriptionEnv,
  caller: SubscriptionCaller,
  orderId: string,
  bytes: Uint8Array,
  fileName: string,
  mimeType: string
): Promise<
  EngineResult<
    | {
        storageBucket: string;
        storagePath: string;
        fileName: string;
        mimeType: string;
        fileSize: number;
      }
    | { error: string }
  >
> {
  const check = await fetchAuthorizedOrder(env, caller, orderId);
  if (check.errorResult || !check.order) return check.errorResult!;
  const order = check.order;

  if (!bytes || bytes.byteLength === 0) {
    return { statusCode: 400, body: { error: 'Attachment file is empty.' } };
  }
  if (bytes.byteLength > MAX_ATTACHMENT_BYTES) {
    return { statusCode: 400, body: { error: 'Attachment must be under 10 MB.' } };
  }
  const cleanMime = (mimeType || 'application/octet-stream').toLowerCase().split(';')[0].trim();
  if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(cleanMime)) {
    return {
      statusCode: 400,
      body: { error: 'Unsupported file type. Allowed: PNG, JPEG, WebP, GIF, PDF, TXT, DOC, DOCX.' },
    };
  }

  const { baseUrl, key } = ensureConfig(env);
  const cleanName = sanitizeFileName(fileName);
  const storagePath = `${order.id}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${cleanName}`;

  const uploadRes = await fetch(
    `${baseUrl}/storage/v1/object/subscription-attachments/${encodeStoragePath(storagePath)}`,
    {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': cleanMime,
        'x-upsert': 'false',
      },
      body: bytes as BodyInit,
    }
  );

  if (!uploadRes.ok) {
    const err = await readJsonSafe<{ message?: string; error?: string }>(uploadRes);
    return {
      statusCode: 500,
      body: { error: err?.message || err?.error || 'Failed to upload attachment.' },
    };
  }

  return {
    statusCode: 201,
    body: {
      storageBucket: 'subscription-attachments',
      storagePath,
      fileName: cleanName,
      mimeType: cleanMime,
      fileSize: bytes.byteLength,
    },
  };
}

export async function sendOrderMessage(
  env: SubscriptionEnv,
  caller: SubscriptionCaller,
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
): Promise<EngineResult<{ message: SubscriptionOrderMessage } | { error: string }>> {
  const check = await fetchAuthorizedOrder(env, caller, orderId);
  if (check.errorResult || !check.order) return check.errorResult!;
  const order = check.order;

  const text = String(payload.messageText || '').trim();
  const att = payload.attachment || null;

  if (!text && !att) {
    return { statusCode: 400, body: { error: 'Please enter a message or attach a file.' } };
  }
  if (text.length > 4000) {
    return { statusCode: 400, body: { error: 'Message must be under 4000 characters.' } };
  }
  if (att) {
    if (!att.storagePath || !att.storagePath.startsWith(`${order.id}/`)) {
      return { statusCode: 403, body: { error: 'Invalid attachment reference for this order.' } };
    }
  }

  // Only verified admins may send as 'admin'; if an admin placed their own customer order and uses customer chat, allow customer role
  const senderRole: 'customer' | 'admin' =
    caller.isAdmin && payload.senderRolePreference !== 'customer' ? 'admin' : 'customer';

  if (senderRole === 'customer' && order.user_id !== caller.uid) {
    return { statusCode: 403, body: { error: 'Access denied.' } };
  }

  const settingsRes = await getSubscriptionContactSettings(env);
  const retentionDays = settingsRes.body.settings.chat_retention_days;
  const retentionUntil =
    retentionDays && retentionDays > 0
      ? new Date(Date.now() + retentionDays * 86400 * 1000).toISOString()
      : null;

  const messageId = globalThis.crypto.randomUUID();
  const senderName =
    senderRole === 'admin'
      ? caller.name || 'Vault Panel Support'
      : order.customer_name || caller.name || 'Customer';

  const msgRow = {
    id: messageId,
    order_id: order.id,
    sender_id: caller.uid,
    sender_role: senderRole,
    sender_name: senderName,
    message_text: text,
    has_attachment: Boolean(att),
    is_read_by_customer: senderRole === 'customer',
    is_read_by_admin: senderRole === 'admin',
    retention_until: retentionUntil,
  };

  const insertMsgRes = await sbRest(env, 'subscription_order_messages', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(msgRow),
  });

  if (!insertMsgRes.ok) {
    const err = await readJsonSafe<{ message?: string }>(insertMsgRes);
    return { statusCode: 500, body: { error: err?.message || 'Failed to send message.' } };
  }

  const savedMsg = ((await readJsonSafe<SubscriptionOrderMessage[]>(insertMsgRes)) || [])[0];
  let savedAttachments: SubscriptionOrderAttachment[] = [];

  if (att) {
    const attRow = {
      order_id: order.id,
      message_id: messageId,
      uploader_id: caller.uid,
      storage_bucket: 'subscription-attachments',
      storage_path: att.storagePath,
      file_name: sanitizeFileName(att.fileName),
      mime_type: att.mimeType,
      file_size: Number(att.fileSize) || 1,
    };
    const attRes = await sbRest(env, 'subscription_order_attachments', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(attRow),
    });
    if (attRes.ok) {
      savedAttachments = (await readJsonSafe<SubscriptionOrderAttachment[]>(attRes)) || [];
    }
  }

  const preview = text
    ? text.slice(0, 120)
    : att
    ? `Attachment: ${att.fileName}`
    : '';

  const orderUpdate: Record<string, unknown> = {
    last_message_at: new Date().toISOString(),
    last_message_preview: preview,
  };
  if (senderRole === 'admin') {
    orderUpdate.unread_customer_count = Number(order.unread_customer_count || 0) + 1;
  } else {
    orderUpdate.unread_admin_count = Number(order.unread_admin_count || 0) + 1;
  }

  await sbRest(env, `subscription_orders?id=eq.${encodeURIComponent(order.id)}`, {
    method: 'PATCH',
    body: JSON.stringify(orderUpdate),
  }).catch(() => {});

  return {
    statusCode: 201,
    body: {
      message: {
        ...(savedMsg || (msgRow as unknown as SubscriptionOrderMessage)),
        attachments: savedAttachments,
      },
    },
  };
}

export async function markOrderMessagesRead(
  env: SubscriptionEnv,
  caller: SubscriptionCaller,
  orderId: string,
  readerRolePreference?: 'customer' | 'admin'
): Promise<EngineResult<{ marked: boolean } | { error: string }>> {
  const check = await fetchAuthorizedOrder(env, caller, orderId);
  if (check.errorResult || !check.order) return check.errorResult!;
  const order = check.order;

  const readerRole: 'customer' | 'admin' =
    caller.isAdmin && readerRolePreference !== 'customer' ? 'admin' : 'customer';

  const nowIso = new Date().toISOString();

  if (readerRole === 'admin') {
    await Promise.all([
      sbRest(
        env,
        `subscription_order_messages?order_id=eq.${encodeURIComponent(order.id)}&is_read_by_admin=eq.false`,
        {
          method: 'PATCH',
          body: JSON.stringify({ is_read_by_admin: true, read_at: nowIso }),
        }
      ),
      sbRest(env, `subscription_orders?id=eq.${encodeURIComponent(order.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ unread_admin_count: 0 }),
      }),
    ]);
  } else {
    await Promise.all([
      sbRest(
        env,
        `subscription_order_messages?order_id=eq.${encodeURIComponent(order.id)}&is_read_by_customer=eq.false`,
        {
          method: 'PATCH',
          body: JSON.stringify({ is_read_by_customer: true, read_at: nowIso }),
        }
      ),
      sbRest(env, `subscription_orders?id=eq.${encodeURIComponent(order.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ unread_customer_count: 0 }),
      }),
    ]);
  }

  return { statusCode: 200, body: { marked: true } };
}

export async function getOrderAttachmentSignedUrl(
  env: SubscriptionEnv,
  caller: SubscriptionCaller,
  orderId: string,
  attachmentId: string
): Promise<EngineResult<{ url: string; fileName: string; mimeType: string } | { error: string }>> {
  const check = await fetchAuthorizedOrder(env, caller, orderId);
  if (check.errorResult || !check.order) return check.errorResult!;
  const order = check.order;

  const attRes = await sbRest(
    env,
    `subscription_order_attachments?id=eq.${encodeURIComponent(attachmentId)}&order_id=eq.${encodeURIComponent(order.id)}&limit=1`
  );
  if (!attRes.ok) {
    return { statusCode: 500, body: { error: 'Failed to look up attachment.' } };
  }

  const atts = (await readJsonSafe<SubscriptionOrderAttachment[]>(attRes)) || [];
  const att = atts[0];
  if (!att) {
    return { statusCode: 404, body: { error: 'Attachment not found.' } };
  }

  const { baseUrl, key } = ensureConfig(env);
  const signRes = await fetch(
    `${baseUrl}/storage/v1/object/sign/${att.storage_bucket}/${encodeStoragePath(att.storage_path)}`,
    {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ expiresIn: 300 }),
    }
  );

  if (!signRes.ok) {
    const err = await readJsonSafe<{ message?: string; error?: string }>(signRes);
    return {
      statusCode: 500,
      body: { error: err?.message || err?.error || 'Failed to generate secure attachment link.' },
    };
  }

  const signData = (await readJsonSafe<{ signedURL?: string; signedUrl?: string }>(signRes)) || {};
  const rawSigned = signData.signedURL || signData.signedUrl || '';
  if (!rawSigned) {
    return { statusCode: 500, body: { error: 'Signed URL was not returned by storage.' } };
  }

  const fullUrl = rawSigned.startsWith('http')
    ? rawSigned
    : `${baseUrl}/storage/v1${rawSigned.startsWith('/') ? '' : '/'}${rawSigned}`;

  return {
    statusCode: 200,
    body: {
      url: fullUrl,
      fileName: att.file_name,
      mimeType: att.mime_type,
    },
  };
}

export async function mintRealtimeToken(
  env: SubscriptionEnv,
  caller: SubscriptionCaller
): Promise<EngineResult<{ token: string | null; mode: 'realtime' | 'polling'; expiresIn?: number }>> {
  const secret = (env.supabaseJwtSecret || '').trim();
  if (!secret) {
    return {
      statusCode: 200,
      body: { token: null, mode: 'polling' },
    };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expiresIn = 3600;
  const header = stringToBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = stringToBase64Url(
    JSON.stringify({
      aud: 'authenticated',
      role: 'authenticated',
      sub: caller.uid,
      email: caller.email || '',
      app_role: caller.isAdmin ? caller.role || 'admin' : 'customer',
      iat: nowSec,
      exp: nowSec + expiresIn,
    })
  );

  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${header}.${payload}`)
  );

  const jwt = `${header}.${payload}.${bytesToBase64Url(new Uint8Array(signature))}`;
  return {
    statusCode: 200,
    body: { token: jwt, mode: 'realtime', expiresIn },
  };
}
