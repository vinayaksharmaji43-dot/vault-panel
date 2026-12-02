/**
 * Shared pure TypeScript pricing, discount, validation & badge helpers
 * for Vault Panel Digital Subscriptions.
 * Safe for both browser React components and server-side Node / Cloudflare Workers.
 */

import type {
  PlanAvailability,
  SubscriptionAvailability,
  SubscriptionContactMethod,
  SubscriptionOrderStatus,
  SubscriptionPlan,
} from '../types/subscriptions.ts';

export const SUBSCRIPTION_ORDER_STATUSES: SubscriptionOrderStatus[] = [
  'Pending',
  'Contacting Customer',
  'Processing',
  'Completed',
  'Cancelled',
  'Refunded',
];

/**
 * Automatically calculates discount percentage:
 *   Discount % = ((Reference Price - Our Price) / Reference Price) * 100
 * Never returns a negative discount (clamped to >= 0).
 */
export function calculateDiscountPercent(
  referencePrice: number,
  sellingPrice: number
): number {
  const ref = Number(referencePrice);
  const sell = Number(sellingPrice);
  if (!Number.isFinite(ref) || !Number.isFinite(sell) || ref <= 0 || sell < 0 || sell >= ref) {
    return 0;
  }
  const pct = ((ref - sell) / ref) * 100;
  return Math.max(0, Math.round(pct * 100) / 100);
}

export function formatDiscountLabel(discountPercent: number): string | null {
  const clean = Math.max(0, Number(discountPercent) || 0);
  if (clean <= 0) return null;
  const rounded = clean >= 10 ? Math.round(clean) : Math.round(clean * 10) / 10;
  return `${rounded}% OFF`;
}

export function slugifyServiceName(value: string): string {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getStartingPlan(plans?: SubscriptionPlan[]): SubscriptionPlan | null {
  if (!plans || plans.length === 0) return null;
  const activePlans = plans.filter((p) => p.is_active);
  const pool = activePlans.length > 0 ? activePlans : plans;
  const availableFirst = pool.filter((p) => p.availability_status !== 'out_of_stock');
  const candidates = availableFirst.length > 0 ? availableFirst : pool;
  return [...candidates].sort((a, b) => Number(a.selling_price) - Number(b.selling_price))[0] || null;
}

export function getBestDiscountPercent(plans?: SubscriptionPlan[]): number {
  if (!plans || plans.length === 0) return 0;
  let best = 0;
  for (const plan of plans) {
    if (!plan.is_active) continue;
    const d = calculateDiscountPercent(plan.reference_price, plan.selling_price);
    if (d > best) best = d;
  }
  return best;
}

export function getAvailabilityMeta(status: SubscriptionAvailability | PlanAvailability): {
  label: string;
  badgeClass: string;
  dotClass: string;
  canOrder: boolean;
} {
  switch (status) {
    case 'available':
      return {
        label: 'Available',
        badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        dotClass: 'bg-emerald-400',
        canOrder: true,
      };
    case 'limited':
      return {
        label: 'Limited Slots',
        badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        dotClass: 'bg-amber-400',
        canOrder: true,
      };
    case 'coming_soon':
      return {
        label: 'Admin Configuring',
        badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
        dotClass: 'bg-indigo-400',
        canOrder: false,
      };
    case 'out_of_stock':
    default:
      return {
        label: 'Currently Unavailable',
        badgeClass: 'bg-slate-700/40 text-slate-300 border-slate-600/50',
        dotClass: 'bg-slate-400',
        canOrder: false,
      };
  }
}

export function getSubscriptionOrderStatusBadge(status: SubscriptionOrderStatus): string {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    case 'Processing':
      return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';
    case 'Contacting Customer':
      return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';
    case 'Pending':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    case 'Cancelled':
      return 'bg-slate-500/15 text-slate-300 border-slate-500/30';
    case 'Refunded':
      return 'bg-violet-500/15 text-violet-300 border-violet-500/30';
    default:
      return 'bg-slate-800 text-slate-300 border-slate-700';
  }
}

export function validateContactDetails(
  method: SubscriptionContactMethod,
  rawInfo: string
): { valid: boolean; normalized: string; error?: string } {
  const trimmed = String(rawInfo || '').trim();
  if (!trimmed) {
    return { valid: false, normalized: '', error: `Please enter your ${method} contact details.` };
  }

  if (method === 'WhatsApp') {
    const digits = trimmed.replace(/[\s\-()]/g, '');
    if (!/^\+?[0-9]{8,15}$/.test(digits)) {
      return {
        valid: false,
        normalized: trimmed,
        error: 'Enter a valid WhatsApp number with country code (e.g. +919876543210).',
      };
    }
    return { valid: true, normalized: digits };
  }

  if (method === 'Telegram') {
    const handle = trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
    if (!/^@[a-zA-Z0-9_]{4,32}$/.test(handle)) {
      return {
        valid: false,
        normalized: trimmed,
        error: 'Enter a valid Telegram username (5–32 chars, letters/numbers/underscores).',
      };
    }
    return { valid: true, normalized: handle };
  }

  // Instagram
  const igHandle = trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
  if (!/^@[a-zA-Z0-9._]{2,30}$/.test(igHandle)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Enter a valid Instagram username (e.g. @yourhandle).',
    };
  }
  return { valid: true, normalized: igHandle };
}

export function formatSubscriptionPrice(amount: number, currency = 'INR'): string {
  const num = Number(amount);
  const safe = Number.isFinite(num) ? num : 0;
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currency || 'INR',
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe);
}
