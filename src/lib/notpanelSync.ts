/**
 * Server-Side Multi-Provider SMM Catalog Sync Engine
 * Supports NotPanel (USD), PrimeSMM (INR), and SMMVault (INR).
 * Pure TypeScript (no DOM/browser/Firebase-client dependencies).
 * Safe for Node.js (scripts & server.mjs) and Cloudflare Workers.
 */

import {
  calculateServicePricing,
  calculateServicePricingFromINR,
  DEFAULT_USD_INR_RATE,
  MARKUP_PERCENT,
  SERVER2_MARKUP_PERCENT,
  SERVER3_MARKUP_PERCENT,
} from './pricingCore.ts';
import {
  buildServiceDescription,
  detectPlatformSlugFromText,
  formatPlatformName,
} from './platformUtils.ts';

export type SyncProviderKey = 'notpanel' | 'primesmm' | 'smmvault';

export interface SyncEnvironment {
  providerApiUrl: string;
  providerApiKey: string;
  supabaseUrl: string;
  supabaseKey: string;
  exchangeRateOverride?: number;
  providerKey?: SyncProviderKey;
  providerCurrency?: 'USD' | 'INR';
}

export interface MultiSyncEnvironment {
  providerApiUrl?: string;
  providerApiKey?: string;
  provider2ApiUrl?: string;
  provider2ApiKey?: string;
  provider3ApiUrl?: string;
  provider3ApiKey?: string;
  supabaseUrl: string;
  supabaseKey: string;
  exchangeRateOverride?: number;
  onlyProvider?: SyncProviderKey;
}

export interface NotPanelRawService {
  service: string | number;
  name?: string;
  canonical_name?: string;
  type?: string;
  category?: string | null;
  platform?: string;
  desc?: string | null;
  description?: string | null;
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

const PROVIDER_METADATA: Record<
  SyncProviderKey,
  {
    dbId: string;
    displayName: string;
    defaultUrl: string;
    idPrefix: string;
    metaSettingKey: string;
    defaultCurrency: 'USD' | 'INR';
    markupPercent: number;
  }
> = {
  notpanel: {
    dbId: 'prov_notpanel_v3',
    displayName: 'NotPanel',
    defaultUrl: 'https://notpanel.com/api/v3',
    idPrefix: 'notpanel-',
    metaSettingKey: 'notpanel_service_meta',
    defaultCurrency: 'USD',
    markupPercent: MARKUP_PERCENT,
  },
  primesmm: {
    dbId: 'prov_primesmm_v2',
    displayName: 'PrimeSMM',
    defaultUrl: 'https://primesmm.org/api/v2',
    idPrefix: 'primesmm-',
    metaSettingKey: 'primesmm_service_meta',
    defaultCurrency: 'INR',
    markupPercent: SERVER2_MARKUP_PERCENT,
  },
  smmvault: {
    dbId: 'prov_smmvault_v2',
    displayName: 'SMMVault',
    defaultUrl: 'https://smmvault.in/api/v2',
    idPrefix: 'smmvault-',
    metaSettingKey: 'smmvault_service_meta',
    defaultCurrency: 'INR',
    markupPercent: SERVER3_MARKUP_PERCENT,
  },
};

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
      category?: string;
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
      category?: string;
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
      '/services?select=id,category,description,approved,active,created_at&order=id.asc',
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
      category?: string;
      description?: string;
      approved?: boolean;
      active?: boolean;
      created_at?: string;
    }>;

    if (!Array.isArray(rows) || rows.length === 0) break;
    for (const r of rows) {
      existing.set(r.id, {
        category: r.category,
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

async function ensureProviderInSupabase(
  supabaseUrl: string,
  supabaseKey: string,
  providerKey: SyncProviderKey,
  apiUrl: string,
  nowIso: string
): Promise<boolean> {
  const meta = PROVIDER_METADATA[providerKey];
  try {
    const res = await supabaseFetch(
      supabaseUrl,
      supabaseKey,
      '/api_providers?on_conflict=id',
      {
        method: 'POST',
        headers: {
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          id: meta.dbId,
          name: meta.displayName,
          api_url: apiUrl,
          api_credentials_ref: 'Configured & Encrypted (Server-Side Secret)',
          status: 'active',
          connection_status: 'connected',
          last_checked: nowIso,
          error_message: null,
          updated_at: nowIso,
        }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

async function detectProviderCurrency(
  apiUrl: string,
  apiKey: string,
  fallback: 'USD' | 'INR'
): Promise<'USD' | 'INR'> {
  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        key: apiKey,
        action: 'balance',
      }).toString(),
    });
    if (!res.ok) return fallback;
    const data = (await res.json()) as { currency?: string };
    const cur = String(data?.currency || '').trim().toUpperCase();
    if (cur === 'INR' || cur === 'USD') return cur;
  } catch {
    // ignore and use fallback
  }
  return fallback;
}

/**
 * Synchronize ALL services from a single upstream SMM provider into Supabase `services` & `admin_settings`.
 * Preserves existing service IDs, manual services, and custom descriptions/flags.
 */
export async function syncProviderCatalog(
  env: SyncEnvironment,
  options: { skipGlobalDiagnostics?: boolean } = {}
): Promise<SyncResult> {
  const providerKey: SyncProviderKey = env.providerKey || 'notpanel';
  const meta = PROVIDER_METADATA[providerKey];
  const nowIso = new Date().toISOString();
  const apiErrors: string[] = [];

  if (!env.providerApiKey) {
    throw new Error(
      `${meta.displayName} API key is not configured on the server.`
    );
  }
  if (!env.supabaseUrl || !env.supabaseKey) {
    throw new Error('Supabase credentials are not configured on the server.');
  }

  const apiUrl = env.providerApiUrl || meta.defaultUrl;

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

  // 2. Ensure provider row exists in public.api_providers & detect billing currency
  const [providerPersisted, detectedCurrency] = await Promise.all([
    ensureProviderInSupabase(env.supabaseUrl, env.supabaseKey, providerKey, apiUrl, nowIso),
    env.providerCurrency
      ? Promise.resolve(env.providerCurrency)
      : detectProviderCurrency(apiUrl, env.providerApiKey, meta.defaultCurrency),
  ]);

  // 3. Fetch ALL services from upstream API
  const npRes = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      key: env.providerApiKey,
      action: 'services',
    }).toString(),
  });

  if (!npRes.ok) {
    throw new Error(`${meta.displayName} API HTTP ${npRes.status}: ${npRes.statusText}`);
  }

  const rawData = (await npRes.json()) as NotPanelRawService[] | { error?: string };
  if (!Array.isArray(rawData)) {
    throw new Error(
      (rawData as { error?: string })?.error ||
        `${meta.displayName} API returned a non-array response.`
    );
  }

  // 4. Fetch existing DB services to preserve IDs, descriptions, and flags
  const existingMap = await fetchExistingServicesMap(env.supabaseUrl, env.supabaseKey);

  // 5. Transform all provider services using centralized 25% markup pricing
  const upsertRows: Array<Record<string, any>> = [];
  const serviceMetaMap: Record<
    string,
    [number, string, string, number, number, number, number]
  > = {};
  const platformCounts: Record<string, number> = {};
  const subCategoriesSet = new Set<string>();

  for (const s of rawData) {
    const extId = String(s.service || '').trim();
    if (!extId) continue;

    const rawRate = Number(s.rate);
    if (!Number.isFinite(rawRate) || rawRate < 0) continue;

    const id = `${meta.idPrefix}${extId}`;

    const rawPlatform = (s.platform || '').trim().toLowerCase();
    const platformSlug = rawPlatform || detectPlatformSlugFromText(s.category, s.name);
    const platformDisplay = formatPlatformName(platformSlug, s.category || undefined);
    const subCategory = (s.category || platformDisplay || 'General').trim();

    platformCounts[platformDisplay] = (platformCounts[platformDisplay] || 0) + 1;
    subCategoriesSet.add(`${platformDisplay}::${subCategory}`);

    const pricing =
      detectedCurrency === 'INR'
        ? calculateServicePricingFromINR(rawRate, meta.markupPercent)
        : calculateServicePricing(rawRate, exchangeRate);

    const rawMin = parseInt(String(s.min ?? '1').replace(/[^\d]/g, ''), 10);
    const rawMax = parseInt(String(s.max ?? '100000').replace(/[^\d]/g, ''), 10);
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

    const row: Record<string, any> = {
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
    };
    if (providerPersisted) {
      row.provider_id = meta.dbId;
    }

    upsertRows.push(row);

    serviceMetaMap[extId] = [
      rawRate,
      subCategory,
      platformSlug,
      s.refill ? 1 : 0,
      s.cancel ? 1 : 0,
      s.dripfeed ? 1 : 0,
      Number(s.average_time_minutes || 0),
    ];
  }

  // 6. Upsert in chunks of 500 rows into Supabase `public.services`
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
      apiErrors.push(`${meta.displayName} chunk ${i}-${i + chunk.length} upsert error: ${errText}`);
    }
  }

  // 7. Save compact service metadata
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
        key: meta.metaSettingKey,
        value: serviceMetaMap,
        updated_at: nowIso,
      }),
    }
  );
  if (!metaRes.ok) {
    const errText = await metaRes.text().catch(() => metaRes.statusText);
    apiErrors.push(`${meta.displayName} meta save warning: ${errText}`);
  }

  // 8. Verify post-sync DB counts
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

  if (!options.skipGlobalDiagnostics) {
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
  }

  return diagnostics;
}

/**
 * Synchronize ALL services from NotPanel API into Supabase `services` & `admin_settings`.
 * Preserves backwards compatibility with existing callers.
 */
export async function syncFullNotPanelCatalog(
  env: SyncEnvironment
): Promise<SyncResult> {
  return syncProviderCatalog({ ...env, providerKey: env.providerKey || 'notpanel' });
}

/**
 * Synchronize all configured upstream API providers (NotPanel + PrimeSMM + SMMVault).
 */
export async function syncAllProviderCatalogs(
  env: MultiSyncEnvironment
): Promise<SyncResult> {
  const nowIso = new Date().toISOString();
  const tasks: Array<{ key: SyncProviderKey; promise: Promise<SyncResult> }> = [];

  if ((!env.onlyProvider || env.onlyProvider === 'notpanel') && env.providerApiKey) {
    tasks.push({
      key: 'notpanel',
      promise: syncProviderCatalog(
        {
          providerKey: 'notpanel',
          providerApiUrl: env.providerApiUrl || PROVIDER_METADATA.notpanel.defaultUrl,
          providerApiKey: env.providerApiKey,
          supabaseUrl: env.supabaseUrl,
          supabaseKey: env.supabaseKey,
          exchangeRateOverride: env.exchangeRateOverride,
          providerCurrency: 'USD',
        },
        { skipGlobalDiagnostics: true }
      ),
    });
  }

  if ((!env.onlyProvider || env.onlyProvider === 'primesmm') && env.provider2ApiKey) {
    tasks.push({
      key: 'primesmm',
      promise: syncProviderCatalog(
        {
          providerKey: 'primesmm',
          providerApiUrl: env.provider2ApiUrl || PROVIDER_METADATA.primesmm.defaultUrl,
          providerApiKey: env.provider2ApiKey,
          supabaseUrl: env.supabaseUrl,
          supabaseKey: env.supabaseKey,
          exchangeRateOverride: env.exchangeRateOverride,
          providerCurrency: 'INR',
        },
        { skipGlobalDiagnostics: true }
      ),
    });
  }

  if ((!env.onlyProvider || env.onlyProvider === 'smmvault') && env.provider3ApiKey) {
    tasks.push({
      key: 'smmvault',
      promise: syncProviderCatalog(
        {
          providerKey: 'smmvault',
          providerApiUrl: env.provider3ApiUrl || PROVIDER_METADATA.smmvault.defaultUrl,
          providerApiKey: env.provider3ApiKey,
          supabaseUrl: env.supabaseUrl,
          supabaseKey: env.supabaseKey,
          exchangeRateOverride: env.exchangeRateOverride,
          providerCurrency: 'INR',
        },
        { skipGlobalDiagnostics: true }
      ),
    });
  }

  if (tasks.length === 0) {
    throw new Error('No upstream provider API key is configured on the server.');
  }

  const settled = await Promise.allSettled(tasks.map((t) => t.promise));
  const combinedPlatformCounts: Record<string, number> = {};
  const combinedErrors: string[] = [];
  const combinedMissingIds: string[] = [];
  const combinedMissingCats = new Set<string>();

  let totalFromProvider = 0;
  let totalSubCategoriesDetected = 0;
  let totalSavedInDb = 0;
  let totalDisplayedOnWebsite = 0;
  let exchangeRateUsed = env.exchangeRateOverride || DEFAULT_USD_INR_RATE;

  settled.forEach((res, idx) => {
    const key = tasks[idx].key;
    if (res.status === 'fulfilled') {
      const r = res.value;
      totalFromProvider += r.totalFromProvider;
      totalSubCategoriesDetected += r.totalSubCategoriesDetected;
      totalSavedInDb = Math.max(totalSavedInDb, r.totalSavedInDb);
      totalDisplayedOnWebsite = Math.max(totalDisplayedOnWebsite, r.totalDisplayedOnWebsite);
      exchangeRateUsed = r.exchangeRateUsed;
      for (const [plat, count] of Object.entries(r.platformCounts)) {
        combinedPlatformCounts[plat] = (combinedPlatformCounts[plat] || 0) + count;
      }
      combinedErrors.push(...r.apiErrors);
      combinedMissingIds.push(...r.missingServiceIds);
      r.missingCategories.forEach((c) => combinedMissingCats.add(c));
    } else {
      combinedErrors.push(`${PROVIDER_METADATA[key].displayName}: ${res.reason?.message || 'Sync failed'}`);
    }
  });

  // Refresh authoritative total DB counts after all providers complete
  const afterMap = await fetchExistingServicesMap(env.supabaseUrl, env.supabaseKey);
  if (afterMap.size > 0) {
    totalSavedInDb = afterMap.size;
    let activeCount = 0;
    const allPlatforms = new Set<string>();
    afterMap.forEach((v) => {
      if (v.approved && v.active) activeCount++;
      if (v.category) allPlatforms.add(v.category);
    });
    totalDisplayedOnWebsite = activeCount;
    if (Object.keys(combinedPlatformCounts).length === 0) {
      allPlatforms.forEach((p) => {
        combinedPlatformCounts[p] = 0;
      });
    }
  }

  const diagnostics: SyncResult = {
    success: combinedErrors.length === 0 && combinedMissingIds.length === 0,
    totalFromProvider,
    totalSavedInDb,
    totalDisplayedOnWebsite,
    totalPlatformsDetected: Object.keys(combinedPlatformCounts).length,
    totalSubCategoriesDetected,
    platformCounts: combinedPlatformCounts,
    missingServicesCount: combinedMissingIds.length,
    missingServiceIds: combinedMissingIds.slice(0, 50),
    missingCategories: Array.from(combinedMissingCats),
    apiErrors: combinedErrors,
    syncStatus:
      combinedErrors.length > 0
        ? combinedMissingIds.length > 0
          ? 'error'
          : 'warning'
        : 'healthy',
    lastSyncedAt: nowIso,
    exchangeRateUsed,
  };

  await supabaseFetch(env.supabaseUrl, env.supabaseKey, '/admin_settings?on_conflict=key', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      key: 'notpanel_sync_diagnostics',
      value: diagnostics,
      updated_at: nowIso,
    }),
  });

  return diagnostics;
}
