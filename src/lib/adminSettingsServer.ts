/**
 * Server-Side Allowlisted Admin Settings & Service CRUD Helpers
 * Pure TypeScript (no DOM/Node-only dependencies).
 * Used by both server.mjs (Render) and src/worker/index.ts (Cloudflare Workers)
 * so Admin Panel pages never hit browser-side Supabase RLS errors.
 */

import { readAdminSetting, writeAdminSetting, type FamPayEnv } from './famappGateway.ts';
import {
  getDefaultTutorialConfig,
  normalizeTutorialConfig,
  TutorialConfigSchema,
} from './tutorialEngine.ts';

export const PUBLIC_SETTING_KEYS = new Set([
  'site_platform_config',
  'pricing',
  'notifications_feed',
  'hidden_categories',
  'featured_services',
  'tutorial_config',
]);

export const ADMIN_SETTING_KEYS = new Set([
  'site_platform_config',
  'pricing',
  'notifications_feed',
  'support_tickets',
  'hidden_categories',
  'featured_services',
  'tutorial_config',
]);

export async function getPublicSettingKv(
  env: FamPayEnv,
  key: string
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  if (!PUBLIC_SETTING_KEYS.has(key)) {
    return { statusCode: 403, body: { status: 'error', error: 'Setting key is not public' } };
  }
  const value = await readAdminSetting<unknown>(env, key);
  if (key === 'tutorial_config') {
    const normalized = value ? normalizeTutorialConfig(value) : getDefaultTutorialConfig();
    return { statusCode: 200, body: { status: 'success', data: normalized } };
  }
  return { statusCode: 200, body: { status: 'success', data: value } };
}

export async function getAdminSettingKv(
  env: FamPayEnv,
  key: string
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  if (!ADMIN_SETTING_KEYS.has(key)) {
    return { statusCode: 403, body: { status: 'error', error: 'Unsupported setting key' } };
  }
  const value = await readAdminSetting<unknown>(env, key);
  if (key === 'tutorial_config') {
    const normalized = value ? normalizeTutorialConfig(value) : getDefaultTutorialConfig();
    return { statusCode: 200, body: { status: 'success', data: normalized } };
  }
  return { statusCode: 200, body: { status: 'success', data: value } };
}

export async function saveAdminSettingKv(
  env: FamPayEnv,
  key: string,
  value: unknown
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  if (!ADMIN_SETTING_KEYS.has(key)) {
    return { statusCode: 403, body: { status: 'error', error: 'Unsupported setting key' } };
  }
  if (key === 'tutorial_config') {
    const parsed = TutorialConfigSchema.safeParse(value);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || 'Invalid tutorial configuration';
      return { statusCode: 400, body: { status: 'error', error: msg } };
    }
    const toSave = {
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    await writeAdminSetting(env, key, toSave);
    return { statusCode: 200, body: { status: 'success', data: toSave } };
  }
  await writeAdminSetting(env, key, value);
  return { statusCode: 200, body: { status: 'success', data: value } };
}
