const SEEN_ORDER_IDS_STORAGE_KEY = 'vault_admin_seen_order_ids_v1';
const SEEN_INITIALIZED_KEY = 'vault_admin_seen_initialized_v1';
const MAX_STORED_IDS = 500;
export const ADMIN_ORDERS_ALERT_EVENT = 'vault:admin-orders-alert-sync';

export function readSeenOrderIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_ORDER_IDS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.map((id) => String(id)));
  } catch {
    return new Set();
  }
}

function writeSeenOrderIds(ids: Set<string>): void {
  try {
    const arr = Array.from(ids).slice(-MAX_STORED_IDS);
    localStorage.setItem(SEEN_ORDER_IDS_STORAGE_KEY, JSON.stringify(arr));
    localStorage.setItem(SEEN_INITIALIZED_KEY, '1');
    window.dispatchEvent(new CustomEvent(ADMIN_ORDERS_ALERT_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function isSeenOrderStorageInitialized(): boolean {
  try {
    return localStorage.getItem(SEEN_INITIALIZED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOrderIdsAsSeen(orderIds: string[]): void {
  if (!orderIds || orderIds.length === 0) return;
  const seen = readSeenOrderIds();
  let changed = false;
  for (const id of orderIds) {
    if (id && !seen.has(id)) {
      seen.add(id);
      changed = true;
    }
  }
  if (changed || !isSeenOrderStorageInitialized()) {
    writeSeenOrderIds(seen);
  }
}

function toTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'object' && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

/**
 * Seeds baseline seen orders on first visit so ancient historical orders
 * aren't flagged as brand new, while keeping recent/active orders visible as alerts.
 */
export function ensureOrderAlertBaseline(
  orders: Array<{ id: string; createdAt?: unknown; status?: string }>
): void {
  if (isSeenOrderStorageInitialized() || orders.length === 0) return;
  const cutoffMs = Date.now() - 30 * 60 * 1000;
  const seedIds: string[] = [];
  for (const ord of orders) {
    const createdMs = toTimestampMs(ord.createdAt);
    const isVeryRecent = createdMs > 0 && createdMs >= cutoffMs;
    const isPendingNow =
      ord.status === 'Pending' && createdMs > 0 && createdMs >= Date.now() - 2 * 60 * 60 * 1000;
    if (!isVeryRecent && !isPendingNow) {
      seedIds.push(ord.id);
    }
  }
  writeSeenOrderIds(new Set(seedIds));
}

export function getUnseenOrderIds(
  orders: Array<{ id: string; createdAt?: unknown; status?: string }>
): string[] {
  ensureOrderAlertBaseline(orders);
  const seen = readSeenOrderIds();
  return orders.filter((o) => !seen.has(o.id)).map((o) => o.id);
}

export function playNewOrderChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [659.25, 880, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.001, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.24);
    });
  } catch {
    // ignore browser autoplay restriction
  }
}
