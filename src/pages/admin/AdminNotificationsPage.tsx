import React, { useEffect, useState } from 'react';
import {
  Send,
} from 'lucide-react';
import {
  collection,
  getDocs,
  addDoc,
  serverTimestamp,
  query,
  orderBy,
  limit,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { formatDate } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';
import { useAuth } from '../../context/AuthContext';
import type { NotificationDoc, UserProfile } from '../../types/dashboard';

export const AdminNotificationsPage: React.FC = () => {
  const [history, setHistory] = useState<NotificationDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserProfile[]>([]);

  // Form states
  const [targetType, setTargetType] = useState<'all' | 'selected'>('all');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [notifType, setNotifType] = useState<'announcement' | 'order' | 'payment' | 'admin'>('announcement');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const { user } = useAuth();
  const { showToast } = useToast();

  const fetchData = async () => {
    setLoading(true);
    try {
      // 1. Fetch recent notifications
      const q = query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(30));
      const notifsSnap = await getDocs(q);
      const list: NotificationDoc[] = [];
      notifsSnap.forEach((d) => list.push({ id: d.id, ...d.data() } as NotificationDoc));
      setHistory(list);

      // 2. Fetch users for dropdown
      const uSnap = await getDocs(collection(db, 'users'));
      const uList: UserProfile[] = [];
      uSnap.forEach((d) => uList.push({ uid: d.id, ...d.data() } as UserProfile));
      setUsers(uList);
      if (uList.length > 0 && !selectedUserId) {
        setSelectedUserId(uList[0].uid);
      }
    } catch (err: any) {
      showToast('error', 'Error loading notifications: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      showToast('warning', 'Please provide both title and message.');
      return;
    }

    setSending(true);
    try {
      if (targetType === 'all') {
        // Broadcast notification document
        await addDoc(collection(db, 'notifications'), {
          userId: null,
          broadcast: true,
          type: notifType,
          title: title.trim(),
          message: message.trim(),
          read: false,
          sentBy: user?.email || 'admin',
          createdAt: serverTimestamp(),
        });
        showToast('success', 'Broadcast announcement sent to all users.');
      } else {
        // Targeted user notification
        await addDoc(collection(db, 'notifications'), {
          userId: selectedUserId,
          broadcast: false,
          type: notifType,
          title: title.trim(),
          message: message.trim(),
          read: false,
          sentBy: user?.email || 'admin',
          createdAt: serverTimestamp(),
        });
        showToast('success', 'Targeted notification dispatched to selected user.');
      }

      setTitle('');
      setMessage('');
      fetchData();
    } catch (err: any) {
      showToast('error', 'Failed to dispatch notification: ' + err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Notifications & Announcements</h1>
        <p className="text-sm text-slate-400">
          Dispatch platform announcements, push targeted updates to users, and audit communication history
        </p>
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
                onChange={(e: any) => setNotifType(e.target.value)}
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
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold hover:brightness-110 transition-all cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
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
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                    Loading history...
                  </td>
                </tr>
              ) : history.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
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
                        <span className="font-mono text-slate-400">{n.userId?.slice(0, 10)}...</span>
                      )}
                    </td>
                    <td className="px-5 py-3 font-semibold text-white max-w-[200px] truncate">{n.title}</td>
                    <td className="px-5 py-3 text-slate-400 max-w-[300px] truncate">{n.message}</td>
                    <td className="px-5 py-3 text-slate-400">{formatDate(n.createdAt)}</td>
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
