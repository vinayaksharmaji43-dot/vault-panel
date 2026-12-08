/**
 * Core NotPanel Pricing System Mathematics & Constants
 * Pure functions with zero external dependencies (safe for Cloudflare Worker & Browser)
 *
 * PROFIT RULE:
 * Selling Price = Provider Cost × 1.25 (exactly 25% profit markup)
 */

export const DEFAULT_USD_INR_RATE = 87.0;
export const MARKUP_PERCENT = 25; // 25% profit markup (Server 1)
export const MARKUP_MULTIPLIER = 1.25; // Selling Price = Provider Cost * 1.25
export const SERVER2_MARKUP_PERCENT = 30; // 30% commission markup (Server 2)
export const SERVER2_MARKUP_MULTIPLIER = 1.30; // Selling Price = Provider Cost * 1.30
export const SERVER3_MARKUP_PERCENT = 45; // 45% commission markup (Server 3)
export const SERVER3_MARKUP_MULTIPLIER = 1.45; // Selling Price = Provider Cost * 1.45
export const SASTASMS_MARKUP_PERCENT = 45; // 45% commission markup (APPs OTP / SastaSMS)
export const SASTASMS_MARKUP_MULTIPLIER = 1.45; // Selling Price = Provider Cost * 1.45
export const DEFAULT_SYNC_INTERVAL_MINUTES = 60;

export type ServiceServerKey = 'server1' | 'server2' | 'server3';

/**
 * Determine which upstream server a service belongs to from its ID or provider ID.
 */
export function getServiceServerKey(
  serviceId?: string,
  providerId?: string
): ServiceServerKey {
  if (
    serviceId?.startsWith('smmvault-') ||
    providerId === 'prov_smmvault_v2'
  ) {
    return 'server3';
  }
  if (
    serviceId?.startsWith('primesmm-') ||
    providerId === 'prov_primesmm_v2'
  ) {
    return 'server2';
  }
  return 'server1';
}

/**
 * Return the markup percentage and multiplier configured for each server.
 */
export function getServerMarkupConfig(serverKey: ServiceServerKey): {
  markupPercent: number;
  multiplier: number;
} {
  if (serverKey === 'server3') {
    return {
      markupPercent: SERVER3_MARKUP_PERCENT,
      multiplier: SERVER3_MARKUP_MULTIPLIER,
    };
  }
  if (serverKey === 'server2') {
    return {
      markupPercent: SERVER2_MARKUP_PERCENT,
      multiplier: SERVER2_MARKUP_MULTIPLIER,
    };
  }
  return {
    markupPercent: MARKUP_PERCENT,
    multiplier: MARKUP_MULTIPLIER,
  };
}

export interface PricingConfig {
  usdInrRate: number;
  markupPercent: number;
  lastSyncedAt?: string | null;
  autoSyncIntervalMinutes?: number;
  updatedAt?: any;
}

export interface ServicePricingPer1000 {
  providerRateUSD: number;
  exchangeRate: number;
  providerCostPer1000INR: number;
  sellingPricePer1000INR: number;
  profitPer1000INR: number;
  markupPercent: number;
}

export interface OrderPricingCalculation {
  quantity: number;
  providerRateUSD: number;
  exchangeRate: number;
  providerCostPer1000INR: number;
  sellingPricePer1000INR: number;
  providerCost: number;     // Locked provider cost in INR for requested quantity
  sellingPrice: number;     // Locked selling price (totalAmount) in INR with 25% markup
  expectedProfit: number;   // sellingPrice - providerCost
  markupPercent: number;
}

/**
 * Consistent rounding to 2 decimal places, rounding upward (ceil) to prevent financial loss.
 * Handles IEEE-754 floating point inaccuracies using epsilon thresholding.
 */
export function ceilTo2Decimals(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const scaled = value * 100;
  const roundedScaled = Math.round(scaled);
  if (Math.abs(scaled - roundedScaled) < 1e-8) {
    return roundedScaled / 100;
  }
  return Math.ceil(scaled) / 100;
}

/**
 * Standard 2-decimal round helper (for profit display)
 */
export function roundTo2Decimals(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Calculate per-1,000 units rates for a service given its NotPanel USD rate and exchange rate.
 *
 * Rule:
 * Provider Cost INR = rateUSD * exchangeRate (rounded UP)
 * Selling Price INR = Provider Cost INR * 1.25 (rounded UP)
 */
export function calculateServicePricing(
  providerRateUSD: number,
  exchangeRate: number = DEFAULT_USD_INR_RATE
): ServicePricingPer1000 {
  const safeRateUSD = Math.max(0, Number(providerRateUSD) || 0);
  const safeExchangeRate = exchangeRate > 0 ? exchangeRate : DEFAULT_USD_INR_RATE;

  const providerCostPer1000INR = ceilTo2Decimals(safeRateUSD * safeExchangeRate);
  const sellingPricePer1000INR = ceilTo2Decimals(providerCostPer1000INR * MARKUP_MULTIPLIER);
  const profitPer1000INR = roundTo2Decimals(sellingPricePer1000INR - providerCostPer1000INR);

  return {
    providerRateUSD: safeRateUSD,
    exchangeRate: safeExchangeRate,
    providerCostPer1000INR,
    sellingPricePer1000INR,
    profitPer1000INR,
    markupPercent: MARKUP_PERCENT,
  };
}

/**
 * Calculate per-1,000 units rates for an INR-denominated provider (e.g. Server 2 / PrimeSMM).
 */
export function calculateServicePricingFromINR(
  providerRateINR: number,
  markupPercent: number = SERVER2_MARKUP_PERCENT
): ServicePricingPer1000 {
  const safeRateINR = Math.max(0, Number(providerRateINR) || 0);
  const multiplier = 1 + Math.max(0, markupPercent) / 100;
  const providerCostPer1000INR = ceilTo2Decimals(safeRateINR);
  const sellingPricePer1000INR = ceilTo2Decimals(providerCostPer1000INR * multiplier);
  const profitPer1000INR = roundTo2Decimals(sellingPricePer1000INR - providerCostPer1000INR);

  return {
    providerRateUSD: 0,
    exchangeRate: 1,
    providerCostPer1000INR,
    sellingPricePer1000INR,
    profitPer1000INR,
    markupPercent,
  };
}

/**
 * Calculate order pricing for a specific customer requested quantity.
 *
 * Rule:
 * 1. Unit Provider Cost = (providerCostPer1000INR / 1000) * quantity (rounded UP)
 * 2. Selling Price = Unit Provider Cost * 1.25 (rounded UP)
 * 3. Expected Profit = Selling Price - Unit Provider Cost
 */
export function calculateOrderPricing(
  providerRateUSD: number,
  quantity: number,
  exchangeRate: number = DEFAULT_USD_INR_RATE
): OrderPricingCalculation {
  const safeQuantity = Math.max(0, Math.floor(quantity || 0));
  const per1000 = calculateServicePricing(providerRateUSD, exchangeRate);

  if (safeQuantity <= 0 || per1000.providerCostPer1000INR <= 0) {
    return {
      quantity: safeQuantity,
      providerRateUSD: per1000.providerRateUSD,
      exchangeRate: per1000.exchangeRate,
      providerCostPer1000INR: per1000.providerCostPer1000INR,
      sellingPricePer1000INR: per1000.sellingPricePer1000INR,
      providerCost: 0,
      sellingPrice: 0,
      expectedProfit: 0,
      markupPercent: MARKUP_PERCENT,
    };
  }

  // Calculate provider cost for requested quantity
  const exactProviderCost = (per1000.providerCostPer1000INR / 1000) * safeQuantity;
  const providerCost = ceilTo2Decimals(exactProviderCost);

  // Apply 25% markup on provider cost, rounding upward
  const exactSellingPrice = providerCost * MARKUP_MULTIPLIER;
  const sellingPrice = ceilTo2Decimals(exactSellingPrice);

  const expectedProfit = roundTo2Decimals(sellingPrice - providerCost);

  return {
    quantity: safeQuantity,
    providerRateUSD: per1000.providerRateUSD,
    exchangeRate: per1000.exchangeRate,
    providerCostPer1000INR: per1000.providerCostPer1000INR,
    sellingPricePer1000INR: per1000.sellingPricePer1000INR,
    providerCost,
    sellingPrice,
    expectedProfit,
    markupPercent: MARKUP_PERCENT,
  };
}

/**
 * Convenience helper when providerCostPer1000INR is already known
 */
export function calculateOrderPricingFromINR(
  providerCostPer1000INR: number,
  quantity: number,
  providerRateUSD: number = 0,
  exchangeRate: number = DEFAULT_USD_INR_RATE,
  markupPercent: number = MARKUP_PERCENT
): OrderPricingCalculation {
  const safeQuantity = Math.max(0, Math.floor(quantity || 0));
  const costPer1K = Math.max(0, Number(providerCostPer1000INR) || 0);
  const multiplier = 1 + Math.max(0, markupPercent) / 100;

  if (safeQuantity <= 0 || costPer1K <= 0) {
    return {
      quantity: safeQuantity,
      providerRateUSD,
      exchangeRate,
      providerCostPer1000INR: costPer1K,
      sellingPricePer1000INR: ceilTo2Decimals(costPer1K * multiplier),
      providerCost: 0,
      sellingPrice: 0,
      expectedProfit: 0,
      markupPercent,
    };
  }

  const sellingPricePer1000INR = ceilTo2Decimals(costPer1K * multiplier);
  const providerCost = ceilTo2Decimals((costPer1K / 1000) * safeQuantity);
  const sellingPrice = ceilTo2Decimals(providerCost * multiplier);
  const expectedProfit = roundTo2Decimals(sellingPrice - providerCost);

  return {
    quantity: safeQuantity,
    providerRateUSD: providerRateUSD || (exchangeRate > 0 ? roundTo2Decimals(costPer1K / exchangeRate) : 0),
    exchangeRate,
    providerCostPer1000INR: costPer1K,
    sellingPricePer1000INR,
    providerCost,
    sellingPrice,
    expectedProfit,
    markupPercent,
  };
}
