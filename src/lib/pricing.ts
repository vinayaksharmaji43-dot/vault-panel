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
let inFlightConfigPromise: Promise<PricingConfig> | null = null;
const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const CONFIG_TIMEOUT_MS = 2000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('Request timed out')), ms)
    ),
  ]);
}

/**
 * Fetch active pricing configuration from Firestore or Supabase (parallel + fast timeout)
 */
export async function getPricingConfig(): Promise<PricingConfig> {
  const now = Date.now();
  if (cachedPricingConfig && now - lastConfigFetchTime < CACHE_TTL_MS) {
    return cachedPricingConfig;
  }

  if (inFlightConfigPromise) {
    return inFlightConfigPromise;
  }

  inFlightConfigPromise = (async () => {
    try {
      const firestoreLookup = withTimeout(
        getDoc(doc(db, 'settings', 'pricing')).then((snap) => {
          if (!snap.exists()) return null;
          const data = snap.data();
          return {
            usdInrRate: Number(data.usdInrRate) || DEFAULT_USD_INR_RATE,
            markupPercent: Number(data.markupPercent) || MARKUP_PERCENT,
            lastSyncedAt: data.lastSyncedAt || null,
            autoSyncIntervalMinutes:
              Number(data.autoSyncIntervalMinutes) || DEFAULT_SYNC_INTERVAL_MINUTES,
          } as PricingConfig;
        }),
        CONFIG_TIMEOUT_MS
      ).catch(() => null);

      const supabaseLookup = withTimeout(
        Promise.resolve(
          supabase
            .from('admin_settings')
            .select('value')
            .eq('key', 'pricing')
            .maybeSingle()
        ).then(({ data, error }) => {
          if (error || !data?.value) return null;
          const v = data.value;
          return {
            usdInrRate: Number(v.usdInrRate) || DEFAULT_USD_INR_RATE,
            markupPercent: Number(v.markupPercent) || MARKUP_PERCENT,
            lastSyncedAt: v.lastSyncedAt || null,
            autoSyncIntervalMinutes:
              Number(v.autoSyncIntervalMinutes) || DEFAULT_SYNC_INTERVAL_MINUTES,
          } as PricingConfig;
        }),
        CONFIG_TIMEOUT_MS
      ).catch(() => null);

      const [fsConfig, sbConfig] = await Promise.all([firestoreLookup, supabaseLookup]);
      const resolved: PricingConfig = fsConfig || sbConfig || {
        usdInrRate: DEFAULT_USD_INR_RATE,
        markupPercent: MARKUP_PERCENT,
        lastSyncedAt: null,
        autoSyncIntervalMinutes: DEFAULT_SYNC_INTERVAL_MINUTES,
      };

      cachedPricingConfig = resolved;
      lastConfigFetchTime = Date.now();
      return resolved;
    } finally {
      inFlightConfigPromise = null;
    }
  })();

  return inFlightConfigPromise;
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

    // Save to Firestore and Supabase in parallel with fast timeout
    const fsSave = withTimeout(
      setDoc(
        doc(db, 'settings', 'pricing'),
        {
          ...updated,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ),
      3500
    );

    const sbSave = withTimeout(
      Promise.resolve(
        supabase.from('admin_settings').upsert({
          key: 'pricing',
          value: updated,
          updated_at: new Date().toISOString(),
        })
      ).then(({ error }) => {
        if (error) throw new Error(error.message);
      }),
      3500
    );

    await Promise.any([fsSave, sbSave]).catch((err) => {
      console.warn('[Pricing] Save warning:', err);
    });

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
