import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  ClipboardList,
  CreditCard,
  LifeBuoy,
  Settings,
  Sparkles,
} from 'lucide-react';
import {
  disableAdminPushOnDevice,
  enableAdminPushOnDevice,
  fetchAdminNotifications,
  getAdminPushStatus,
  markAdminNotificationRead,
  type PushStatusSummary,
} from '../../lib/adminNotificationsClient';
import { formatDate } from '../../lib/formatters';
import type { AdminNotificationCategory, AdminNotificationItem } from '../../types/admin';

const CATEGORY_TABS: Array<{ key: 'all' | AdminNotificationCategory; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'orders', label: 'Orders' },
  { key: 'tickets', label: 'Tickets' },
  { key: 'deposits', label: 'Deposits' },
  { key: 'system', label: 'System' },
];

function getCategoryIcon(item: AdminNotificationItem) {
  if (item.category === 'orders') {
    if (item.type === 'order_failed' || item.type === 'order_cancelled') {
      return {
        icon: AlertTriangle,
        box: 'bg-rose-500/15 border-rose-500/35 text-rose-400',
      };
    }
    return {
      icon: ClipboardList,
      box: 'bg-[#2B3BFF]/20 border-[#5265FF]/40 text-[#7185FF]',
    };
  }
  if (item.category === 'tickets') {
    return {
      icon: LifeBuoy,
      box: 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300',
    };
  }
  if (item.category === 'deposits') {
    return {
      icon: CreditCard,
      box: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300',
    };
  }
  return {
    icon: Sparkles,
    box: 'bg-amber-500/15 border-amber-500/35 text-amber-300',
  };
}

export const AdminNotificationBell: React.FC = () => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AdminNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [activeCategory, setActiveCategory] = useState<'all' | AdminNotificationCategory>('all');
  const [loading, setLoading] = useState(false);
  const [pushStatus, setPushStatus] = useState<PushStatusSummary | null>(null);
  const [togglingPush, setTogglingPush] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const refreshNotifications = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const res = await fetchAdminNotifications();
      setItems(res.items);
      setUnreadCount(res.unreadCount);
    } catch {
      // silent background refresh
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  const refreshPushStatus = useCallback(async () => {
    const status = await getAdminPushStatus().catch(() => null);
    if (status) setPushStatus(status);
  }, []);

  useEffect(() => {
    void refreshNotifications(true);
    void refreshPushStatus();

    const interval = window.setInterval(() => {
      void refreshNotifications(false);
    }, 8000);

    const onFocus = () => void refreshNotifications(false);
    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshNotifications(false);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [refreshNotifications, refreshPushStatus]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const handleToggleOpen = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void refreshNotifications(false);
      void refreshPushStatus();
    }
  };

  const handleItemClick = async (item: AdminNotificationItem) => {
    setOpen(false);
    if (!item.read) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
      void markAdminNotificationRead({ id: item.id }).catch(() => undefined);
    }
    navigate(item.targetRoute || '/admin');
  };

  const handleMarkAllRead = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    await markAdminNotificationRead({ markAll: true }).catch(() => undefined);
  };

  const handleTogglePush = async () => {
    if (togglingPush) return;
    setTogglingPush(true);
    setPushFeedback(null);
    try {
      if (pushStatus?.subscribedOnThisDevice) {
        await disableAdminPushOnDevice();
        setPushFeedback('Push disabled on this device.');
      } else {
        await enableAdminPushOnDevice();
        setPushFeedback('Push enabled on this device!');
      }
      await refreshPushStatus();
    } catch (err: any) {
      setPushFeedback(err?.message || 'Unable to update push setting.');
    } finally {
      setTogglingPush(false);
    }
  };

  const filteredItems =
    activeCategory === 'all' ? items : items.filter((n) => n.category === activeCategory);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label="Admin notifications"
        className="relative p-2 rounded-xl bg-[#0B0D1A] hover:bg-[#13172E] border border-[#2B3BFF]/35 text-slate-200 hover:text-white transition-all cursor-pointer shadow-sm"
      >
        <Bell className={`w-4 h-4 ${unreadCount > 0 ? 'text-[#7185FF]' : ''}`} />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-r from-[#2B3BFF] to-[#5265FF] text-white text-[10px] font-bold flex items-center justify-center shadow-[0_0_12px_rgba(43,59,255,0.8)] ring-2 ring-slate-950">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[340px] sm:w-[400px] max-w-[calc(100vw-1.5rem)] rounded-2xl bg-[#0B0D1A]/95 border border-[#2B3BFF]/35 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.95)] backdrop-blur-xl ring-1 ring-white/10 z-50 overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 border-b border-[#2B3BFF]/20 flex items-center justify-between gap-2 bg-[#05060F]/80">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-white">Notifications</span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#2B3BFF]/25 text-[#9AA8FF] border border-[#5265FF]/40">
                  {unreadCount} new
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-[#7185FF] hover:text-white hover:bg-[#2B3BFF]/20 transition-colors cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Mark all read</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate('/admin/notifications');
                }}
                title="Notification Settings"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* User-Initiated Push Subscription Strip */}
          {pushStatus?.browserSupported && (
            <div className="px-4 py-2.5 bg-[#0F1328]/80 border-b border-[#2B3BFF]/15 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-white flex items-center gap-1.5">
                  {pushStatus.subscribedOnThisDevice ? (
                    <BellRing className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <BellOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  )}
                  <span className="truncate">
                    {pushStatus.subscribedOnThisDevice
                      ? 'Device Push Alerts Active'
                      : 'Enable Push Alerts on Device'}
                  </span>
                </div>
                {pushFeedback && (
                  <div className="text-[10px] text-[#9AA8FF] truncate mt-0.5">{pushFeedback}</div>
                )}
              </div>
              <button
                type="button"
                onClick={handleTogglePush}
                disabled={togglingPush}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all shrink-0 cursor-pointer disabled:opacity-60 ${
                  pushStatus.subscribedOnThisDevice
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
                    : 'bg-gradient-to-r from-[#2B3BFF] to-[#5265FF] text-white hover:brightness-110 shadow-sm shadow-[#2B3BFF]/40'
                }`}
              >
                {togglingPush
                  ? '...'
                  : pushStatus.subscribedOnThisDevice
                  ? 'Disable'
                  : 'Enable'}
              </button>
            </div>
          )}

          {/* Category Filters */}
          <div className="px-3 py-2 border-b border-slate-800/80 flex items-center gap-1 overflow-x-auto scrollbar-none">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveCategory(tab.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all shrink-0 cursor-pointer ${
                  activeCategory === tab.key
                    ? 'bg-[#2B3BFF] text-white shadow-sm shadow-[#2B3BFF]/40'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Notification List */}
          <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-800/60">
            {loading && items.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Loading notifications...
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <Bell className="w-7 h-7 text-slate-600 mx-auto" />
                <div className="text-xs font-semibold text-slate-300">No notifications yet</div>
                <div className="text-[11px] text-slate-500">
                  New orders, tickets, and deposits will appear here in real time.
                </div>
              </div>
            ) : (
              filteredItems.slice(0, 30).map((item) => {
                const { icon: Icon, box } = getCategoryIcon(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleItemClick(item)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                      item.read
                        ? 'hover:bg-slate-900/60 opacity-80'
                        : 'bg-[#2B3BFF]/[0.07] hover:bg-[#2B3BFF]/[0.14]'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${box}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white truncate">{item.title}</span>
                        {!item.read && (
                          <span className="w-2 h-2 rounded-full bg-[#5265FF] shrink-0 shadow-[0_0_8px_#5265FF]" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-300 line-clamp-2 mt-0.5 leading-snug">
                        {item.message}
                      </p>
                      <span className="text-[10px] text-slate-500 mt-1 block">
                        {formatDate(item.createdAt)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
