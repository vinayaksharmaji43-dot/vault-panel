export const SITE_CONFIG_SETTING_KEY = 'site_platform_config';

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
