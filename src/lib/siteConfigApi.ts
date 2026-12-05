/**
 * Site Platform Configuration & Telegram Community Settings
 *
 * Stored in Supabase `admin_settings` (`key = 'site_platform_config'`) with
 * bounded-timeout Firestore sync so Admin Settings and Login Telegram Popups
 * work reliably across static and serverless deployments.
 */

import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { supabase } from './supabase';

export const SITE_CONFIG_SETTING_KEY = 'site_platform_config';
const FIRESTORE_TIMEOUT_MS = 2500;

export interface SitePlatformConfig {
  siteName: string;
  maintenanceMode: boolean;
  registrationEnabled: boolean;
  minDepositAmount: number;
  maxDepositAmount: number;
  orderEnabled: boolean;
  telegramChannelUrl: string;
  telegramChannelName: string;
  telegramSupportId: string;
  telegramAdminId: string;
  telegramPopupEnabled: boolean;
  updatedAt?: string;
}

export const DEFAULT_SITE_CONFIG: SitePlatformConfig = {
  siteName: 'VAULT PANEL',
  maintenanceMode: false,
  registrationEnabled: true,
  minDepositAmount: 50,
  maxDepositAmount: 50000,
  orderEnabled: true,
  telegramChannelUrl: '',
  telegramChannelName: 'Official Telegram Channel',
  telegramSupportId: '',
  telegramAdminId: '',
  telegramPopupEnabled: true,
};

function withTimeout<T>(promise: Promise<T>, fallback: T, ms = FIRESTORE_TIMEOUT_MS): Promise<T> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

export function normalizeTelegramLink(raw?: string | null): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (/^https?:\/\//i.test(val)) {
    try {
      const parsed = new URL(val);
      return ['http:', 'https:'].includes(parsed.protocol) ? parsed.toString() : '';
    } catch {
      return '';
    }
  }
  if (/^(t\.me|telegram\.me)\//i.test(val)) {
    return `https://${val}`;
  }
  if (val.startsWith('@')) {
    const handle = val.slice(1).trim();
    return /^[a-zA-Z0-9_]{3,64}$/.test(handle) ? `https://t.me/${handle}` : '';
  }
  if (/^[a-zA-Z][a-zA-Z0-9_]{2,63}$/.test(val)) {
    return `https://t.me/${val}`;
  }
  return '';
}

export function formatTelegramDisplay(raw?: string | null): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (/^https?:\/\/(t\.me|telegram\.me)\//i.test(val)) {
    const slug = val.replace(/^https?:\/\/(t\.me|telegram\.me)\//i, '').split(/[/?#]/)[0];
    if (!slug) return val;
    return slug.startsWith('+') ? val : `@${slug}`;
  }
  if (/^(t\.me|telegram\.me)\//i.test(val)) {
    const slug = val.replace(/^(t\.me|telegram\.me)\//i, '').split(/[/?#]/)[0];
    if (!slug) return val;
    return slug.startsWith('+') ? `https://t.me/${slug}` : `@${slug}`;
  }
  if (!val.startsWith('@') && /^[a-zA-Z][a-zA-Z0-9_]{2,63}$/.test(val)) {
    return `@${val}`;
  }
  return val;
}

/** Returns the primary Support Telegram ID/handle, falling back to Admin Telegram ID if unset. */
export function getEffectiveSupportTelegram(
  cfg?: Partial<SitePlatformConfig> | null
): string {
  return String(cfg?.telegramSupportId || cfg?.telegramAdminId || '').trim();
}

export async function fetchSitePlatformConfig(): Promise<SitePlatformConfig> {
  try {
    const { data, error } = await supabase
      .from('admin_settings')
      .select('value')
      .eq('key', SITE_CONFIG_SETTING_KEY)
      .maybeSingle();

    if (!error && data?.value && typeof data.value === 'object') {
      const v = data.value as Partial<SitePlatformConfig>;
      return {
        ...DEFAULT_SITE_CONFIG,
        ...v,
        minDepositAmount: Number(v.minDepositAmount ?? DEFAULT_SITE_CONFIG.minDepositAmount),
        maxDepositAmount: Number(v.maxDepositAmount ?? DEFAULT_SITE_CONFIG.maxDepositAmount),
        telegramChannelUrl: String(v.telegramChannelUrl || '').trim(),
        telegramChannelName:
          String(v.telegramChannelName || '').trim() || DEFAULT_SITE_CONFIG.telegramChannelName,
        telegramSupportId: String(v.telegramSupportId || '').trim(),
        telegramAdminId: String(v.telegramAdminId || '').trim(),
        telegramPopupEnabled: v.telegramPopupEnabled ?? true,
      };
    }
  } catch {
    // Fall back to Firestore below
  }

  const snap = await withTimeout(getDoc(doc(db, 'settings', 'general')), null);
  if (snap && snap.exists()) {
    const d = snap.data() as Partial<SitePlatformConfig>;
    return {
      ...DEFAULT_SITE_CONFIG,
      ...d,
      minDepositAmount: Number(d.minDepositAmount ?? DEFAULT_SITE_CONFIG.minDepositAmount),
      maxDepositAmount: Number(d.maxDepositAmount ?? DEFAULT_SITE_CONFIG.maxDepositAmount),
      telegramChannelUrl: String(d.telegramChannelUrl || '').trim(),
      telegramChannelName:
        String(d.telegramChannelName || '').trim() || DEFAULT_SITE_CONFIG.telegramChannelName,
      telegramSupportId: String(d.telegramSupportId || '').trim(),
      telegramAdminId: String(d.telegramAdminId || '').trim(),
      telegramPopupEnabled: d.telegramPopupEnabled ?? true,
    };
  }

  return { ...DEFAULT_SITE_CONFIG };
}

export async function saveSitePlatformConfig(
  input: Omit<SitePlatformConfig, 'updatedAt'>
): Promise<SitePlatformConfig> {
  const nowIso = new Date().toISOString();
  const payload: SitePlatformConfig = {
    siteName: input.siteName.trim() || DEFAULT_SITE_CONFIG.siteName,
    maintenanceMode: Boolean(input.maintenanceMode),
    registrationEnabled: Boolean(input.registrationEnabled),
    minDepositAmount: Number(input.minDepositAmount) || 50,
    maxDepositAmount: Number(input.maxDepositAmount) || 50000,
    orderEnabled: Boolean(input.orderEnabled),
    telegramChannelUrl: String(input.telegramChannelUrl || '').trim(),
    telegramChannelName:
      String(input.telegramChannelName || '').trim() || DEFAULT_SITE_CONFIG.telegramChannelName,
    telegramSupportId: String(input.telegramSupportId || '').trim(),
    telegramAdminId: String(input.telegramAdminId || '').trim(),
    telegramPopupEnabled: input.telegramPopupEnabled ?? true,
    updatedAt: nowIso,
  };

  const { error } = await supabase.from('admin_settings').upsert(
    {
      key: SITE_CONFIG_SETTING_KEY,
      value: payload,
      updated_at: nowIso,
    },
    { onConflict: 'key' }
  );

  if (error) {
    throw new Error(error.message);
  }

  // Best-effort mirror to Firestore settings/general
  void withTimeout(
    setDoc(
      doc(db, 'settings', 'general'),
      {
        ...payload,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    ).then(() => true),
    false
  );

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('vault:site-config-updated'));
  }

  return payload;
}

function getTelegramPopupSessionKey(uid?: string | null): string {
  return `vp_tg_popup_seen_${uid || 'guest'}`;
}

export function hasSeenTelegramPopupThisLogin(uid?: string | null): boolean {
  try {
    return sessionStorage.getItem(getTelegramPopupSessionKey(uid)) === '1';
  } catch {
    return false;
  }
}

export function markTelegramPopupSeenThisLogin(uid?: string | null): void {
  try {
    sessionStorage.setItem(getTelegramPopupSessionKey(uid), '1');
  } catch {
    // ignore storage errors
  }
}

export function clearTelegramPopupSession(uid?: string | null): void {
  try {
    sessionStorage.removeItem(getTelegramPopupSessionKey(uid));
    if (uid) {
      sessionStorage.removeItem(getTelegramPopupSessionKey(null));
    }
  } catch {
    // ignore storage errors
  }
}
