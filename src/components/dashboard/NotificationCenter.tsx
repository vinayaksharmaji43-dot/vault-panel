import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  Megaphone,
  ShoppingBag,
  Wallet,
  Shield,
  CheckCheck,
  ArrowUpRight,
  Clock,
} from 'lucide-react';
import { collection, doc, getDocs, query, updateDoc, where } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { fetchActiveAnnouncements } from '../../lib/announcementApi';
import { formatCurrency, formatDate } from '../../lib/formatters';
import type { NotificationDoc, OrderDoc, TransactionDoc } from '../../types/dashboard';
import type { SiteAnnouncement } from '../../lib/announcementEngine';

interface NotificationCenterProps {
  userId?: string;
  orders: OrderDoc[];
  transactions: TransactionDoc[];
}

interface FeedItem {
  id: string;
  firestoreDocId?: string;
  isUserOwnedFirestore?: boolean;
  category: 'announcement' | 'order' | 'wallet' | 'system';
  title: string;
  message: string;
  createdAt?: unknown;
  timeMs: number;
  read: boolean;
  link: string;
  badge?: string;
}

function getTimeMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof (val as { toDate?: () => Date })?.toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().getTime();
  }
  if (typeof (val as { seconds?: number })?.seconds === 'number') {
    return (val as { seconds: number }).seconds * 1000;
  }
  return 0;
}

function getReadStorageKey(uid?: string): string {
  return `vp_notif_read_${uid || 'guest'}`;
}

function readLocalReadSet(uid?: string): Set<string> {
  try {
    const raw = localStorage.getItem(getReadStorageKey(uid));
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveLocalReadSet(set: Set<string>, uid?: string): void {
  try {
    const recent = Array.from(set).slice(-150);
    localStorage.setItem(getReadStorageKey(uid), JSON.stringify(recent));
  } catch {
    // ignore
  }
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  userId,
  orders,
  transactions,
}) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'all' | 'announcement' | 'activity'>('all');
  const [firestoreNotifs, setFirestoreNotifs] = useState<NotificationDoc[]>([]);
  const [announcements, setAnnouncements] = useState<SiteAnnouncement[]>([]);
  const [localReadIds, setLocalReadIds] = useState<Set<string>>(() => readLocalReadSet(userId));

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLocalReadIds(readLocalReadSet(userId));
  }, [userId]);

  const loadNotificationsAndAnnouncements = useCallback(async () => {
    if (!userId) return;

    const [annRes, fsRes] = await Promise.all([
      fetchActiveAnnouncements({ userId }).catch(() => ({
        announcements: [] as SiteAnnouncement[],
        dismissedMap: {},
      })),
      Promise.all([
        getDocs(query(collection(db, 'notifications'), where('userId', '==', userId))),
        getDocs(query(collection(db, 'notifications'), where('broadcast', '==', true))),
      ]).catch(() => null),
    ]);

    setAnnouncements(annRes.announcements || []);

    if (fsRes) {
      const [userSnap, broadcastSnap] = fsRes;
      const map = new Map<string, NotificationDoc>();
      [...userSnap.docs, ...broadcastSnap.docs].forEach((d) => {
        map.set(d.id, { id: d.id, ...(d.data() as Omit<NotificationDoc, 'id'>) });
      });
      setFirestoreNotifs(Array.from(map.values()));
    }
  }, [userId]);

  useEffect(() => {
    void loadNotificationsAndAnnouncements();
    const onUpdated = () => void loadNotificationsAndAnnouncements();
    window.addEventListener('vault:announcements-updated', onUpdated);
    window.addEventListener('vault:wallet-updated', onUpdated);
    return () => {
      window.removeEventListener('vault:announcements-updated', onUpdated);
      window.removeEventListener('vault:wallet-updated', onUpdated);
    };
  }, [loadNotificationsAndAnnouncements]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const feedItems = useMemo<FeedItem[]>(() => {
    const list: FeedItem[] = [];

    // 1. Active platform announcements
    for (const ann of announcements) {
      const id = `ann-${ann.id}`;
      list.push({
        id,
        category: 'announcement',
        title: ann.title,
        message: ann.message,
        createdAt: ann.startsAt || ann.createdAt,
        timeMs: getTimeMs(ann.updatedAt || ann.createdAt),
        read: localReadIds.has(id),
        link: ann.ctaUrl || '/dashboard/notifications',
        badge: ann.badge !== 'NONE' ? ann.badge : undefined,
      });
    }

    // 2. Firestore notifications (order, payment, announcement, admin)
    for (const n of firestoreNotifs) {
      const id = `fs-${n.id}`;
      const isOwned = n.userId === userId;
      const isRead = isOwned ? Boolean(n.read) : Boolean(n.read) || localReadIds.has(id);
      list.push({
        id,
        firestoreDocId: n.id,
        isUserOwnedFirestore: isOwned,
        category:
          n.type === 'announcement'
            ? 'announcement'
            : n.type === 'payment'
            ? 'wallet'
            : n.type === 'order'
            ? 'order'
            : 'system',
        title: n.title,
        message: n.message,
        createdAt: n.createdAt,
        timeMs: getTimeMs(n.createdAt),
        read: isRead,
        link:
          n.type === 'payment'
            ? '/dashboard/wallet'
            : n.type === 'order'
            ? '/dashboard/orders'
            : '/dashboard/notifications',
      });
    }

    // 3. Real latest Order updates (top 5)
    for (const o of orders.slice(0, 5)) {
      const id = `ord-${o.id}-${o.status}`;
      list.push({
        id,
        category: 'order',
        title: `Order #${o.orderId} • ${o.status}`,
        message: `${o.serviceName} (${o.quantity.toLocaleString()} qty)`,
        createdAt: o.updatedAt || o.createdAt,
        timeMs: getTimeMs(o.updatedAt || o.createdAt),
        read: localReadIds.has(id),
        link: '/dashboard/orders',
      });
    }

    // 4. Real latest Wallet transactions (top 5)
    for (const tx of transactions.slice(0, 5)) {
      const id = `tx-${tx.id}-${tx.status}`;
      list.push({
        id,
        category: 'wallet',
        title: `${tx.type} ${tx.status} • ${formatCurrency(tx.amount)}`,
        message: tx.description || `Transaction #${tx.transactionId}`,
        createdAt: tx.createdAt,
        timeMs: getTimeMs(tx.createdAt),
        read: localReadIds.has(id),
        link: '/dashboard/transactions',
      });
    }

    return list.sort((a, b) => b.timeMs - a.timeMs);
  }, [announcements, firestoreNotifs, orders, transactions, localReadIds, userId]);

  const unreadCount = useMemo(
    () => feedItems.filter((item) => !item.read).length,
    [feedItems]
  );

  const visibleItems = useMemo(() => {
    if (tab === 'announcement') {
      return feedItems.filter((i) => i.category === 'announcement');
    }
    if (tab === 'activity') {
      return feedItems.filter((i) => i.category === 'order' || i.category === 'wallet');
    }
    return feedItems;
  }, [feedItems, tab]);

  const markItemRead = async (item: FeedItem) => {
    if (item.read) return;
    if (item.isUserOwnedFirestore && item.firestoreDocId) {
      setFirestoreNotifs((prev) =>
        prev.map((n) => (n.id === item.firestoreDocId ? { ...n, read: true } : n))
      );
      updateDoc(doc(db, 'notifications', item.firestoreDocId), { read: true }).catch(
        () => undefined
      );
    } else {
      setLocalReadIds((prev) => {
        const next = new Set(prev);
        next.add(item.id);
        saveLocalReadSet(next, userId);
        return next;
      });
    }
  };

  const markAllRead = async () => {
    const nextLocal = new Set(localReadIds);
    const ownedToMark: string[] = [];

    for (const item of feedItems) {
      if (!item.read) {
        if (item.isUserOwnedFirestore && item.firestoreDocId) {
          ownedToMark.push(item.firestoreDocId);
        } else {
          nextLocal.add(item.id);
        }
      }
    }

    setLocalReadIds(nextLocal);
    saveLocalReadSet(nextLocal, userId);

    if (ownedToMark.length > 0) {
      setFirestoreNotifs((prev) =>
        prev.map((n) => (ownedToMark.includes(n.id) ? { ...n, read: true } : n))
      );
      Promise.all(
        ownedToMark.map((id) =>
          updateDoc(doc(db, 'notifications', id), { read: true }).catch(() => undefined)
        )
      ).catch(() => undefined);
    }
  };

  const renderIcon = (cat: FeedItem['category']) => {
    switch (cat) {
      case 'announcement':
        return <Megaphone className="w-4 h-4 text-blue-400" />;
      case 'order':
        return <ShoppingBag className="w-4 h-4 text-cyan-400" />;
      case 'wallet':
        return <Wallet className="w-4 h-4 text-emerald-400" />;
      default:
        return <Shield className="w-4 h-4 text-indigo-400" />;
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void loadNotificationsAndAnnouncements();
        }}
        aria-label="Open Notification Center"
        className="relative p-2 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-800 hover:border-blue-500/40 text-slate-300 hover:text-white transition-all cursor-pointer active:scale-95"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-r from-blue-500 to-cyan-500 text-[10px] font-extrabold text-white flex items-center justify-center shadow-md shadow-blue-500/40 border border-slate-950">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 rounded-2xl bg-slate-950/95 backdrop-blur-xl border border-blue-500/30 shadow-[0_20px_60px_-15px_rgba(37,99,235,0.4)] z-50 overflow-hidden animate-dropdown-in">
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-800/80 bg-slate-900/60 flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <span>Notification Center</span>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-blue-500/20 border border-blue-400/30 text-[10px] font-bold text-blue-300">
                    {unreadCount} new
                  </span>
                )}
              </div>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-300 hover:text-white cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {/* Filter Tabs */}
          <div className="px-3 py-2 border-b border-slate-800/70 flex items-center gap-1.5 bg-slate-950">
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'announcement', label: 'Announcements' },
                { key: 'activity', label: 'Orders & Wallet' },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  tab === t.key
                    ? 'bg-blue-600/25 text-blue-200 border border-blue-500/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* List */}
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/60">
            {visibleItems.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-1.5">
                <Bell className="w-8 h-8 text-slate-600 mx-auto" />
                <div className="text-xs font-bold text-white">All caught up</div>
                <p className="text-[11px] text-slate-400">
                  Announcements, order updates, and wallet alerts appear here.
                </p>
              </div>
            ) : (
              visibleItems.slice(0, 20).map((item) => {
                const isExternal = item.link.startsWith('http');
                const inner = (
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                      {renderIcon(item.category)}
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white truncate">
                          {item.title}
                        </span>
                        {!item.read && (
                          <span className="w-2 h-2 rounded-full bg-blue-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-300 line-clamp-2 leading-relaxed">
                        {item.message}
                      </p>
                      <div className="flex items-center gap-2 pt-0.5 text-[10px] text-slate-500">
                        {item.badge && (
                          <span className="px-1.5 py-0.2 rounded bg-blue-500/20 text-blue-300 font-bold">
                            {item.badge}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-2.5 h-2.5" />
                          {item.createdAt ? formatDate(item.createdAt as any) : 'Recent'}
                        </span>
                      </div>
                    </div>
                  </div>
                );

                return isExternal ? (
                  <a
                    key={item.id}
                    href={item.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      void markItemRead(item);
                      setOpen(false);
                    }}
                    className={`block px-4 py-3 transition-colors ${
                      item.read ? 'hover:bg-slate-900/60' : 'bg-blue-500/[0.06] hover:bg-blue-500/[0.12]'
                    }`}
                  >
                    {inner}
                  </a>
                ) : (
                  <Link
                    key={item.id}
                    to={item.link}
                    onClick={() => {
                      void markItemRead(item);
                      setOpen(false);
                    }}
                    className={`block px-4 py-3 transition-colors ${
                      item.read ? 'hover:bg-slate-900/60' : 'bg-blue-500/[0.06] hover:bg-blue-500/[0.12]'
                    }`}
                  >
                    {inner}
                  </Link>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="px-4 py-2.5 border-t border-slate-800/80 bg-slate-900/50 flex items-center justify-between">
            <Link
              to="/dashboard/notifications"
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-300 hover:text-cyan-300"
            >
              <span>Open Full Notifications</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
};
