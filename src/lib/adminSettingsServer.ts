/**
 * Server-Side Allowlisted Admin Settings & Service CRUD Helpers
 * Pure TypeScript (no DOM/Node-only dependencies).
 * Used by both server.mjs (Render) and src/worker/index.ts (Cloudflare Workers)
 * so Admin Panel pages never hit browser-side Supabase RLS errors.
 */

import { readAdminSetting, writeAdminSetting, type FamPayEnv } from './famappGateway.ts';

export const PUBLIC_SETTING_KEYS = new Set([
  'site_platform_config',
  'pricing',
  'notifications_feed',
  'hidden_categories',
  'featured_services',
]);

export const ADMIN_SETTING_KEYS = new Set([
  'site_platform_config',
  'pricing',
  'notifications_feed',
  'support_tickets',
  'hidden_categories',
  'featured_services',
]);

export async function getPublicSettingKv(
  env: FamPayEnv,
  key: string
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  if (!PUBLIC_SETTING_KEYS.has(key)) {
    return { statusCode: 403, body: { status: 'error', error: 'Setting key is not public' } };
  }
  const value = await readAdminSetting<unknown>(env, key);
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
  await writeAdminSetting(env, key, value);
  return { statusCode: 200, body: { status: 'success', data: value } };
}
