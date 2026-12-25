/**
 * Site Platform Configuration & Telegram Community Settings
 *
 * Stored in Supabase `admin_settings` (`key = 'site_platform_config'`) with
 * bounded-timeout Firestore sync so Admin Settings and Login Telegram Popups
 * work reliably across static and serverless deployments.
 */

import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { fetchPublicSettingKv, saveAdminSettingKv } from './adminSettingsClient';
import {
  SITE_CONFIG_SETTING_KEY,
  DEFAULT_SITE_CONFIG,
  normalizeTelegramLink,
  formatTelegramDisplay,
  getEffectiveSupportTelegram,
  type SitePlatformConfig,
} from './siteConfigHelpers';

export {
  SITE_CONFIG_SETTING_KEY,
  DEFAULT_SITE_CONFIG,
  normalizeTelegramLink,
  formatTelegramDisplay,
  getEffectiveSupportTelegram,
  type SitePlatformConfig,
};

const FIRESTORE_TIMEOUT_MS = 2500;

function withTimeout<T>(promise: Promise<T>, fallback: T, ms = FIRESTORE_TIMEOUT_MS): Promise<T> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

export async function fetchSitePlatformConfig(): Promise<SitePlatformConfig> {
  try {
    const dataValue = await fetchPublicSettingKv<Partial<SitePlatformConfig>>(
      SITE_CONFIG_SETTING_KEY
    );

    if (dataValue && typeof dataValue === 'object') {
      const v = dataValue;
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

  await saveAdminSettingKv(SITE_CONFIG_SETTING_KEY, payload);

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
