import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  AlertCircle,
  Megaphone,
  ShoppingBag,
  Wallet,
  Shield,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatDate } from '../../lib/formatters';
import { fetchActiveAnnouncements } from '../../lib/announcementApi';
import {
  fetchUserNotifications,
  markUserOwnedNotificationRead,
  readLocalNotificationReadSet,
  saveLocalNotificationReadSet,
} from '../../lib/notificationsApi';
import { TableSkeleton } from '../../components/dashboard/LoadingSkeleton';
import type { NotificationDoc } from '../../types/dashboard';

export const NotificationsPage: React.FC = () => {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<NotificationDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function fetchNotifications() {
      if (!user) return;
      setLoading(true);
      setError(null);
      try {
        const [userNotifs, annResult] = await Promise.all([
          fetchUserNotifications(user.uid).catch(() => [] as NotificationDoc[]),
          fetchActiveAnnouncements({ userId: user.uid }).catch(() => ({
            announcements: [],
            dismissedMap: {},
          })),
        ]);

        if (!active) return;

        const localReadIds = readLocalNotificationReadSet(user.uid);
        const map = new Map<string, NotificationDoc>();

        for (const ann of annResult.announcements) {
          const id = `ann-${ann.id}`;
          map.set(id, {
            id,
            userId: null,
            broadcast: true,
            type: 'announcement',
            title: ann.title,
            message: ann.message,
            read: localReadIds.has(id),
            createdAt: ann.startsAt || ann.createdAt,
          });
        }

        for (const n of userNotifs) {
          const isOwned = n.userId === user.uid;
          map.set(n.id, {
            ...n,
            read: isOwned
              ? Boolean(n.read)
              : Boolean(n.read) || localReadIds.has(`fs-${n.id}`),
          });
        }

        const list = Array.from(map.values());
        list.sort((a, b) => {
          const toMs = (v: unknown) => {
            if (typeof v === 'string') return Date.parse(v) || 0;
            if (typeof (v as { toDate?: () => Date })?.toDate === 'function') {
              return (v as { toDate: () => Date }).toDate().getTime();
            }
            if (typeof (v as { seconds?: number })?.seconds === 'number') {
              return (v as { seconds: number }).seconds * 1000;
            }
            return 0;
          };
          return toMs(b.createdAt) - toMs(a.createdAt);
        });
        setNotifications(list);
      } catch (err) {
        if (active) {
          setError((err as Error)?.message || 'Failed to load notifications.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void fetchNotifications();
    const onUpdated = () => void fetchNotifications();
    window.addEventListener('vault:notifications-updated', onUpdated);
    window.addEventListener('vault:announcements-updated', onUpdated);
    return () => {
      active = false;
      window.removeEventListener('vault:notifications-updated', onUpdated);
      window.removeEventListener('vault:announcements-updated', onUpdated);
    };
  }, [user]);

  const handleMarkAsRead = async (notif: NotificationDoc) => {
    if (!user || notif.read) return;
    setNotifications((prev) =>
      prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
    );

    if (notif.userId === user.uid) {
      await markUserOwnedNotificationRead(notif.id, user.uid);
    } else {
      const localKey = notif.id.startsWith('ann-') ? notif.id : `fs-${notif.id}`;
      const nextSet = readLocalNotificationReadSet(user.uid);
      nextSet.add(localKey);
      saveLocalNotificationReadSet(nextSet, user.uid);
    }
  };

  const getIcon = (type: NotificationDoc['type']) => {
    switch (type) {
      case 'order':
        return <ShoppingBag className="w-4 h-4 text-cyan-400" />;
      case 'payment':
        return <Wallet className="w-4 h-4 text-emerald-400" />;
      case 'announcement':
        return <Megaphone className="w-4 h-4 text-blue-400" />;
      default:
        return <Shield className="w-4 h-4 text-indigo-400" />;
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Notifications</h2>
        <p className="text-xs sm:text-sm text-slate-400">
          Order updates, payment alerts, announcements, and admin notifications.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={4} />
      ) : notifications.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-12 text-center">
          <Bell className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <h3 className="text-base font-bold text-white mb-1">You&apos;re all caught up</h3>
          <p className="text-xs sm:text-sm text-slate-400">
            Notifications about your orders, payments, and announcements will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((notif) => (
            <div
              key={notif.id}
              className={`rounded-2xl border p-5 flex items-start justify-between gap-4 transition-colors ${
                notif.read
                  ? 'bg-slate-900/40 border-slate-800/80'
                  : 'bg-slate-900/90 border-indigo-500/30'
              }`}
            >
              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center flex-shrink-0 mt-0.5">
                  {getIcon(notif.type)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-bold text-white">{notif.title}</h4>
                    {!notif.read && (
                      <span className="w-2 h-2 rounded-full bg-cyan-400" />
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-300 mt-1 whitespace-pre-line">{notif.message}</p>
                  <span className="text-[11px] text-slate-400 block mt-2">
                    {formatDate(notif.createdAt)}
                  </span>
                </div>
              </div>

              {!notif.read && (
                <button
                  type="button"
                  onClick={() => void handleMarkAsRead(notif)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 flex-shrink-0 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Mark read</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
