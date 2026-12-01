/**
 * Centralized NotPanel Pricing System for Vault Panel
 * Re-exports core mathematical pricing functions and adds Firestore/Supabase persistence
 */

import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { supabase } from './supabase';
import {
  DEFAULT_USD_INR_RATE,
  MARKUP_PERCENT,
  DEFAULT_SYNC_INTERVAL_MINUTES,
  type PricingConfig,
} from './pricingCore';

export * from './pricingCore';

// In-memory cache for pricing config to prevent excessive DB reads
let cachedPricingConfig: PricingConfig | null = null;
let lastConfigFetchTime = 0;
const CACHE_TTL_MS = 60 * 1000; // 1 minute

/**
 * Fetch active pricing configuration from Firestore or Supabase
 */
export async function getPricingConfig(): Promise<PricingConfig> {
  const now = Date.now();
  if (cachedPricingConfig && now - lastConfigFetchTime < CACHE_TTL_MS) {
    return cachedPricingConfig;
  }

  // 1. Try Firestore `settings/pricing`
  try {
    const snap = await getDoc(doc(db, 'settings', 'pricing'));
    if (snap.exists()) {
      const data = snap.data();
      const config: PricingConfig = {
        usdInrRate: Number(data.usdInrRate) || DEFAULT_USD_INR_RATE,
        markupPercent: Number(data.markupPercent) || MARKUP_PERCENT,
        lastSyncedAt: data.lastSyncedAt || null,
        autoSyncIntervalMinutes: Number(data.autoSyncIntervalMinutes) || DEFAULT_SYNC_INTERVAL_MINUTES,
      };
      cachedPricingConfig = config;
      lastConfigFetchTime = now;
      return config;
    }
  } catch (err) {
    console.warn('[Pricing] Firestore config lookup notice:', err);
  }

  // 2. Try Supabase admin_settings
  try {
    const { data, error } = await supabase
      .from('admin_settings')
      .select('value')
      .eq('key', 'pricing')
      .maybeSingle();

    if (!error && data?.value) {
      const v = data.value;
      const config: PricingConfig = {
        usdInrRate: Number(v.usdInrRate) || DEFAULT_USD_INR_RATE,
        markupPercent: Number(v.markupPercent) || MARKUP_PERCENT,
        lastSyncedAt: v.lastSyncedAt || null,
        autoSyncIntervalMinutes: Number(v.autoSyncIntervalMinutes) || DEFAULT_SYNC_INTERVAL_MINUTES,
      };
      cachedPricingConfig = config;
      lastConfigFetchTime = now;
      return config;
    }
  } catch (err) {
    console.warn('[Pricing] Supabase config lookup notice:', err);
  }

  // Default fallback
  const defaultConfig: PricingConfig = {
    usdInrRate: DEFAULT_USD_INR_RATE,
    markupPercent: MARKUP_PERCENT,
    lastSyncedAt: null,
    autoSyncIntervalMinutes: DEFAULT_SYNC_INTERVAL_MINUTES,
  };
  cachedPricingConfig = defaultConfig;
  lastConfigFetchTime = now;
  return defaultConfig;
}

/**
 * Save updated pricing configuration to both Firestore and Supabase
 */
export async function savePricingConfig(
  newConfig: Partial<PricingConfig>
): Promise<{ success: boolean; config: PricingConfig; error?: string }> {
  try {
    const current = await getPricingConfig();
    const updated: PricingConfig = {
      ...current,
      ...newConfig,
      markupPercent: MARKUP_PERCENT, // strictly 25% rule
    };

    if (updated.usdInrRate <= 0) {
      throw new Error('USD-INR exchange rate must be a positive number.');
    }

    // Save to Firestore
    try {
      await setDoc(
        doc(db, 'settings', 'pricing'),
        {
          ...updated,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (fsErr) {
      console.warn('[Pricing] Firestore save warning:', fsErr);
    }

    // Save to Supabase
    try {
      await supabase.from('admin_settings').upsert({
        key: 'pricing',
        value: updated,
        updated_at: new Date().toISOString(),
      });
    } catch (sbErr) {
      console.warn('[Pricing] Supabase save warning:', sbErr);
    }

    cachedPricingConfig = updated;
    lastConfigFetchTime = Date.now();
    return { success: true, config: updated };
  } catch (err: any) {
    return {
      success: false,
      config: cachedPricingConfig || {
        usdInrRate: DEFAULT_USD_INR_RATE,
        markupPercent: MARKUP_PERCENT,
      },
      error: err.message || 'Failed to save pricing configuration',
    };
  }
}
