import React, { useEffect, useState } from 'react';
import {
  Settings,
  Shield,
  Save,
} from 'lucide-react';
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  collection,
  getDocs,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useToast } from '../../components/admin/ToastProvider';
import type { SiteSettings, AdminRole } from '../../types/admin';
import type { UserProfile } from '../../types/dashboard';

export const AdminSettingsPage: React.FC = () => {
  const [siteName, setSiteName] = useState('VAULT PANEL');
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [registrationEnabled, setRegistrationEnabled] = useState(true);
  const [minDeposit, setMinDeposit] = useState('50');
  const [maxDeposit, setMaxDeposit] = useState('50000');
  const [orderEnabled, setOrderEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  // Role Assignment Section
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [selectedUserToPromote, setSelectedUserToPromote] = useState('');
  const [selectedRoleToAssign, setSelectedRoleToAssign] = useState<AdminRole>('admin');
  const [updatingRole, setUpdatingRole] = useState(false);

  const { showToast } = useToast();

  const fetchSettingsAndUsers = async () => {
    try {
      const snap = await getDoc(doc(db, 'settings', 'general'));
      if (snap.exists()) {
        const s = snap.data() as SiteSettings;
        setSiteName(s.siteName || 'VAULT PANEL');
        setMaintenanceMode(s.maintenanceMode ?? false);
        setRegistrationEnabled(s.registrationEnabled ?? true);
        setMinDeposit(String(s.minDepositAmount ?? 50));
        setMaxDeposit(String(s.maxDepositAmount ?? 50000));
        setOrderEnabled(s.orderEnabled ?? true);
      }

      // Fetch users for role assignment
      const uSnap = await getDocs(collection(db, 'users'));
      const list: UserProfile[] = [];
      uSnap.forEach((d) => list.push({ uid: d.id, ...d.data() } as UserProfile));
      setUsersList(list);
      if (list.length > 0 && !selectedUserToPromote) {
        setSelectedUserToPromote(list[0].uid);
      }
    } catch (err: any) {
      showToast('error', 'Error loading settings: ' + err.message);
    }
  };

  useEffect(() => {
    fetchSettingsAndUsers();
  }, []);

  const handleSaveGeneralSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await setDoc(
        doc(db, 'settings', 'general'),
        {
          siteName: siteName.trim(),
          maintenanceMode,
          registrationEnabled,
          minDepositAmount: parseFloat(minDeposit) || 50,
          maxDepositAmount: parseFloat(maxDeposit) || 50000,
          orderEnabled,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      showToast('success', 'General system settings saved successfully.');
    } catch (err: any) {
      showToast('error', 'Failed to save settings: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAssignRole = async () => {
    if (!selectedUserToPromote) return;
    setUpdatingRole(true);
    try {
      await updateDoc(doc(db, 'users', selectedUserToPromote), {
        role: selectedRoleToAssign,
        updatedAt: serverTimestamp(),
      });

      showToast('success', `Assigned "${selectedRoleToAssign}" role to user.`);
      fetchSettingsAndUsers();
    } catch (err: any) {
      showToast('error', 'Role assignment error: ' + err.message);
    } finally {
      setUpdatingRole(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">System Settings</h1>
        <p className="text-sm text-slate-400">
          Global platform operational flags, maintenance toggles, and administrative privilege management
        </p>
      </div>

      {/* General Settings Form */}
      <form onSubmit={handleSaveGeneralSettings} className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-6">
        <h2 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
          <Settings className="w-4 h-4 text-amber-400" />
          <span>Core Platform Configuration</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Platform Brand Title</label>
            <input
              type="text"
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-bold focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Deposit Limits (INR ₹ Min / Max)</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                value={minDeposit}
                onChange={(e) => setMinDeposit(e.target.value)}
                placeholder="Min"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
              />
              <input
                type="number"
                value={maxDeposit}
                onChange={(e) => setMaxDeposit(e.target.value)}
                placeholder="Max"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Operational Switches */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-800">
          <label className="flex items-center gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={maintenanceMode}
              onChange={(e) => setMaintenanceMode(e.target.checked)}
              className="rounded bg-slate-900 border-slate-800 text-amber-500"
            />
            <div>
              <div className="text-xs font-bold text-white">Maintenance Mode</div>
              <div className="text-[10px] text-slate-400">Suspend public access for upgrades</div>
            </div>
          </label>

          <label className="flex items-center gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={registrationEnabled}
              onChange={(e) => setRegistrationEnabled(e.target.checked)}
              className="rounded bg-slate-900 border-slate-800 text-amber-500"
            />
            <div>
              <div className="text-xs font-bold text-white">User Registration</div>
              <div className="text-[10px] text-slate-400">Allow new customer sign-ups</div>
            </div>
          </label>

          <label className="flex items-center gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={orderEnabled}
              onChange={(e) => setOrderEnabled(e.target.checked)}
              className="rounded bg-slate-900 border-slate-800 text-amber-500"
            />
            <div>
              <div className="text-xs font-bold text-white">Order Placement</div>
              <div className="text-[10px] text-slate-400">Accept incoming customer orders</div>
            </div>
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-white text-xs font-bold hover:brightness-110 transition-all cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save Settings'}</span>
        </button>
      </form>

      {/* Staff & Admin Privilege Control */}
      <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
          <Shield className="w-4 h-4 text-purple-400" />
          <span>Admin & Support Role Delegation</span>
        </h2>
        <p className="text-xs text-slate-400">
          Assign administrative authority to verified user emails. Super Admins hold full destructive permissions, Admins manage services/wallets, and Support Staff manage customer tickets.
        </p>

        <div className="flex flex-col sm:flex-row items-center gap-3 text-xs pt-2">
          <select
            value={selectedUserToPromote}
            onChange={(e) => setSelectedUserToPromote(e.target.value)}
            className="w-full sm:flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none"
          >
            {usersList.map((u) => (
              <option key={u.uid} value={u.uid}>
                {u.displayName || 'No Name'} ({u.email}) — Current: [{u.role || 'user'}]
              </option>
            ))}
          </select>

          <select
            value={selectedRoleToAssign}
            onChange={(e: any) => setSelectedRoleToAssign(e.target.value)}
            className="w-full sm:w-44 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-semibold focus:outline-none"
          >
            <option value="user">Regular User</option>
            <option value="support">Support Staff</option>
            <option value="admin">Administrator</option>
            <option value="super_admin">Super Admin</option>
          </select>

          <button
            onClick={handleAssignRole}
            disabled={updatingRole}
            className="w-full sm:w-auto px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold transition-all cursor-pointer"
          >
            {updatingRole ? 'Updating...' : 'Update Role'}
          </button>
        </div>
      </div>
    </div>
  );
};
