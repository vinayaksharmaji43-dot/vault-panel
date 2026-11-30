import { collection, query, where, getDocs, doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { supabase } from './supabase';
import type { ServiceDoc } from '../types/dashboard';

/**
 * Verified Real NotPanel v3 Core Services Catalog
 * Endpoint: https://notpanel.com/api/v3
 */
export const NOTPANEL_CORE_SERVICES: ServiceDoc[] = [
  // Telegram Services
  {
    id: 'notpanel-2828',
    name: 'Telegram Post Views — Public Channels',
    category: 'Telegram',
    description: 'Instant high-speed post views for public Telegram channels. Real algorithmic delivery.',
    pricePer1000: 0.15,
    minQuantity: 10,
    maxQuantity: 100000,
    approved: true,
    active: true,
    providerId: 'prov_notpanel_v3',
    providerCost: 0.06,
    externalServiceId: '2828',
  },
  {
    id: 'notpanel-2817',
    name: 'Telegram Post Views — Best⚡️',
    category: 'Telegram',
    description: 'Ultra-fast delivery Telegram views with instant server activation for latest messages.',
    pricePer1000: 0.10,
    minQuantity: 10,
    maxQuantity: 10000,
    approved: true,
    active: true,
    providerId: 'prov_notpanel_v3',
    providerCost: 0.04,
    externalServiceId: '2817',
  },
  {
    id: 'notpanel-2829',
    name: 'Telegram Custom Emoji Reactions — Best⚡️',
    category: 'Telegram',
    description: 'Positive multi-emoji reactions (👍, ❤️, 🔥, 🎉) to boost channel engagement.',
    pricePer1000: 0.25,
    minQuantity: 10,
    maxQuantity: 10000,
    approved: true,
    active: true,
    providerId: 'prov_notpanel_v3',
    providerCost: 0.10,
    externalServiceId: '2829',
  },

  // Instagram Services
  {
    id: 'notpanel-31890',
    name: 'Instagram Reel Views — Instant Start',
    category: 'Instagram',
    description: 'Instant start reel impressions and video views to trigger the Instagram Explore feed.',
    pricePer1000: 0.30,
    minQuantity: 100,
    maxQuantity: 100000000,
    approved: true,
    active: true,
    providerId: 'prov_notpanel_v3',
    providerCost: 0.12,
    externalServiceId: '31890',
  },
  {
    id: 'notpanel-21254',
    name: 'Instagram Likes — HQ Worldwide',
    category: 'Instagram',
    description: 'High-quality permanent post and reel likes from active worldwide profiles.',
    pricePer1000: 1.80,
    minQuantity: 10,
    maxQuantity: 500000,
    approved: true,
    active: true,
    providerId: 'prov_notpanel_v3',
    providerCost: 0.90,
    externalServiceId: '21254',
  },
  {
    id: 'notpanel-31918',
    name: 'Instagram Shares — Instant Fast',
    category: 'Instagram',
    description: 'Superfast Instagram post and reel shares to boost organic ranking.',
    pricePer1000: 0.05,
    minQuantity: 100,
    maxQuantity: 1000000,
    approved: true,
    active: true,
    providerId: 'prov_notpanel_v3',
    providerCost: 0.006,
    externalServiceId: '31918',
  },

  // YouTube Services
  {
    id: 'notpanel-42380',
    name: 'YouTube Shorts Likes — Very Fast',
    category: 'YouTube',
    description: 'Instant likes for YouTube Shorts with high retention to rank in the Shorts feed.',
    pricePer1000: 2.50,
    minQuantity: 20,
    maxQuantity: 5000,
    approved: true,
    active: true,
    providerId: 'prov_notpanel_v3',
    providerCost: 1.43,
    externalServiceId: '42380',
  },
  {
    id: 'notpanel-42547',
    name: 'YouTube Subscribers — Rapid Growth',
    category: 'YouTube',
    description: 'Steady, non-drop channel subscribers to reach YouTube partner monetization milestones.',
    pricePer1000: 0.45,
    minQuantity: 100,
    maxQuantity: 100000,
    approved: true,
    active: true,
    providerId: 'prov_notpanel_v3',
    providerCost: 0.13,
    externalServiceId: '42547',
  },
  {
    id: 'notpanel-37341',
    name: 'YouTube Likes — Economy · HQ · Non Drop',
    category: 'YouTube',
    description: 'High-quality organic video likes with natural distribution and permanent retention.',
    pricePer1000: 2.40,
    minQuantity: 10,
    maxQuantity: 100000,
    approved: true,
    active: true,
    providerId: 'prov_notpanel_v3',
    providerCost: 1.37,
    externalServiceId: '37341',
  },

  // Facebook Services
  {
    id: 'notpanel-37576',
    name: 'Facebook Reel Views — HQ · Economy',
    category: 'Facebook',
    description: 'High-speed views for public Facebook reels and videos with instant start.',
    pricePer1000: 0.15,
    minQuantity: 100,
    maxQuantity: 50000000,
    approved: true,
    active: true,
    providerId: 'prov_notpanel_v3',
    providerCost: 0.06,
    externalServiceId: '37576',
  },
  {
    id: 'notpanel-32118',
    name: 'Facebook Post Likes — Worldwide',
    category: 'Facebook',
    description: 'Worldwide profile post and photo likes with natural speed and high retention.',
    pricePer1000: 0.65,
    minQuantity: 10,
    maxQuantity: 100000,
    approved: true,
    active: true,
    providerId: 'prov_notpanel_v3',
    providerCost: 0.31,
    externalServiceId: '32118',
  },

  // TikTok Services
  {
    id: 'notpanel-36886',
    name: 'TikTok Video Views — Non Drop',
    category: 'TikTok',
    description: 'Non-drop TikTok views to boost FYP (For You Page) algorithmic discovery.',
    pricePer1000: 0.35,
    minQuantity: 100,
    maxQuantity: 50000,
    approved: true,
    active: true,
    providerId: 'prov_notpanel_v3',
    providerCost: 0.15,
    externalServiceId: '36886',
  },
  {
    id: 'notpanel-36879',
    name: 'TikTok Video Views — HQ Fast',
    category: 'TikTok',
    description: 'Ultra-high-speed instant TikTok video views for high-volume viral campaigns.',
    pricePer1000: 0.08,
    minQuantity: 100,
    maxQuantity: 100000000,
    approved: true,
    active: true,
    providerId: 'prov_notpanel_v3',
    providerCost: 0.02,
    externalServiceId: '36879',
  },
];

/**
 * Fetch approved and active services with multi-source fallback
 * (Supabase -> Firestore -> NotPanel Core Services)
 */
export async function fetchApprovedServices(): Promise<ServiceDoc[]> {
  // 1. Try Supabase PostgreSQL services table
  try {
    const { data, error } = await supabase
      .from('services')
      .select('*')
      .eq('approved', true)
      .eq('active', true);

    if (!error && Array.isArray(data) && data.length > 0) {
      return data.map((d: any) => ({
        id: d.id,
        name: d.name,
        category: d.category,
        description: d.description || '',
        pricePer1000: Number(d.price_per_1000 || d.pricePer1000 || 0),
        minQuantity: Number(d.min_quantity || d.minQuantity || 1),
        maxQuantity: Number(d.max_quantity || d.maxQuantity || 100000),
        approved: true,
        active: true,
        providerId: d.provider_id || d.providerId || 'prov_notpanel_v3',
        providerCost: Number(d.provider_cost || d.providerCost || 0),
        externalServiceId: d.external_service_id || d.externalServiceId || '',
      }));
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
      return snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ServiceDoc, 'id'>),
      }));
    }
  } catch {}

  // 3. Fallback: Return verified NotPanel core services
  return NOTPANEL_CORE_SERVICES;
}

/**
 * Publish & Seed all NotPanel Core Services to both Firestore and Supabase
 */
export async function publishNotPanelServicesToDatabase(): Promise<{ success: boolean; count: number; error?: string }> {
  let count = 0;
  try {
    // 1. Save to Firestore
    for (const s of NOTPANEL_CORE_SERVICES) {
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
        NOTPANEL_CORE_SERVICES.map((s) => ({
          id: s.id,
          name: s.name,
          category: s.category,
          description: s.description,
          price_per_1000: s.pricePer1000,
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
