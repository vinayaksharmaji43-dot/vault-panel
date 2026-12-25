const DEFAULT_WORKER_API_BASE = 'https://vault-panel.successblueprint.workers.dev';
const REGISTERED_DEVICE_KEY = 'vp_has_registered_account';

/**
 * Resolves the backend API base URL for static vs Worker/local deployments.
 */
export function getApiBase(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;

  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    // Same-origin works directly on local Node server or Cloudflare Workers
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.workers.dev')
    ) {
      return '';
    }
    // Static hosting (e.g., onrender.com, github.io) routes /api/* to the live Worker backend
    return DEFAULT_WORKER_API_BASE;
  }

  return '';
}

/**
 * Records in localStorage that this device has completed registration at least once.
 */
export function markRegisteredOnDevice(): void {
  try {
    localStorage.setItem(REGISTERED_DEVICE_KEY, '1');
  } catch {
    // ignore storage restriction
  }
}

/**
 * Checks localStorage to determine whether a visitor has previously registered on this device.
 */
export function hasRegisteredOnDevice(): boolean {
  try {
    if (localStorage.getItem(REGISTERED_DEVICE_KEY) === '1') {
      return true;
    }
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('vp_reg_') && localStorage.getItem(k) === '1') {
        localStorage.setItem(REGISTERED_DEVICE_KEY, '1');
        return true;
      }
    }
  } catch {
    // ignore
  }
  return false;
}
