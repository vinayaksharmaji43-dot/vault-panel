import React, { useCallback, useEffect, useState } from 'react';
import { BellRing, BellOff, Check, Save, Send, Settings2, Trash2 } from 'lucide-react';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';
import { formatDate } from '../../lib/formatters';
import {
  deleteAdminNotification,
  dispatchNotification,
  fetchAdminNotificationsHistory,
  type ExtendedNotificationDoc,
} from '../../lib/notificationsApi';
import {
  disableAdminPushOnDevice,
  enableAdminPushOnDevice,
  fetchAdminNotificationSettings,
  getAdminPushStatus,
  saveAdminNotificationSettingsClient,
  sendTestAdminPushClient,
  type PushStatusSummary,
} from '../../lib/adminNotificationsClient';
import { fetchAllUsersForAdmin } from '../../lib/walletApi';
import { useToast } from '../../components/admin/ToastProvider';
import { useAuth } from '../../context/AuthContext';
import type { AdminNotificationSettings } from '../../types/admin';
import type { UserProfile } from '../../types/dashboard';

export const AdminNotificationsPage: React.FC = () => {
  const [history, setHistory] = useState<ExtendedNotificationDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserProfile[]>([]);

  // Form states
  const [targetType, setTargetType] = useState<'all' | 'selected'>('all');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [notifType, setNotifType] = useState<'announcement' | 'order' | 'payment' | 'admin'>('announcement');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Admin Push & Notification Settings
  const [notifSettings, setNotifSettings] = useState<AdminNotificationSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [pushStatus, setPushStatus] = useState<PushStatusSummary | null>(null);
  const [togglingPush, setTogglingPush] = useState(false);
  const [testingPush, setTestingPush] = useState(false);

  const { user } = useAuth();
  const { showToast } = useToast();

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [notifsList, userList, adminSettings, pStatus] = await Promise.all([
        fetchAdminNotificationsHistory(50),
        fetchAllUsersForAdmin().catch(() => [] as UserProfile[]),
        fetchAdminNotificationSettings().catch(() => null),
        getAdminPushStatus().catch(() => null),
      ]);
      setHistory(notifsList);
      setUsers(userList);
      if (adminSettings) setNotifSettings(adminSettings);
      if (pStatus) setPushStatus(pStatus);
      if (userList.length > 0) {
        setSelectedUserId((prev) => prev || userList[0].uid);
      }
    } catch (err: any) {
      showToast('error', 'Error loading notifications: ' + (err?.message || 'Unknown error'));
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      showToast('warning', 'Please provide both title and message.');
      return;
    }

    if (targetType === 'selected' && !selectedUserId) {
      showToast('warning', 'Please select a target customer.');
      return;
    }

    setSending(true);
    try {
      const targetUser =
        targetType === 'selected' ? users.find((u) => u.uid === selectedUserId) : undefined;

      const created = await dispatchNotification({
        targetType,
        userId: targetType === 'selected' ? selectedUserId : null,
        recipientEmail: targetUser?.email,
        recipientName: targetUser?.displayName,
        type: notifType,
        title: title.trim(),
        message: message.trim(),
        sentBy: user?.email || 'admin',
      });

      showToast(
        'success',
        targetType === 'all'
          ? 'Broadcast announcement sent to all users.'
          : 'Targeted notification dispatched to selected user.'
      );

      setTitle('');
      setMessage('');
      setHistory((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      void fetchData();
    } catch (err: any) {
      showToast('error', 'Failed to dispatch notification: ' + (err?.message || 'Unknown error'));
    } finally {
      setSending(false);
    }
  };

  const handleDeleteNotification = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteAdminNotification(id);
      setHistory((prev) => prev.filter((item) => item.id !== id));
      showToast('success', 'Notification removed from history.');
    } catch (err: any) {
      showToast('error', 'Failed to delete notification: ' + (err?.message || 'Unknown error'));
    } finally {
      setDeletingId(null);
    }
  };

  const getRecipientLabel = (n: ExtendedNotificationDoc): string => {
    if (n.recipientEmail) return n.recipientEmail;
    if (n.recipientName) return n.recipientName;
    if (n.userId) {
      const matched = users.find((u) => u.uid === n.userId);
      if (matched?.email) return matched.email;
      return `${n.userId.slice(0, 10)}...`;
    }
    return '—';
  };

  const handleToggleDevicePush = async () => {
    if (togglingPush) return;
    setTogglingPush(true);
    try {
      if (pushStatus?.subscribedOnThisDevice) {
        await disableAdminPushOnDevice();
        showToast('success', 'Browser push disabled on this device.');
      } else {
        await enableAdminPushOnDevice();
        showToast('success', 'Browser push enabled on this device!');
      }
      const nextStatus = await getAdminPushStatus().catch(() => null);
      if (nextStatus) setPushStatus(nextStatus);
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to update push subscription.');
    } finally {
      setTogglingPush(false);
    }
  };

  const handleTestPush = async () => {
    setTestingPush(true);
    try {
      const res = await sendTestAdminPushClient();
      if (res.sent > 0) {
        showToast('success', `Test push sent to ${res.sent} device(s).`);
      } else {
        showToast('warning', 'No active push subscription found for your admin account.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to send test push.');
    } finally {
      setTestingPush(false);
    }
  };

  const handleSaveNotifSettings = async () => {
    if (!notifSettings) return;
    setSavingSettings(true);
    try {
      const saved = await saveAdminNotificationSettingsClient(notifSettings);
      setNotifSettings(saved);
      showToast('success', 'Admin notification preferences saved.');
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to save notification settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const EVENT_ROWS: Array<{
    key: keyof Omit<AdminNotificationSettings, 'updatedAt'>;
    label: string;
    desc: string;
  }> = [
    { key: 'newOrders', label: 'New Orders', desc: 'Alert when a customer places a new order' },
    { key: 'newTickets', label: 'New Support Tickets', desc: 'Alert when a customer opens a ticket' },
    { key: 'ticketReplies', label: 'Support Replies', desc: 'Alert when a customer replies to a ticket' },
    { key: 'newDeposits', label: 'New Deposits', desc: 'Alert on UPI or Binance deposit requests & credits' },
    { key: 'orderCompleted', label: 'Completed Orders', desc: 'Alert when an order reaches Completed' },
    { key: 'orderCancelled', label: 'Cancelled Orders', desc: 'Alert when an order is cancelled or refunded' },
    { key: 'orderFailed', label: 'Failed Orders', desc: 'Alert when an order fails or errors' },
    { key: 'systemAlerts', label: 'System Alerts', desc: 'Important platform & security notifications' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Notifications &amp; Announcements</h1>
        <p className="text-sm text-slate-400">
          Configure Admin Push &amp; In-App alerts, or dispatch customer announcements
        </p>
      </div>

      {/* Admin Push & Notification Settings Card */}
      <div id="settings" className="p-5 rounded-2xl bg-slate-900/70 border border-[#2B3BFF]/30 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-[#7185FF]" />
              <span>Admin Push &amp; In-App Notification Settings</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Control which events trigger in-app bell alerts and background browser/mobile push notifications.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pushStatus?.browserSupported && (
              <button
                type="button"
                onClick={handleToggleDevicePush}
                disabled={togglingPush}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-60 ${
                  pushStatus.subscribedOnThisDevice
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                    : 'bg-gradient-to-r from-[#2B3BFF] to-[#5265FF] text-white shadow-md shadow-[#2B3BFF]/30 hover:brightness-110'
                }`}
              >
                {pushStatus.subscribedOnThisDevice ? (
                  <>
                    <BellOff className="w-3.5 h-3.5 text-rose-400" />
                    <span>Disable Push on Device</span>
                  </>
                ) : (
                  <>
                    <BellRing className="w-3.5 h-3.5" />
                    <span>Enable Push Notifications</span>
                  </>
                )}
              </button>
            )}
            {pushStatus?.subscribedOnThisDevice && (
              <button
                type="button"
                onClick={handleTestPush}
                disabled={testingPush}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold transition-all cursor-pointer disabled:opacity-60"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{testingPush ? 'Sending...' : 'Send Test Push'}</span>
              </button>
            )}
          </div>
        </div>

        {notifSettings && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {EVENT_ROWS.map((row) => {
                const pref = notifSettings[row.key];
                return (
                  <div
                    key={row.key}
                    className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">{row.label}</div>
                      <div className="text-[11px] text-slate-400 truncate">{row.desc}</div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-[11px] font-semibold">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-300">
                        <input
                          type="checkbox"
                          checked={pref.inApp}
                          onChange={(e) =>
                            setNotifSettings((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    [row.key]: { ...prev[row.key], inApp: e.target.checked },
                                  }
                                : prev
                            )
                          }
                          className="rounded border-slate-700 bg-slate-900 text-[#2B3BFF]"
                        />
                        <span>In-App</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-300">
                        <input
                          type="checkbox"
                          checked={pref.push}
                          onChange={(e) =>
                            setNotifSettings((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    [row.key]: { ...prev[row.key], push: e.target.checked },
                                  }
                                : prev
                            )
                          }
                          className="rounded border-slate-700 bg-slate-900 text-[#2B3BFF]"
                        />
                        <span>Push</span>
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-slate-400">
                Active subscribed admin devices: <strong className="text-white">{pushStatus?.subscribedCount ?? 0}</strong>
              </span>
              <button
                type="button"
                onClick={handleSaveNotifSettings}
                disabled={savingSettings}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2B3BFF] hover:bg-[#3A4BFF] text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingSettings ? 'Saving...' : 'Save Preferences'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Compose Notification Card */}
      <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
          <Send className="w-4 h-4 text-amber-400" />
          <span>Dispatch New Notification</span>
        </h2>

        <form onSubmit={handleSendNotification} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Target Audience</label>
              <div className="flex items-center gap-4 py-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="targetType"
                    checked={targetType === 'all'}
                    onChange={() => setTargetType('all')}
                    className="text-amber-500 bg-slate-950 border-slate-800"
                  />
                  <span className="text-white font-medium">All Platform Users (Broadcast)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="targetType"
                    checked={targetType === 'selected'}
                    onChange={() => setTargetType('selected')}
                    className="text-amber-500 bg-slate-950 border-slate-800"
                  />
                  <span className="text-white font-medium">Specific Customer</span>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1">Notification Category</label>
              <select
                value={notifType}
                onChange={(e) =>
                  setNotifType(e.target.value as 'announcement' | 'order' | 'payment' | 'admin')
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
              >
                <option value="announcement">Important Platform Announcement</option>
                <option value="order">Order Fulfillment Alert</option>
                <option value="payment">Wallet / Deposit Alert</option>
                <option value="admin">System Administration Notice</option>
              </select>
            </div>
          </div>

          {targetType === 'selected' && (
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Select User Recipient</label>
              {users.length === 0 ? (
                <div className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-400">
                  No registered customers found yet.
                </div>
              ) : (
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none"
                >
                  {users.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName || 'No Name'} ({u.email || u.uid})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Subject Headline *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Scheduled Maintenance Window / Holiday Service Upgrades"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-amber-500/50"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Full Message Content *</label>
            <textarea
              required
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Enter comprehensive notice text..."
              className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-amber-500/50"
            />
          </div>

          <button
            type="submit"
            disabled={sending}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold hover:brightness-110 disabled:opacity-60 transition-all cursor-pointer"
          >
            {sending ? (
              <SquareMorphLoader className="w-3.5 h-3.5" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>{sending ? 'Dispatching...' : 'Dispatch Notification'}</span>
          </button>
        </form>
      </div>

      {/* Dispatched History Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/40 text-xs font-bold uppercase tracking-wider text-slate-300">
          Recent Notifications & Announcements History
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-semibold text-slate-400">
                <th className="px-5 py-3">Category</th>
                <th className="px-5 py-3">Recipient</th>
                <th className="px-5 py-3">Subject</th>
                <th className="px-5 py-3">Message</th>
                <th className="px-5 py-3">Date</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    Loading history...
                  </td>
                </tr>
              ) : history.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    No notifications dispatched yet.
                  </td>
                </tr>
              ) : (
                history.map((n) => (
                  <tr key={n.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="px-5 py-3">
                      <span className="capitalize px-2 py-0.5 rounded bg-slate-800 text-amber-300 font-medium">
                        {n.type}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-300">
                      {n.broadcast ? (
                        <span className="text-emerald-400 font-bold">All Users (Broadcast)</span>
                      ) : (
                        <span className="font-mono text-slate-300">{getRecipientLabel(n)}</span>
                      )}
                    </td>
                    <td className="px-5 py-3 font-semibold text-white max-w-[200px] truncate">{n.title}</td>
                    <td className="px-5 py-3 text-slate-400 max-w-[300px] truncate">{n.message}</td>
                    <td className="px-5 py-3 text-slate-400 whitespace-nowrap">{formatDate(n.createdAt)}</td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        disabled={deletingId === n.id}
                        onClick={() => void handleDeleteNotification(n.id)}
                        title="Delete notification"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        {deletingId === n.id ? (
                          <SquareMorphLoader className="w-3.5 h-3.5" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
