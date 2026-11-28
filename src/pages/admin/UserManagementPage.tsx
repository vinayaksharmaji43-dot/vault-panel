import React, { useEffect, useState } from 'react';
import {
  Users,
  Search,
  Filter,
  CheckCircle,
  XCircle,
  FileText,
  Save,
  ShoppingBag,
} from 'lucide-react';
import {
  collection,
  getDocs,
  doc,
  updateDoc,
  serverTimestamp,
  getDoc,
  query,
  where,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';
import type { UserProfile, OrderDoc } from '../../types/dashboard';

interface ExtendedUser extends UserProfile {
  walletBalance?: number;
  adminNotes?: string;
}

export const UserManagementPage: React.FC = () => {
  const [users, setUsers] = useState<ExtendedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [selectedUser, setSelectedUser] = useState<ExtendedUser | null>(null);
  const [userOrders, setUserOrders] = useState<OrderDoc[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const { showToast } = useToast();

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'users'));
      const list: ExtendedUser[] = [];

      for (const d of snap.docs) {
        const u = { uid: d.id, ...d.data() } as ExtendedUser;
        // Optionally fetch wallet balance
        try {
          const wSnap = await getDoc(doc(db, 'wallets', u.uid));
          if (wSnap.exists()) {
            u.walletBalance = wSnap.data().availableBalance || 0;
          }
        } catch {
          u.walletBalance = 0;
        }
        list.push(u);
      }

      setUsers(list);
    } catch (err: any) {
      showToast('error', 'Failed to fetch users: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const openUserDetails = async (u: ExtendedUser) => {
    setSelectedUser(u);
    setNotesDraft(u.adminNotes || '');
    setOrdersLoading(true);
    try {
      const q = query(collection(db, 'orders'), where('userId', '==', u.uid));
      const snap = await getDocs(q);
      const orders: OrderDoc[] = [];
      snap.forEach((d) => orders.push({ id: d.id, ...d.data() } as OrderDoc));
      setUserOrders(orders);
    } catch {
      setUserOrders([]);
    } finally {
      setOrdersLoading(false);
    }
  };

  const handleToggleStatus = async (userToUpdate: ExtendedUser) => {
    const newStatus = userToUpdate.status === 'active' ? 'suspended' : 'active';
    try {
      await updateDoc(doc(db, 'users', userToUpdate.uid), {
        status: newStatus,
        updatedAt: serverTimestamp(),
      });

      setUsers((prev) =>
        prev.map((u) => (u.uid === userToUpdate.uid ? { ...u, status: newStatus } : u))
      );
      if (selectedUser?.uid === userToUpdate.uid) {
        setSelectedUser((prev) => (prev ? { ...prev, status: newStatus } : null));
      }

      showToast('success', `User account marked as ${newStatus}.`);
    } catch (err: any) {
      showToast('error', 'Status update failed: ' + err.message);
    }
  };

  const handleSaveNotes = async () => {
    if (!selectedUser) return;
    setSavingNotes(true);
    try {
      await updateDoc(doc(db, 'users', selectedUser.uid), {
        adminNotes: notesDraft,
        updatedAt: serverTimestamp(),
      });
      setSelectedUser((prev) => (prev ? { ...prev, adminNotes: notesDraft } : null));
      setUsers((prev) =>
        prev.map((u) => (u.uid === selectedUser.uid ? { ...u, adminNotes: notesDraft } : u))
      );
      showToast('success', 'Admin internal notes saved.');
    } catch (err: any) {
      showToast('error', 'Failed to save notes: ' + err.message);
    } finally {
      setSavingNotes(false);
    }
  };

  const filteredUsers = users.filter((u) => {
    const matchesSearch =
      (u.displayName || '').toLowerCase().includes(search.toLowerCase()) ||
      (u.email || '').toLowerCase().includes(search.toLowerCase()) ||
      u.uid.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || u.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">User Management</h1>
        <p className="text-sm text-slate-400">View customer accounts, wallet liability, order histories and account restrictions</p>
      </div>

      {/* Search and Filters */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, or User ID..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
          />
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={statusFilter}
            onChange={(e: any) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-300 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="suspended">Suspended Only</option>
          </select>
        </div>
      </div>

      {/* Users Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5">User</th>
                <th className="px-5 py-3.5">Email</th>
                <th className="px-5 py-3.5">Wallet Balance</th>
                <th className="px-5 py-3.5">Role</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Created</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    Loading users list...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    No users matching criteria.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-800/40 transition-colors">
                    <td className="px-5 py-3.5 font-medium text-white flex items-center gap-3">
                      {u.photoURL ? (
                        <img src={u.photoURL} alt="" className="w-7 h-7 rounded-full" />
                      ) : (
                        <div className="w-7 h-7 rounded-full bg-slate-700 text-xs flex items-center justify-center font-bold">
                          {(u.displayName || u.email || 'U')[0].toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="font-semibold text-white">{u.displayName || 'No Name'}</div>
                        <div className="text-[11px] font-mono text-slate-500">{u.uid.slice(0, 8)}...</div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-slate-300 font-mono text-xs">{u.email}</td>
                    <td className="px-5 py-3.5 font-semibold text-emerald-400">
                      {formatCurrency(u.walletBalance || 0, 'INR')}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="text-xs capitalize font-medium text-slate-300 px-2 py-0.5 rounded bg-slate-800 border border-slate-700">
                        {u.role || 'user'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          u.status === 'active'
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                        }`}
                      >
                        {u.status === 'active' ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                        {u.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-400">{formatDate(u.createdAt)}</td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => openUserDetails(u)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-300 transition-all cursor-pointer"
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Details Slide-over / Modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <Users className="w-6 h-6 text-amber-400" />
                <div>
                  <h2 className="text-lg font-bold text-white">{selectedUser.displayName || 'User Profile'}</h2>
                  <p className="text-xs font-mono text-slate-400">UID: {selectedUser.uid}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedUser(null)}
                className="text-slate-400 hover:text-white px-2 py-1 rounded-lg bg-slate-800 text-xs"
              >
                Close
              </button>
            </div>

            {/* Quick Stats of User */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <div className="text-[11px] text-slate-400">Wallet Balance</div>
                <div className="text-lg font-bold text-emerald-400">
                  {formatCurrency(selectedUser.walletBalance || 0, 'INR')}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <div className="text-[11px] text-slate-400">Status</div>
                <div className="text-sm font-bold text-white capitalize">{selectedUser.status}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <div className="text-[11px] text-slate-400">Role</div>
                <div className="text-sm font-bold text-amber-400 capitalize">{selectedUser.role}</div>
              </div>
            </div>

            {/* Account Restriction Toggle */}
            <div className="p-4 rounded-xl bg-slate-950/40 border border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold text-white">Account Access Status</div>
                <div className="text-xs text-slate-400">
                  Suspended accounts are instantly logged out and blocked from ordering.
                </div>
              </div>
              <button
                onClick={() => handleToggleStatus(selectedUser)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  selectedUser.status === 'active'
                    ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 border border-rose-500/30'
                    : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 border border-emerald-500/30'
                }`}
              >
                {selectedUser.status === 'active' ? 'Suspend Account' : 'Reactivate Account'}
              </button>
            </div>

            {/* Internal Admin Notes */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-amber-400" />
                <span>Internal Admin Notes (Private, visible only to admins)</span>
              </label>
              <textarea
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="e.g., Verified high-volume buyer, special discount terms..."
                rows={3}
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500/50"
              />
              <button
                onClick={handleSaveNotes}
                disabled={savingNotes}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white transition-all cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingNotes ? 'Saving...' : 'Save Internal Notes'}</span>
              </button>
            </div>

            {/* User Orders History */}
            <div className="space-y-3 pt-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <ShoppingBag className="w-3.5 h-3.5 text-purple-400" />
                <span>Order History ({userOrders.length})</span>
              </h3>
              <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-800">
                {ordersLoading ? (
                  <div className="p-4 text-center text-xs text-slate-500">Loading orders...</div>
                ) : userOrders.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">No orders placed by this user.</div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 bg-slate-950 text-slate-400">
                        <th className="p-2 font-medium">Order ID</th>
                        <th className="p-2 font-medium">Service</th>
                        <th className="p-2 font-medium">Amount</th>
                        <th className="p-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/40">
                      {userOrders.map((o) => (
                        <tr key={o.id} className="hover:bg-slate-800/30">
                          <td className="p-2 font-mono text-slate-300">{o.orderId || o.id}</td>
                          <td className="p-2 text-white">{o.serviceName}</td>
                          <td className="p-2 text-amber-400 font-semibold">{formatCurrency(o.totalAmount, 'INR')}</td>
                          <td className="p-2">
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-bold">
                              {o.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
