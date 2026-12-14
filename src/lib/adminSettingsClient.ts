import { auth } from './firebase';

function getApiBase(): string {
  return (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
}

export async function fetchPublicSettingKv<T>(key: string): Promise<T | null> {
  const res = await fetch(
    `${getApiBase()}/api/public/settings-kv?key=${encodeURIComponent(key)}`
  ).catch(() => null);
  if (!res?.ok) return null;
  const json = (await res.json().catch(() => null)) as { data?: T } | null;
  return json?.data ?? null;
}

export async function fetchAdminSettingKv<T>(key: string): Promise<T | null> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (!idToken) return null;
  const res = await fetch(
    `${getApiBase()}/api/admin/settings-kv?key=${encodeURIComponent(key)}`,
    {
      headers: { Authorization: `Bearer ${idToken}` },
    }
  ).catch(() => null);
  if (!res?.ok) return null;
  const json = (await res.json().catch(() => null)) as { data?: T } | null;
  return json?.data ?? null;
}

export async function saveAdminSettingKv<T>(key: string, value: T): Promise<T> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  if (!idToken) {
    throw new Error('Authentication required. Please sign in as admin.');
  }
  const res = await fetch(`${getApiBase()}/api/admin/settings-kv`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ key, value }),
  });
  const json = (await res.json().catch(() => null)) as { data?: T; error?: string } | null;
  if (!res.ok) {
    throw new Error(json?.error || `Failed to save setting (${res.status})`);
  }
  return (json?.data ?? value) as T;
}
