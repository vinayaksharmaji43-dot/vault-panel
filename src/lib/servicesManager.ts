import { collection, query, where, getDocs, doc, writeBatch, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { supabase } from './supabase';
import {
  calculateServicePricing,
  getPricingConfig,
  DEFAULT_USD_INR_RATE,
  ceilTo2Decimals,
  MARKUP_PERCENT,
} from './pricing';
import type { ServiceDoc } from '../types/dashboard';

/**
 * Raw Verified NotPanel v3 Service Definitions with real USD rates per 1,000 units
 * Endpoint: https://notpanel.com/api/v3
 */
export const RAW_NOTPANEL_CORE_SERVICES = [
  // Telegram Services
  {
    id: 'notpanel-2828',
    externalServiceId: '2828',
    name: 'Telegram Post Views — Public Channels',
    category: 'Telegram',
    description: 'Instant high-speed post views for public Telegram channels. Real algorithmic delivery.',
    rateUSD: 0.06,
    minQuantity: 10,
    maxQuantity: 100000,
  },
  {
    id: 'notpanel-2817',
    externalServiceId: '2817',
    name: 'Telegram Post Views — Best⚡️',
    category: 'Telegram',
    description: 'Ultra-fast delivery Telegram views with instant server activation for latest messages.',
    rateUSD: 0.04,
    minQuantity: 10,
    maxQuantity: 10000,
  },
  {
    id: 'notpanel-2829',
    externalServiceId: '2829',
    name: 'Telegram Custom Emoji Reactions — Best⚡️',
    category: 'Telegram',
    description: 'Positive multi-emoji reactions (👍, ❤️, 🔥, 🎉) to boost channel engagement.',
    rateUSD: 0.10,
    minQuantity: 10,
    maxQuantity: 10000,
  },

  // Instagram Services
  {
    id: 'notpanel-31890',
    externalServiceId: '31890',
    name: 'Instagram Reel Views — Instant Start',
    category: 'Instagram',
    description: 'Instant start reel impressions and video views to trigger the Instagram Explore feed.',
    rateUSD: 0.12,
    minQuantity: 100,
    maxQuantity: 100000000,
  },
  {
    id: 'notpanel-21254',
    externalServiceId: '21254',
    name: 'Instagram Likes — HQ Worldwide',
    category: 'Instagram',
    description: 'High-quality permanent post and reel likes from active worldwide profiles.',
    rateUSD: 0.90,
    minQuantity: 10,
    maxQuantity: 500000,
  },
  {
    id: 'notpanel-31918',
    externalServiceId: '31918',
    name: 'Instagram Shares — Instant Fast',
    category: 'Instagram',
    description: 'Superfast Instagram post and reel shares to boost organic ranking.',
    rateUSD: 0.006,
    minQuantity: 100,
    maxQuantity: 1000000,
  },

  // YouTube Services
  {
    id: 'notpanel-42380',
    externalServiceId: '42380',
    name: 'YouTube Shorts Likes — Very Fast',
    category: 'YouTube',
    description: 'Instant likes for YouTube Shorts with high retention to rank in the Shorts feed.',
    rateUSD: 1.43,
    minQuantity: 20,
    maxQuantity: 5000,
  },
  {
    id: 'notpanel-42547',
    externalServiceId: '42547',
    name: 'YouTube Subscribers — Rapid Growth',
    category: 'YouTube',
    description: 'Steady, non-drop channel subscribers to reach YouTube partner monetization milestones.',
    rateUSD: 0.13,
    minQuantity: 100,
    maxQuantity: 100000,
  },
  {
    id: 'notpanel-37341',
    externalServiceId: '37341',
    name: 'YouTube Likes — Economy · HQ · Non Drop',
    category: 'YouTube',
    description: 'High-quality organic video likes with natural distribution and permanent retention.',
    rateUSD: 1.37,
    minQuantity: 10,
    maxQuantity: 100000,
  },

  // Facebook Services
  {
    id: 'notpanel-37576',
    externalServiceId: '37576',
    name: 'Facebook Reel Views — HQ · Economy',
    category: 'Facebook',
    description: 'High-speed views for public Facebook reels and videos with instant start.',
    rateUSD: 0.06,
    minQuantity: 100,
    maxQuantity: 50000000,
  },
  {
    id: 'notpanel-32118',
    externalServiceId: '32118',
    name: 'Facebook Post Likes — Worldwide',
    category: 'Facebook',
    description: 'Worldwide profile post and photo likes with natural speed and high retention.',
    rateUSD: 0.31,
    minQuantity: 10,
    maxQuantity: 100000,
  },

  // TikTok Services
  {
    id: 'notpanel-36886',
    externalServiceId: '36886',
    name: 'TikTok Video Views — Non Drop',
    category: 'TikTok',
    description: 'Non-drop TikTok views to boost FYP (For You Page) algorithmic discovery.',
    rateUSD: 0.15,
    minQuantity: 100,
    maxQuantity: 50000,
  },
  {
    id: 'notpanel-36879',
    externalServiceId: '36879',
    name: 'TikTok Video Views — HQ Fast',
    category: 'TikTok',
    description: 'Ultra-high-speed instant TikTok video views for high-volume viral campaigns.',
    rateUSD: 0.02,
    minQuantity: 100,
    maxQuantity: 100000000,
  },
];

/**
 * Generate localized and calibrated Core Services using centralized pricing rules
 */
export function buildCoreServicesList(exchangeRate = DEFAULT_USD_INR_RATE): ServiceDoc[] {
  return RAW_NOTPANEL_CORE_SERVICES.map((raw) => {
    const pricing = calculateServicePricing(raw.rateUSD, exchangeRate);
    return {
      id: raw.id,
      name: raw.name,
      category: raw.category,
      description: raw.description,
      minQuantity: raw.minQuantity,
      maxQuantity: raw.maxQuantity,
      approved: true,
      active: true,
      providerId: 'prov_notpanel_v3',
      externalServiceId: raw.externalServiceId,
      providerRateUSD: raw.rateUSD,
      providerCost: pricing.providerCostPer1000INR,
      pricePer1000: pricing.sellingPricePer1000INR,
      markupPercent: MARKUP_PERCENT,
      lastRateSyncAt: new Date().toISOString(),
    };
  });
}

export const NOTPANEL_CORE_SERVICES: ServiceDoc[] = buildCoreServicesList(DEFAULT_USD_INR_RATE);

/**
 * Lookup table of known NotPanel services by externalServiceId or ID
 */
export const NOTPANEL_CORE_MAP = new Map(
  RAW_NOTPANEL_CORE_SERVICES.map((s) => [s.externalServiceId, s])
);

const SERVICES_CACHE_TTL_MS = 2 * 60 * 1000;
const SERVICES_FETCH_TIMEOUT_MS = 1800;

let cachedApprovedServices: ServiceDoc[] | null = null;
let lastServicesFetchTime = 0;
let inFlightServicesPromise: Promise<ServiceDoc[]> | null = null;

export function getCachedApprovedServices(): ServiceDoc[] | null {
  if (cachedApprovedServices && Date.now() - lastServicesFetchTime < SERVICES_CACHE_TTL_MS) {
    return cachedApprovedServices;
  }
  return null;
}

export function clearServicesCache(): void {
  cachedApprovedServices = null;
  lastServicesFetchTime = 0;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('Service fetch timeout')), ms)
    ),
  ]);
}

function normalizeServicePricing(
  raw: {
    id: string;
    name?: string;
    category?: string;
    description?: string;
    pricePer1000?: number;
    minQuantity?: number;
    maxQuantity?: number;
    providerId?: string;
    providerCost?: number;
    providerRateUSD?: number;
    externalServiceId?: string;
  },
  exchangeRate: number
): ServiceDoc {
  const extId = raw.externalServiceId || '';
  const coreItem = extId ? NOTPANEL_CORE_MAP.get(extId) : null;
  const rateUSD = Number(raw.providerRateUSD || coreItem?.rateUSD || 0);

  let providerCost = Number(raw.providerCost || 0);
  let sellingPrice = Number(raw.pricePer1000 || 0);

  if (rateUSD > 0) {
    const pricing = calculateServicePricing(rateUSD, exchangeRate);
    providerCost = pricing.providerCostPer1000INR;
    sellingPrice = pricing.sellingPricePer1000INR;
  } else if (providerCost > 0) {
    sellingPrice = ceilTo2Decimals(providerCost * 1.25);
  }

  return {
    id: raw.id,
    name: raw.name || 'Service',
    category: raw.category || 'General',
    description: raw.description || '',
    pricePer1000: sellingPrice,
    minQuantity: Number(raw.minQuantity || 1),
    maxQuantity: Number(raw.maxQuantity || 100000),
    approved: true,
    active: true,
    providerId: raw.providerId || 'prov_notpanel_v3',
    providerCost,
    providerRateUSD: rateUSD > 0 ? rateUSD : undefined,
    externalServiceId: extId,
    markupPercent: MARKUP_PERCENT,
  };
}

/**
 * Fetch approved and active services with parallel lookup, fast timeout, and caching.
 * (Supabase || Firestore -> Core Services fallback)
 */
export async function fetchApprovedServices(): Promise<ServiceDoc[]> {
  const now = Date.now();
  if (cachedApprovedServices && now - lastServicesFetchTime < SERVICES_CACHE_TTL_MS) {
    return cachedApprovedServices;
  }

  if (inFlightServicesPromise) {
    return inFlightServicesPromise;
  }

  inFlightServicesPromise = (async () => {
    try {
      const configPromise = getPricingConfig().catch(() => ({
        usdInrRate: DEFAULT_USD_INR_RATE,
        markupPercent: MARKUP_PERCENT,
      }));

      const supabasePromise = withTimeout(
        Promise.resolve(
          supabase
            .from('services')
            .select('*')
            .eq('approved', true)
            .eq('active', true)
        ).then(({ data, error }) => {
          if (error || !Array.isArray(data) || data.length === 0) {
            throw new Error('No Supabase services');
          }
          return { source: 'supabase' as const, rows: data };
        }),
        SERVICES_FETCH_TIMEOUT_MS
      );

      const firestorePromise = withTimeout(
        getDocs(
          query(
            collection(db, 'services'),
            where('approved', '==', true),
            where('active', '==', true)
          )
        ).then((snap) => {
          if (snap.empty) {
            throw new Error('No Firestore services');
          }
          return { source: 'firestore' as const, docs: snap.docs };
        }),
        SERVICES_FETCH_TIMEOUT_MS
      );

      const [config, fastest] = await Promise.all([
        configPromise,
        Promise.any([supabasePromise, firestorePromise]).catch(() => null),
      ]);

      const exchangeRate = config.usdInrRate || DEFAULT_USD_INR_RATE;

      let result: ServiceDoc[];
      if (fastest?.source === 'supabase') {
        result = fastest.rows.map((d: any) =>
          normalizeServicePricing(
            {
              id: d.id,
              name: d.name,
              category: d.category,
              description: d.description,
              pricePer1000: Number(d.price_per_1000 || d.pricePer1000 || 0),
              minQuantity: Number(d.min_quantity || d.minQuantity || 1),
              maxQuantity: Number(d.max_quantity || d.maxQuantity || 100000),
              providerId: d.provider_id || d.providerId,
              providerCost: Number(d.provider_cost || d.providerCost || 0),
              providerRateUSD: Number(d.provider_rate_usd || d.providerRateUSD || 0),
              externalServiceId: d.external_service_id || d.externalServiceId,
            },
            exchangeRate
          )
        );
      } else if (fastest?.source === 'firestore') {
        result = fastest.docs.map((d) => {
          const data = d.data() as Partial<ServiceDoc>;
          return normalizeServicePricing(
            {
              id: d.id,
              name: data.name,
              category: data.category,
              description: data.description,
              pricePer1000: data.pricePer1000,
              minQuantity: data.minQuantity,
              maxQuantity: data.maxQuantity,
              providerId: data.providerId,
              providerCost: data.providerCost,
              providerRateUSD: data.providerRateUSD,
              externalServiceId: data.externalServiceId,
            },
            exchangeRate
          );
        });
      } else {
        result = buildCoreServicesList(exchangeRate);
      }

      cachedApprovedServices = result;
      lastServicesFetchTime = Date.now();
      return result;
    } finally {
      inFlightServicesPromise = null;
    }
  })();

  return inFlightServicesPromise;
}

/**
 * Publish & Seed all NotPanel Core Services to both Firestore and Supabase
 * with exact 25% profit pricing and current exchange rate.
 */
export async function publishNotPanelServicesToDatabase(): Promise<{
  success: boolean;
  count: number;
  error?: string;
}> {
  try {
    const config = await getPricingConfig().catch(() => ({
      usdInrRate: DEFAULT_USD_INR_RATE,
      markupPercent: MARKUP_PERCENT,
    }));
    const exchangeRate = config.usdInrRate || DEFAULT_USD_INR_RATE;
    const servicesToPublish = buildCoreServicesList(exchangeRate);
    const nowIso = new Date().toISOString();

    // 1. Atomic Firestore batch commit (single roundtrip instead of 13 sequential writes)
    const batch = writeBatch(db);
    for (const s of servicesToPublish) {
      batch.set(
        doc(db, 'services', s.id),
        {
          ...s,
          updatedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
    const firestoreBatchSave = withTimeout(batch.commit(), 4000);

    // 2. Bulk upsert to Supabase using guaranteed schema columns
    const supabaseBulkSave = withTimeout(
      Promise.resolve(
        supabase.from('services').upsert(
          servicesToPublish.map((s) => ({
            id: s.id,
            name: s.name,
            category: s.category,
            description: s.description,
            price_per_1000: s.pricePer1000,
            min_quantity: s.minQuantity,
            max_quantity: s.maxQuantity,
            approved: true,
            active: true,
            updated_at: nowIso,
            created_at: nowIso,
          })),
          { onConflict: 'id' }
        )
      ).then(({ error }) => {
        if (error) throw new Error(error.message);
      }),
      4000
    );

    await Promise.any([firestoreBatchSave, supabaseBulkSave]);

    clearServicesCache();
    return { success: true, count: servicesToPublish.length };
  } catch (err: any) {
    const detail = err?.errors?.[0]?.message || err?.message || 'Publishing failed';
    return { success: false, count: 0, error: detail };
  }
}
