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
  Shield,
  ShieldCheck,
  UserPlus,
  Crown,
  LifeBuoy,
  X,
  PlusCircle,
} from 'lucide-react';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';
import {
  collection,
  getDocs,
  doc,
  updateDoc,
  setDoc,
  deleteDoc,
  serverTimestamp,
  query,
  where,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { executeAdminWalletAdjustment, fetchAllWalletsForAdmin } from '../../lib/walletApi';
import { useToast } from '../../components/admin/ToastProvider';
import type { UserProfile, OrderDoc } from '../../types/dashboard';

interface ExtendedUser extends UserProfile {
  walletBalance?: number;
  adminNotes?: string;
}

export const UserManagementPage: React.FC = () => {
  const { user: currentAuthUser } = useAuth();
  const [users, setUsers] = useState<ExtendedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admins' | 'support' | 'users'>('all');

  const [selectedUser, setSelectedUser] = useState<ExtendedUser | null>(null);
  const [userOrders, setUserOrders] = useState<OrderDoc[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  // New Admin creation modal state
  const [showAddAdminModal, setShowAddAdminModal] = useState(false);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'admin' | 'support'>('admin');
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const [updatingRoleUid, setUpdatingRoleUid] = useState<string | null>(null);

  // Quick Manual Add Funds Modal
  const [fundTargetUser, setFundTargetUser] = useState<ExtendedUser | null>(null);
  const [fundAmount, setFundAmount] = useState('100');
  const [fundNote, setFundNote] = useState('');
  const [addingFunds, setAddingFunds] = useState(false);

  const { showToast } = useToast();

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const [fsUsersSnap, sbWallets] = await Promise.all([
        Promise.race([
          getDocs(collection(db, 'users')),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
        ]).catch(() => null),
        fetchAllWalletsForAdmin().catch(() => []),
      ]);

      const sbBalanceMap = new Map(sbWallets.map((w) => [w.userId, w]));
      const userMap = new Map<string, ExtendedUser>();

      if (fsUsersSnap && fsUsersSnap.docs) {
        for (const d of fsUsersSnap.docs) {
          const u = { uid: d.id, ...d.data() } as ExtendedUser;
          const w = sbBalanceMap.get(u.uid);
          u.walletBalance = w ? w.availableBalance : u.walletBalance || 0;
          userMap.set(u.uid, u);
        }
      }

      // Include any Supabase-tracked users even if Firestore users doc didn't return
      for (const w of sbWallets) {
        if (!userMap.has(w.userId)) {
          userMap.set(w.userId, {
            uid: w.userId,
            email: w.userEmail || w.userId,
            displayName: w.userName || 'Vault User',
            photoURL: '',
            role: w.userEmail?.toLowerCase() === 'vinayaksharmaji43@gmail.com' ? 'super_admin' : 'user',
            status: 'active',
            notificationsEnabled: true,
            emailAlerts: true,
            walletBalance: w.availableBalance,
          });
        }
      }

      setUsers(Array.from(userMap.values()));
    } catch (err: any) {
      showToast('error', 'Failed to fetch users: ' + (err?.message || 'Unknown error'));
    } finally {
      setLoading(false);
    }
  };

  const handleQuickAddFunds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fundTargetUser) return;
    const amt = parseFloat(fundAmount);
    if (isNaN(amt) || amt <= 0) {
      showToast('warning', 'Please enter a valid positive INR amount.');
      return;
    }

    setAddingFunds(true);
    try {
      const res = await executeAdminWalletAdjustment({
        userId: fundTargetUser.uid,
        adjustType: 'credit',
        amount: amt,
        reason: fundNote.trim() || 'Manual Admin Credit from User Management',
        adminEmail: currentAuthUser?.email || 'admin',
      });
      showToast(
        'success',
        `Added ${formatCurrency(amt, 'INR')} to ${fundTargetUser.email}! Balance: ${formatCurrency(res.newBalance, 'INR')}`
      );
      setFundTargetUser(null);
      setFundNote('');
      fetchUsers();
    } catch (err: any) {
      showToast('error', 'Failed adding funds: ' + (err?.message || 'Unknown error'));
    } finally {
      setAddingFunds(false);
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
    if (userToUpdate.email?.toLowerCase() === 'vinayaksharmaji43@gmail.com') {
      showToast('error', 'Cannot suspend the primary Super Admin account.');
      return;
    }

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

  const handleUpdateRole = async (
    targetUser: ExtendedUser,
    newRole: 'user' | 'admin' | 'support' | 'super_admin'
  ) => {
    if (targetUser.email?.toLowerCase() === 'vinayaksharmaji43@gmail.com' && newRole !== 'super_admin') {
      showToast('error', 'Primary Super Admin role cannot be demoted.');
      return;
    }

    setUpdatingRoleUid(targetUser.uid);
    try {
      // 1. Update user profile document in Firestore
      await updateDoc(doc(db, 'users', targetUser.uid), {
        role: newRole,
        updatedAt: serverTimestamp(),
      });

      // 2. Sync in adminUsers registry for instant rule check
      if (newRole === 'admin' || newRole === 'super_admin' || newRole === 'support') {
        await setDoc(
          doc(db, 'adminUsers', targetUser.uid),
          {
            uid: targetUser.uid,
            email: targetUser.email || '',
            role: newRole,
            grantedAt: serverTimestamp(),
            grantedBy: currentAuthUser?.email || 'admin',
          },
          { merge: true }
        );
      } else {
        await deleteDoc(doc(db, 'adminUsers', targetUser.uid)).catch(() => {});
      }

      // 3. Update local state
      setUsers((prev) =>
        prev.map((u) => (u.uid === targetUser.uid ? { ...u, role: newRole } : u))
      );
      if (selectedUser?.uid === targetUser.uid) {
        setSelectedUser((prev) => (prev ? { ...prev, role: newRole } : null));
      }

      showToast('success', `${targetUser.displayName || targetUser.email} role updated to "${newRole}".`);
    } catch (err: any) {
      showToast('error', 'Role update failed: ' + err.message);
    } finally {
      setUpdatingRoleUid(null);
    }
  };

  const handleCreateNewAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = newAdminEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      showToast('error', 'Please enter a valid email address.');
      return;
    }

    setCreatingAdmin(true);
    try {
      // Check if user already exists in users collection
      const existingUser = users.find((u) => u.email?.toLowerCase() === cleanEmail);

      if (existingUser) {
        await handleUpdateRole(existingUser, newAdminRole);
        setShowAddAdminModal(false);
        setNewAdminEmail('');
        return;
      }

      // If user has not signed up yet, register them in adminUsers pre-grant registry
      const docKey = cleanEmail.replace(/[^a-z0-9]/g, '_');
      await setDoc(
        doc(db, 'adminUsers', docKey),
        {
          email: cleanEmail,
          role: newAdminRole,
          preGranted: true,
          grantedAt: serverTimestamp(),
          grantedBy: currentAuthUser?.email || 'admin',
        },
        { merge: true }
      );

      showToast(
        'success',
        `Admin privileges granted to "${cleanEmail}". When they log in, they will automatically have ${newAdminRole} access.`
      );
      setShowAddAdminModal(false);
      setNewAdminEmail('');
    } catch (err: any) {
      showToast('error', 'Failed to add admin: ' + err.message);
    } finally {
      setCreatingAdmin(false);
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

    let matchesRole = true;
    if (roleFilter === 'admins') {
      matchesRole = u.role === 'admin' || u.role === 'super_admin';
    } else if (roleFilter === 'support') {
      matchesRole = u.role === 'support';
    } else if (roleFilter === 'users') {
      matchesRole = !u.role || u.role === 'user';
    }

    return matchesSearch && matchesStatus && matchesRole;
  });

  const getRoleBadge = (role?: string) => {
    switch (role) {
      case 'super_admin':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
            <Crown className="w-3.5 h-3.5 text-amber-400" />
            Super Admin
          </span>
        );
      case 'admin':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
            Admin
          </span>
        );
      case 'support':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
            <LifeBuoy className="w-3.5 h-3.5 text-cyan-400" />
            Support
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700">
            User
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Users className="w-6 h-6 text-amber-400" />
            User & Admin Management
          </h1>
          <p className="text-sm text-slate-400">
            Manage user accounts, assign admin roles, restrict access, and monitor balances
          </p>
        </div>
        <button
          onClick={() => setShowAddAdminModal(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 via-amber-500 to-orange-500 hover:from-amber-500 hover:to-orange-400 text-white font-semibold text-sm shadow-lg shadow-amber-600/20 transition-all cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>Add / Assign Admin</span>
        </button>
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
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
          />
        </div>
        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={roleFilter}
              onChange={(e: any) => setRoleFilter(e.target.value)}
              className="bg-transparent text-sm text-slate-300 focus:outline-none cursor-pointer"
            >
              <option value="all" className="bg-slate-900">All Roles</option>
              <option value="admins" className="bg-slate-900">Admins Only</option>
              <option value="support" className="bg-slate-900">Support Only</option>
              <option value="users" className="bg-slate-900">Users Only</option>
            </select>
          </div>

          <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
            <select
              value={statusFilter}
              onChange={(e: any) => setStatusFilter(e.target.value)}
              className="bg-transparent text-sm text-slate-300 focus:outline-none cursor-pointer"
            >
              <option value="all" className="bg-slate-900">All Statuses</option>
              <option value="active" className="bg-slate-900">Active Only</option>
              <option value="suspended" className="bg-slate-900">Suspended Only</option>
            </select>
          </div>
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
                  <td colSpan={7} className="px-5 py-12 text-center text-slate-500">
                    <div className="flex items-center justify-center gap-2 text-sm text-slate-400">
                      <SquareMorphLoader className="w-4 h-4 text-amber-400" />
                      Loading users list...
                    </div>
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-slate-500">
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
                        <div className="font-semibold text-white flex items-center gap-1.5">
                          {u.displayName || 'No Name'}
                          {u.email?.toLowerCase() === 'vinayaksharmaji43@gmail.com' && (
                            <span title="Super Admin">
                              <Crown className="w-3.5 h-3.5 text-amber-400" />
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">{u.uid.slice(0, 8)}...</div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-slate-300 font-mono text-xs">{u.email}</td>
                    <td className="px-5 py-3.5 font-semibold text-emerald-400">
                      {formatCurrency(u.walletBalance || 0, 'INR')}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        {getRoleBadge(u.role)}
                        {u.email?.toLowerCase() !== 'vinayaksharmaji43@gmail.com' && (
                          <select
                            value={u.role || 'user'}
                            disabled={updatingRoleUid === u.uid}
                            onChange={(e) =>
                              handleUpdateRole(u, e.target.value as 'user' | 'admin' | 'support')
                            }
                            className="bg-slate-800 text-[11px] text-slate-300 px-2 py-0.5 rounded border border-slate-700 hover:border-amber-500/50 cursor-pointer focus:outline-none"
                            title="Quick Change Role"
                          >
                            <option value="user">User</option>
                            <option value="admin">Admin</option>
                            <option value="support">Support</option>
                          </select>
                        )}
                      </div>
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
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setFundTargetUser(u);
                            setFundAmount('100');
                            setFundNote('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs font-bold text-emerald-300 transition-all cursor-pointer"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          <span>Add Funds</span>
                        </button>
                        <button
                          onClick={() => openUserDetails(u)}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-300 transition-all cursor-pointer"
                        >
                          Details &amp; Roles
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Assign Admin Modal */}
      {showAddAdminModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-amber-400" />
                <h2 className="text-lg font-bold text-white">Assign Admin Privileges</h2>
              </div>
              <button
                onClick={() => setShowAddAdminModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateNewAdmin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Admin User Email
                </label>
                <input
                  type="email"
                  required
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  placeholder="e.g., teammate@gmail.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  If the user already signed up, their role will be updated immediately. If not yet registered, permissions will be pre-granted.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Select Role & Access Level
                </label>
                <select
                  value={newAdminRole}
                  onChange={(e: any) => setNewAdminRole(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500/50"
                >
                  <option value="admin">Admin — Full control (Services, Orders, Users, Payments)</option>
                  <option value="support">Support — Support Tickets & Order Monitoring only</option>
                </select>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowAddAdminModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingAdmin}
                  className="flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-500 hover:from-amber-500 hover:to-orange-400 text-white font-semibold text-xs shadow-md transition-all cursor-pointer"
                >
                  {creatingAdmin ? (
                    <>
                      <SquareMorphLoader className="w-3.5 h-3.5" />
                      Assigning...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Confirm & Grant Admin
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* User Details Slide-over / Modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <Users className="w-6 h-6 text-amber-400" />
                <div>
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    {selectedUser.displayName || 'User Profile'}
                    {getRoleBadge(selectedUser.role)}
                  </h2>
                  <p className="text-xs font-mono text-slate-400">{selectedUser.email}</p>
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
                <div className="text-[11px] text-slate-400">Current Role</div>
                <div className="text-sm font-bold text-amber-400 capitalize">{selectedUser.role || 'user'}</div>
              </div>
            </div>

            {/* Role & Access Management Section */}
            <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-white flex items-center gap-2">
                    <Shield className="w-4 h-4 text-amber-400" />
                    Administrative Role Assignment
                  </div>
                  <div className="text-xs text-slate-400">
                    Grant or revoke admin access for this specific user.
                  </div>
                </div>

                {selectedUser.email?.toLowerCase() === 'vinayaksharmaji43@gmail.com' ? (
                  <span className="text-xs text-amber-400 font-semibold bg-amber-500/10 px-2.5 py-1 rounded-lg border border-amber-500/20">
                    Primary Super Admin (Protected)
                  </span>
                ) : (
                  <div className="flex items-center gap-2">
                    <select
                      value={selectedUser.role || 'user'}
                      disabled={updatingRoleUid === selectedUser.uid}
                      onChange={(e) =>
                        handleUpdateRole(
                          selectedUser,
                          e.target.value as 'user' | 'admin' | 'support'
                        )
                      }
                      className="bg-slate-900 border border-slate-700 text-xs text-white px-3 py-1.5 rounded-lg focus:outline-none focus:border-amber-500/50 cursor-pointer"
                    >
                      <option value="user">User (Standard)</option>
                      <option value="admin">Admin (Full Access)</option>
                      <option value="support">Support (Tickets Only)</option>
                    </select>
                  </div>
                )}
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
              {selectedUser.email?.toLowerCase() !== 'vinayaksharmaji43@gmail.com' && (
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
              )}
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

      {/* Quick Manual Add Funds Modal */}
      {fundTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-emerald-400" />
                <h2 className="text-base font-bold text-white">Manual Add Funds (INR ₹)</h2>
              </div>
              <button
                type="button"
                onClick={() => setFundTargetUser(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1">
              <div className="text-slate-400">User Account:</div>
              <div className="font-semibold text-white">
                {fundTargetUser.displayName} ({fundTargetUser.email})
              </div>
              <div className="text-slate-400 pt-1">Current Wallet Balance:</div>
              <div className="text-base font-bold text-emerald-400">
                {formatCurrency(fundTargetUser.walletBalance || 0, 'INR')}
              </div>
            </div>

            <form onSubmit={handleQuickAddFunds} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Amount (₹ INR) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={fundAmount}
                  onChange={(e) => setFundAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white font-bold text-base focus:outline-none focus:border-emerald-500/50"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[50, 100, 250, 500, 1000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setFundAmount(String(amt))}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                    >
                      +₹{amt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Note / Reference (Optional)
                </label>
                <input
                  type="text"
                  value={fundNote}
                  onChange={(e) => setFundNote(e.target.value)}
                  placeholder="e.g. Manual UPI / Cash deposit"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setFundTargetUser(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingFunds}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:brightness-110 text-white font-bold cursor-pointer"
                >
                  {addingFunds ? 'Adding...' : 'Add Funds Now'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
