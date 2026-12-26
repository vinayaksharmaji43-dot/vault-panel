import { auth } from './firebase';
import { getApiBase } from './walletApi';
import {
  fetchAdminSettingKv,
  fetchPublicSettingKv,
  saveAdminSettingKv,
} from './adminSettingsClient';
import {
  getDefaultTutorialConfig,
  normalizeTutorialConfig,
  type TutorialConfig,
  type UserTutorialStatus,
} from './tutorialEngine';

export async function fetchTutorialConfig(): Promise<TutorialConfig> {
  try {
    const raw = await fetchPublicSettingKv<TutorialConfig>('tutorial_config');
    if (raw) {
      return normalizeTutorialConfig(raw);
    }
  } catch {
    // Fallback to default steps if endpoint is temporarily unavailable
  }
  return getDefaultTutorialConfig();
}

export async function fetchAdminTutorialConfig(): Promise<TutorialConfig> {
  try {
    const raw = await fetchAdminSettingKv<TutorialConfig>('tutorial_config');
    if (raw) {
      return normalizeTutorialConfig(raw);
    }
  } catch {
    // Fallback
  }
  return getDefaultTutorialConfig();
}

export async function saveAdminTutorialConfig(config: TutorialConfig): Promise<TutorialConfig> {
  const saved = await saveAdminSettingKv<TutorialConfig>('tutorial_config', config);
  const normalized = normalizeTutorialConfig(saved);
  window.dispatchEvent(new CustomEvent('vault:tutorial-config-updated', { detail: normalized }));
  return normalized;
}

export async function fetchUserTutorialStatus(): Promise<UserTutorialStatus | null> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (!idToken) return null;

  const res = await fetch(`${getApiBase()}/api/me/tutorial-status`, {
    headers: { Authorization: `Bearer ${idToken}` },
  }).catch(() => null);

  if (!res?.ok) return null;
  const json = (await res.json().catch(() => null)) as { data?: UserTutorialStatus } | null;
  return json?.data ?? null;
}

export async function markUserTutorialDone(
  action: 'complete' | 'skip'
): Promise<UserTutorialStatus | null> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (!idToken) return null;

  const res = await fetch(`${getApiBase()}/api/me/tutorial-status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ action }),
  }).catch(() => null);

  if (!res?.ok) return null;
  const json = (await res.json().catch(() => null)) as { data?: UserTutorialStatus } | null;
  return json?.data ?? null;
}

/**
 * Helper to trigger the Website Guide replay from anywhere inside the dashboard.
 */
export function triggerWebsiteGuideReplay(): void {
  window.dispatchEvent(new CustomEvent('vault:start-website-guide'));
}
