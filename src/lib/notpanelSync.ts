/**
 * Server-Side Full NotPanel Catalog Sync Engine
 * Pure TypeScript (no DOM/browser/Firebase-client dependencies).
 * Safe for Node.js (scripts & server.mjs) and Cloudflare Workers.
 */

import {
  calculateServicePricing,
  DEFAULT_USD_INR_RATE,
  MARKUP_PERCENT,
} from './pricingCore.ts';
import {
  buildServiceDescription,
  formatPlatformName,
} from './platformUtils.ts';

export interface SyncEnvironment {
  providerApiUrl: string;
  providerApiKey: string;
  supabaseUrl: string;
  supabaseKey: string;
  exchangeRateOverride?: number;
}

export interface NotPanelRawService {
  service: string | number;
  name?: string;
  canonical_name?: string;
  type?: string;
  category?: string;
  platform?: string;
  rate?: string | number;
  min?: string | number;
  max?: string | number;
  refill?: boolean;
  cancel?: boolean;
  dripfeed?: boolean;
  average_time_minutes?: number;
  availability?: string;
}

export interface SyncResult {
  success: boolean;
  totalFromProvider: number;
  totalSavedInDb: number;
  totalDisplayedOnWebsite: number;
  totalPlatformsDetected: number;
  totalSubCategoriesDetected: number;
  platformCounts: Record<string, number>;
  missingServicesCount: number;
  missingServiceIds: string[];
  missingCategories: string[];
  apiErrors: string[];
  syncStatus: 'healthy' | 'warning' | 'error';
  lastSyncedAt: string;
  exchangeRateUsed: number;
}

async function supabaseFetch(
  supabaseUrl: string,
  supabaseKey: string,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  const base = supabaseUrl.replace(/\/+$/, '');
  return fetch(`${base}/rest/v1${path}`, {
    ...init,
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
}

async function fetchExistingServicesMap(
  supabaseUrl: string,
  supabaseKey: string
): Promise<
  Map<
    string,
    {
      description?: string;
      approved?: boolean;
      active?: boolean;
      created_at?: string;
    }
  >
> {
  const existing = new Map<
    string,
    {
      description?: string;
      approved?: boolean;
      active?: boolean;
      created_at?: string;
    }
  >();

  let offset = 0;
  const pageSize = 1000;
  let totalCount: number | null = null;

  while (totalCount === null || offset < totalCount) {
    const res = await supabaseFetch(
      supabaseUrl,
      supabaseKey,
      '/services?select=id,description,approved,active,created_at&order=id.asc',
      {
        headers: {
          Range: `${offset}-${offset + pageSize - 1}`,
          Prefer: 'count=exact',
        },
      }
    );

    if (!res.ok) break;
    const contentRange = res.headers.get('content-range') || '';
    const match = contentRange.match(/\/(\d+)$/);
    if (match) {
      totalCount = Number(match[1]);
    }

    const rows = (await res.json()) as Array<{
      id: string;
      description?: string;
      approved?: boolean;
      active?: boolean;
      created_at?: string;
    }>;

    if (!Array.isArray(rows) || rows.length === 0) break;
    for (const r of rows) {
      existing.set(r.id, {
        description: r.description,
        approved: r.approved,
        active: r.active,
        created_at: r.created_at,
      });
    }

    if (rows.length < pageSize) break;
    offset += pageSize;
  }

  return existing;
}

/**
 * Synchronize ALL services from NotPanel API into Supabase `services` & `admin_settings`.
 * Preserves existing service IDs, manual services, and custom descriptions/flags.
 */
export async function syncFullNotPanelCatalog(
  env: SyncEnvironment
): Promise<SyncResult> {
  const nowIso = new Date().toISOString();
  const apiErrors: string[] = [];

  if (!env.providerApiKey) {
    throw new Error('PROVIDER_API_KEY is not configured on the server.');
  }
  if (!env.supabaseUrl || !env.supabaseKey) {
    throw new Error('Supabase credentials are not configured on the server.');
  }

  // 1. Read active exchange rate from Supabase admin_settings ('pricing')
  let exchangeRate = Number(env.exchangeRateOverride) || 0;
  let existingPricingValue: Record<string, any> = {};
  if (exchangeRate <= 0) {
    try {
      const pRes = await supabaseFetch(
        env.supabaseUrl,
        env.supabaseKey,
        '/admin_settings?key=eq.pricing&select=value'
      );
      if (pRes.ok) {
        const pRows = (await pRes.json()) as Array<{ value?: Record<string, any> }>;
        if (pRows[0]?.value) {
          existingPricingValue = pRows[0].value;
          const r = Number(pRows[0].value.usdInrRate);
          if (r > 0) exchangeRate = r;
        }
      }
    } catch (err: any) {
      apiErrors.push(`Pricing config read warning: ${err.message}`);
    }
  }
  if (exchangeRate <= 0) exchangeRate = DEFAULT_USD_INR_RATE;

  // 2. Fetch ALL services from NotPanel API
  const apiUrl = env.providerApiUrl || 'https://notpanel.com/api/v3';
  const npRes = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      key: env.providerApiKey,
      action: 'services',
    }).toString(),
  });

  if (!npRes.ok) {
    throw new Error(`NotPanel API HTTP ${npRes.status}: ${npRes.statusText}`);
  }

  const rawData = (await npRes.json()) as NotPanelRawService[] | { error?: string };
  if (!Array.isArray(rawData)) {
    throw new Error(
      (rawData as { error?: string })?.error ||
        'NotPanel API returned a non-array response.'
    );
  }

  // 3. Fetch existing DB services to preserve IDs, descriptions, and flags
  const existingMap = await fetchExistingServicesMap(env.supabaseUrl, env.supabaseKey);

  // 4. Transform all provider services using centralized 25% markup pricing
  const upsertRows: Array<Record<string, any>> = [];
  const serviceMetaMap: Record<
    string,
    [number, string, string, number, number, number, number]
  > = {};
  const platformCounts: Record<string, number> = {};
  const subCategoriesSet = new Set<string>();
  const providerServiceIds = new Set<string>();

  for (const s of rawData) {
    const extId = String(s.service || '').trim();
    if (!extId) continue;

    const rateUSD = Number(s.rate);
    if (!Number.isFinite(rateUSD) || rateUSD < 0) continue;

    const id = `notpanel-${extId}`;
    providerServiceIds.add(id);

    const platformSlug = (s.platform || '').trim().toLowerCase() || 'other';
    const platformDisplay = formatPlatformName(platformSlug, s.category);
    const subCategory = (s.category || 'General').trim();

    platformCounts[platformDisplay] = (platformCounts[platformDisplay] || 0) + 1;
    subCategoriesSet.add(`${platformDisplay}::${subCategory}`);

    const pricing = calculateServicePricing(rateUSD, exchangeRate);
    const rawMin = parseInt(String(s.min ?? '1'), 10);
    const rawMax = parseInt(String(s.max ?? '100000'), 10);
    const minQty = Number.isFinite(rawMin) && rawMin >= 1 ? rawMin : 1;
    const maxQty =
      Number.isFinite(rawMax) && rawMax >= minQty
        ? Math.min(2147483647, rawMax)
        : Math.max(minQty, 100000);

    const existing = existingMap.get(id);
    const description =
      existing?.description && existing.description.trim().length > 0
        ? existing.description
        : buildServiceDescription(s);

    upsertRows.push({
      id,
      name: (s.name || s.canonical_name || `Service #${extId}`).trim(),
      category: platformDisplay,
      description,
      price_per_1000: pricing.sellingPricePer1000INR,
      min_quantity: minQty,
      max_quantity: maxQty,
      approved: existing?.approved !== undefined ? existing.approved : true,
      active: existing?.active !== undefined ? existing.active : true,
      updated_at: nowIso,
      created_at: existing?.created_at || nowIso,
    });

    serviceMetaMap[extId] = [
      rateUSD,
      subCategory,
      platformSlug,
      s.refill ? 1 : 0,
      s.cancel ? 1 : 0,
      s.dripfeed ? 1 : 0,
      Number(s.average_time_minutes || 0),
    ];
  }

  // 5. Upsert in chunks of 500 rows into Supabase `public.services`
  const CHUNK_SIZE = 500;
  for (let i = 0; i < upsertRows.length; i += CHUNK_SIZE) {
    const chunk = upsertRows.slice(i, i + CHUNK_SIZE);
    const upRes = await supabaseFetch(
      env.supabaseUrl,
      env.supabaseKey,
      '/services?on_conflict=id',
      {
        method: 'POST',
        headers: {
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(chunk),
      }
    );
    if (!upRes.ok) {
      const errText = await upRes.text().catch(() => upRes.statusText);
      apiErrors.push(`Chunk ${i}-${i + chunk.length} upsert error: ${errText}`);
    }
  }

  // 6. Save compact service metadata & verify DB counts
  const metaRes = await supabaseFetch(
    env.supabaseUrl,
    env.supabaseKey,
    '/admin_settings?on_conflict=key',
    {
      method: 'POST',
      headers: {
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        key: 'notpanel_service_meta',
        value: serviceMetaMap,
        updated_at: nowIso,
      }),
    }
  );
  if (!metaRes.ok) {
    const errText = await metaRes.text().catch(() => metaRes.statusText);
    apiErrors.push(`Service meta save warning: ${errText}`);
  }

  // Verify post-sync DB counts and detect any missing records
  const afterMap = await fetchExistingServicesMap(env.supabaseUrl, env.supabaseKey);
  let totalDisplayedOnWebsite = 0;
  afterMap.forEach((v) => {
    if (v.approved && v.active) totalDisplayedOnWebsite++;
  });

  const missingServiceIds: string[] = [];
  const missingCatSet = new Set<string>();
  for (const row of upsertRows) {
    if (!afterMap.has(row.id)) {
      missingServiceIds.push(row.id);
      missingCatSet.add(row.category);
    }
  }

  const diagnostics: SyncResult = {
    success: apiErrors.length === 0 && missingServiceIds.length === 0,
    totalFromProvider: rawData.length,
    totalSavedInDb: afterMap.size,
    totalDisplayedOnWebsite,
    totalPlatformsDetected: Object.keys(platformCounts).length,
    totalSubCategoriesDetected: subCategoriesSet.size,
    platformCounts,
    missingServicesCount: missingServiceIds.length,
    missingServiceIds: missingServiceIds.slice(0, 50),
    missingCategories: Array.from(missingCatSet),
    apiErrors,
    syncStatus:
      apiErrors.length > 0
        ? missingServiceIds.length > 0
          ? 'error'
          : 'warning'
        : 'healthy',
    lastSyncedAt: nowIso,
    exchangeRateUsed: exchangeRate,
  };

  // Persist diagnostics and updated pricing timestamp
  await Promise.all([
    supabaseFetch(env.supabaseUrl, env.supabaseKey, '/admin_settings?on_conflict=key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        key: 'notpanel_sync_diagnostics',
        value: diagnostics,
        updated_at: nowIso,
      }),
    }),
    supabaseFetch(env.supabaseUrl, env.supabaseKey, '/admin_settings?on_conflict=key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        key: 'pricing',
        value: {
          ...existingPricingValue,
          usdInrRate: exchangeRate,
          markupPercent: MARKUP_PERCENT,
          lastSyncedAt: nowIso,
        },
        updated_at: nowIso,
      }),
    }),
  ]);

  return diagnostics;
}
