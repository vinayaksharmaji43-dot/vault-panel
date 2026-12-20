/**
 * Client-Side Admin Notification Center & Web Push Subscription Helpers
 */

import { auth } from './firebase';
import { getApiBase } from './walletApi';
import type { AdminNotificationItem, AdminNotificationSettings } from '../types/admin';

async function getAdminHeaders(): Promise<Record<string, string>> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) throw new Error('Authentication required');
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchAdminNotifications(): Promise<{
  items: AdminNotificationItem[];
  unreadCount: number;
}> {
  const headers = await getAdminHeaders();
  const res = await fetch(`${getApiBase()}/api/admin/notifications`, { headers });
  const json = (await res.json().catch(() => null)) as {
    items?: AdminNotificationItem[];
    unreadCount?: number;
    error?: string;
  } | null;
  if (!res.ok) {
    throw new Error(json?.error || 'Failed to load admin notifications');
  }
  return {
    items: Array.isArray(json?.items) ? json.items : [],
    unreadCount: Number(json?.unreadCount || 0),
  };
}

export async function markAdminNotificationRead(params: {
  id?: string;
  markAll?: boolean;
}): Promise<{ items: AdminNotificationItem[]; unreadCount: number }> {
  const headers = await getAdminHeaders();
  const res = await fetch(`${getApiBase()}/api/admin/notifications/read`, {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const json = (await res.json().catch(() => null)) as {
    items?: AdminNotificationItem[];
    unreadCount?: number;
    error?: string;
  } | null;
  if (!res.ok) {
    throw new Error(json?.error || 'Failed to update notification state');
  }
  return {
    items: Array.isArray(json?.items) ? json.items : [],
    unreadCount: Number(json?.unreadCount || 0),
  };
}

export async function fetchAdminNotificationSettings(): Promise<AdminNotificationSettings> {
  const headers = await getAdminHeaders();
  const res = await fetch(`${getApiBase()}/api/admin/notifications/settings`, { headers });
  const json = (await res.json().catch(() => null)) as {
    data?: AdminNotificationSettings;
    error?: string;
  } | null;
  if (!res.ok || !json?.data) {
    throw new Error(json?.error || 'Failed to load notification settings');
  }
  return json.data;
}

export async function saveAdminNotificationSettingsClient(
  settings: AdminNotificationSettings
): Promise<AdminNotificationSettings> {
  const headers = await getAdminHeaders();
  const res = await fetch(`${getApiBase()}/api/admin/notifications/settings`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      newOrders: settings.newOrders,
      newTickets: settings.newTickets,
      ticketReplies: settings.ticketReplies,
      newDeposits: settings.newDeposits,
      orderCompleted: settings.orderCompleted,
      orderCancelled: settings.orderCancelled,
      orderFailed: settings.orderFailed,
      systemAlerts: settings.systemAlerts,
    }),
  });
  const json = (await res.json().catch(() => null)) as {
    data?: AdminNotificationSettings;
    error?: string;
  } | null;
  if (!res.ok || !json?.data) {
    throw new Error(json?.error || 'Failed to save notification settings');
  }
  return json.data;
}

export interface PushStatusSummary {
  browserSupported: boolean;
  permission: NotificationPermission | 'unsupported';
  serverSupported: boolean;
  subscribedOnThisDevice: boolean;
  subscribedCount: number;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isWebPushBrowserSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function getAdminPushStatus(): Promise<PushStatusSummary> {
  const browserSupported = isWebPushBrowserSupported();
  const permission: NotificationPermission | 'unsupported' =
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported';

  let serverSupported = false;
  let subscribedCount = 0;
  let deviceEndpoints: string[] = [];

  try {
    const headers = await getAdminHeaders();
    const res = await fetch(`${getApiBase()}/api/admin/notifications/push-config`, { headers });
    if (res.ok) {
      const json = (await res.json()) as {
        data?: {
          supported: boolean;
          publicKey: string | null;
          subscribedCount: number;
          deviceEndpoints: string[];
        };
      };
      serverSupported = Boolean(json.data?.supported);
      subscribedCount = Number(json.data?.subscribedCount || 0);
      deviceEndpoints = Array.isArray(json.data?.deviceEndpoints) ? json.data.deviceEndpoints : [];
    }
  } catch {
    // ignore
  }

  let subscribedOnThisDevice = false;
  if (browserSupported && permission === 'granted') {
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      const sub = await reg?.pushManager.getSubscription();
      if (sub && deviceEndpoints.includes(sub.endpoint)) {
        subscribedOnThisDevice = true;
      }
    } catch {
      // ignore
    }
  }

  return {
    browserSupported,
    permission,
    serverSupported,
    subscribedOnThisDevice,
    subscribedCount,
  };
}

export async function enableAdminPushOnDevice(): Promise<{ subscribedCount: number }> {
  if (!isWebPushBrowserSupported()) {
    throw new Error(
      'Web Push is not supported in this browser. On iOS, add this site to your Home Screen first.'
    );
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notification permission was denied in your browser.');
  }

  const headers = await getAdminHeaders();
  const cfgRes = await fetch(`${getApiBase()}/api/admin/notifications/push-config`, { headers });
  const cfgJson = (await cfgRes.json().catch(() => null)) as {
    data?: { supported: boolean; publicKey: string | null };
    error?: string;
  } | null;
  if (!cfgRes.ok || !cfgJson?.data?.publicKey) {
    throw new Error(cfgJson?.error || 'Push server VAPID key is not available.');
  }

  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const appServerKey = urlBase64ToUint8Array(cfgJson.data.publicKey);
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey.buffer as ArrayBuffer,
    });
  }

  const subJson = subscription.toJSON();
  if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
    throw new Error('Browser failed to generate push subscription keys.');
  }

  const ua = navigator.userAgent || '';
  const deviceLabel = /Android/i.test(ua)
    ? 'Android Chrome'
    : /iPhone|iPad/i.test(ua)
    ? 'iOS Web App'
    : /Edg\//i.test(ua)
    ? 'Desktop Edge'
    : /Firefox/i.test(ua)
    ? 'Desktop Firefox'
    : 'Desktop Chrome';

  const saveRes = await fetch(`${getApiBase()}/api/admin/notifications/subscribe`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      endpoint: subJson.endpoint,
      keys: {
        p256dh: subJson.keys.p256dh,
        auth: subJson.keys.auth,
      },
      deviceLabel,
    }),
  });
  const saveJson = (await saveRes.json().catch(() => null)) as {
    data?: { subscribedCount: number };
    error?: string;
  } | null;
  if (!saveRes.ok) {
    throw new Error(saveJson?.error || 'Failed to save push subscription.');
  }

  return { subscribedCount: Number(saveJson?.data?.subscribedCount || 1) };
}

export async function disableAdminPushOnDevice(): Promise<void> {
  if (!isWebPushBrowserSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration('/sw.js');
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;

  const endpoint = sub.endpoint;
  await sub.unsubscribe().catch(() => undefined);

  const headers = await getAdminHeaders();
  await fetch(`${getApiBase()}/api/admin/notifications/unsubscribe`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ endpoint }),
  }).catch(() => undefined);
}

export async function sendTestAdminPushClient(): Promise<{ sent: number; failed: number; removed: number }> {
  const headers = await getAdminHeaders();
  const res = await fetch(`${getApiBase()}/api/admin/notifications/test-push`, {
    method: 'POST',
    headers,
    body: JSON.stringify({}),
  });
  const json = (await res.json().catch(() => null)) as {
    data?: { sent: number; failed: number; removed: number };
    error?: string;
  } | null;
  if (!res.ok || !json?.data) {
    throw new Error(json?.error || 'Failed to send test push');
  }
  return json.data;
}
