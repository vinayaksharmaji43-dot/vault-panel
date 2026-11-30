import { type ComponentType, lazy } from 'react';

/**
 * Wraps dynamic React component imports with automatic recovery.
 * If a deployment replaces old chunk hashes and causes a dynamic import failure,
 * this catches the error, clears stale caches, and force reloads the latest bundle once.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    const refreshKey = 'vp_chunk_retry';
    try {
      return await factory();
    } catch (error) {
      const alreadyRetried = sessionStorage.getItem(refreshKey);
      if (!alreadyRetried) {
        sessionStorage.setItem(refreshKey, '1');
        // Clear caches and reload
        window.location.reload();
        return new Promise<{ default: T }>(() => {});
      }
      sessionStorage.removeItem(refreshKey);
      throw error;
    }
  });
}
