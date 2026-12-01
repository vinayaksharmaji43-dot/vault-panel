import { collection, query, where, getDocs, doc, setDoc, serverTimestamp } from 'firebase/firestore';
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

/**
 * Fetch approved and active services with multi-source fallback
 * (Supabase -> Firestore -> NotPanel Core Services)
 * Normalizes all prices using the centralized 25% profit rule and active exchange rate.
 */
export async function fetchApprovedServices(): Promise<ServiceDoc[]> {
  const config = await getPricingConfig().catch(() => ({
    usdInrRate: DEFAULT_USD_INR_RATE,
    markupPercent: MARKUP_PERCENT,
  }));
  const exchangeRate = config.usdInrRate || DEFAULT_USD_INR_RATE;

  // 1. Try Supabase PostgreSQL services table
  try {
    const { data, error } = await supabase
      .from('services')
      .select('*')
      .eq('approved', true)
      .eq('active', true);

    if (!error && Array.isArray(data) && data.length > 0) {
      return data.map((d: any) => {
        const extId = d.external_service_id || d.externalServiceId || '';
        const coreItem = extId ? NOTPANEL_CORE_MAP.get(extId) : null;
        const rateUSD = Number(d.provider_rate_usd || d.providerRateUSD || coreItem?.rateUSD || 0);

        let providerCost = Number(d.provider_cost || d.providerCost || 0);
        let sellingPrice = Number(d.price_per_1000 || d.pricePer1000 || 0);

        if (rateUSD > 0) {
          const pricing = calculateServicePricing(rateUSD, exchangeRate);
          providerCost = pricing.providerCostPer1000INR;
          sellingPrice = pricing.sellingPricePer1000INR;
        } else if (providerCost > 0) {
          sellingPrice = ceilTo2Decimals(providerCost * 1.25);
        }

        return {
          id: d.id,
          name: d.name,
          category: d.category,
          description: d.description || '',
          pricePer1000: sellingPrice,
          minQuantity: Number(d.min_quantity || d.minQuantity || 1),
          maxQuantity: Number(d.max_quantity || d.maxQuantity || 100000),
          approved: true,
          active: true,
          providerId: d.provider_id || d.providerId || 'prov_notpanel_v3',
          providerCost,
          providerRateUSD: rateUSD > 0 ? rateUSD : undefined,
          externalServiceId: extId,
          markupPercent: MARKUP_PERCENT,
        };
      });
    }
  } catch {}

  // 2. Try Firestore 'services' collection
  try {
    const q = query(
      collection(db, 'services'),
      where('approved', '==', true),
      where('active', '==', true)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      return snap.docs.map((d) => {
        const data = d.data() as Partial<ServiceDoc>;
        const extId = data.externalServiceId || '';
        const coreItem = extId ? NOTPANEL_CORE_MAP.get(extId) : null;
        const rateUSD = Number(data.providerRateUSD || coreItem?.rateUSD || 0);

        let providerCost = Number(data.providerCost || 0);
        let sellingPrice = Number(data.pricePer1000 || 0);

        if (rateUSD > 0) {
          const pricing = calculateServicePricing(rateUSD, exchangeRate);
          providerCost = pricing.providerCostPer1000INR;
          sellingPrice = pricing.sellingPricePer1000INR;
        } else if (providerCost > 0) {
          sellingPrice = ceilTo2Decimals(providerCost * 1.25);
        }

        return {
          id: d.id,
          ...data,
          name: data.name || 'Service',
          category: data.category || 'General',
          description: data.description || '',
          pricePer1000: sellingPrice,
          minQuantity: Number(data.minQuantity || 1),
          maxQuantity: Number(data.maxQuantity || 100000),
          approved: true,
          active: true,
          providerId: data.providerId || 'prov_notpanel_v3',
          providerCost,
          providerRateUSD: rateUSD > 0 ? rateUSD : undefined,
          externalServiceId: extId,
          markupPercent: MARKUP_PERCENT,
        } as ServiceDoc;
      });
    }
  } catch {}

  // 3. Fallback: Return verified NotPanel core services with active exchange rate
  return buildCoreServicesList(exchangeRate);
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
  let count = 0;
  try {
    const config = await getPricingConfig().catch(() => ({
      usdInrRate: DEFAULT_USD_INR_RATE,
      markupPercent: MARKUP_PERCENT,
    }));
    const exchangeRate = config.usdInrRate || DEFAULT_USD_INR_RATE;
    const servicesToPublish = buildCoreServicesList(exchangeRate);

    // 1. Save to Firestore
    for (const s of servicesToPublish) {
      try {
        await setDoc(
          doc(db, 'services', s.id),
          {
            ...s,
            updatedAt: serverTimestamp(),
            createdAt: serverTimestamp(),
          },
          { merge: true }
        );
        count++;
      } catch (err) {
        console.warn(`Firestore save notice for ${s.id}:`, err);
      }
    }

    // 2. Save to Supabase
    try {
      await supabase.from('services').upsert(
        servicesToPublish.map((s) => ({
          id: s.id,
          name: s.name,
          category: s.category,
          description: s.description,
          price_per_1000: s.pricePer1000,
          provider_cost: s.providerCost,
          provider_rate_usd: s.providerRateUSD,
          external_service_id: s.externalServiceId,
          min_quantity: s.minQuantity,
          max_quantity: s.maxQuantity,
          approved: true,
          active: true,
          provider_id: 'prov_notpanel_v3',
          updated_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
        })),
        { onConflict: 'id' }
      );
    } catch (sbErr) {
      console.warn('Supabase services sync notice:', sbErr);
    }

    return { success: true, count };
  } catch (err: any) {
    return { success: false, count, error: err.message || 'Publishing failed' };
  }
}
