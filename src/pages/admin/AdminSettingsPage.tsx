import React, { useCallback, useEffect, useState } from 'react';
import {
  Settings,
  Shield,
  Save,
  Send,
} from 'lucide-react';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  fetchSitePlatformConfig,
  formatTelegramDisplay,
  normalizeTelegramLink,
  saveSitePlatformConfig,
} from '../../lib/siteConfigApi';
import { fetchAllUsersForAdmin } from '../../lib/walletApi';
import { useToast } from '../../components/admin/ToastProvider';
import type { AdminRole } from '../../types/admin';
import type { UserProfile } from '../../types/dashboard';

export const AdminSettingsPage: React.FC = () => {
  const [siteName, setSiteName] = useState('VAULT PANEL');
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [registrationEnabled, setRegistrationEnabled] = useState(true);
  const [minDeposit, setMinDeposit] = useState('50');
  const [maxDeposit, setMaxDeposit] = useState('50000');
  const [orderEnabled, setOrderEnabled] = useState(true);

  // Telegram Channel, Support ID & Admin ID Config
  const [telegramChannelUrl, setTelegramChannelUrl] = useState('');
  const [telegramChannelName, setTelegramChannelName] = useState('Official Telegram Channel');
  const [telegramSupportId, setTelegramSupportId] = useState('');
  const [telegramAdminId, setTelegramAdminId] = useState('');
  const [telegramPopupEnabled, setTelegramPopupEnabled] = useState(true);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Role Assignment Section
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [selectedUserToPromote, setSelectedUserToPromote] = useState('');
  const [selectedRoleToAssign, setSelectedRoleToAssign] = useState<AdminRole>('admin');
  const [updatingRole, setUpdatingRole] = useState(false);

  const { showToast } = useToast();

  const fetchSettingsAndUsers = useCallback(async () => {
    setLoading(true);
    try {
      const [cfg, users] = await Promise.all([
        fetchSitePlatformConfig(),
        fetchAllUsersForAdmin().catch(() => [] as UserProfile[]),
      ]);

      setSiteName(cfg.siteName || 'VAULT PANEL');
      setMaintenanceMode(cfg.maintenanceMode ?? false);
      setRegistrationEnabled(cfg.registrationEnabled ?? true);
      setMinDeposit(String(cfg.minDepositAmount ?? 50));
      setMaxDeposit(String(cfg.maxDepositAmount ?? 50000));
      setOrderEnabled(cfg.orderEnabled ?? true);
      setTelegramChannelUrl(cfg.telegramChannelUrl || '');
      setTelegramChannelName(cfg.telegramChannelName || 'Official Telegram Channel');
      setTelegramSupportId(cfg.telegramSupportId || '');
      setTelegramAdminId(cfg.telegramAdminId || '');
      setTelegramPopupEnabled(cfg.telegramPopupEnabled ?? true);

      setUsersList(users);
      if (users.length > 0) {
        setSelectedUserToPromote((prev) => prev || users[0].uid);
      }
    } catch (err: any) {
      showToast('error', 'Error loading settings: ' + (err?.message || 'Unknown error'));
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void fetchSettingsAndUsers();
  }, [fetchSettingsAndUsers]);

  const handleSaveGeneralSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveSitePlatformConfig({
        siteName: siteName.trim(),
        maintenanceMode,
        registrationEnabled,
        minDepositAmount: parseFloat(minDeposit) || 50,
        maxDepositAmount: parseFloat(maxDeposit) || 50000,
        orderEnabled,
        telegramChannelUrl: telegramChannelUrl.trim(),
        telegramChannelName: telegramChannelName.trim(),
        telegramSupportId: telegramSupportId.trim(),
        telegramAdminId: telegramAdminId.trim(),
        telegramPopupEnabled,
      });
      showToast('success', 'Platform & Telegram settings saved successfully.');
    } catch (err: any) {
      showToast('error', 'Failed to save settings: ' + (err?.message || 'Unknown error'));
    } finally {
      setSaving(false);
    }
  };

  const handleAssignRole = async () => {
    if (!selectedUserToPromote) return;
    setUpdatingRole(true);
    try {
      await Promise.race([
        updateDoc(doc(db, 'users', selectedUserToPromote), {
          role: selectedRoleToAssign,
          updatedAt: serverTimestamp(),
        }),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Firestore role update timed out.')), 4000)
        ),
      ]);

      showToast('success', `Assigned "${selectedRoleToAssign}" role to user.`);
      void fetchSettingsAndUsers();
    } catch (err: any) {
      showToast('error', 'Role assignment error: ' + (err?.message || 'Unknown error'));
    } finally {
      setUpdatingRole(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">System Settings</h1>
        <p className="text-sm text-slate-400">
          Global platform operational flags, Telegram channel &amp; admin ID settings, and role management
        </p>
      </div>

      {/* General Settings + Telegram Configuration Form */}
      <form onSubmit={handleSaveGeneralSettings} className="space-y-6">
        <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
              <Settings className="w-4 h-4 text-amber-400" />
              <span>Core Platform Configuration</span>
            </h2>
            {loading && <SquareMorphLoader className="w-4 h-4 text-slate-400" />}
          </div>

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
        </div>

        {/* Telegram Channel, Support ID & Admin ID Card */}
        <div className="p-6 rounded-2xl bg-slate-900/70 border border-sky-500/30 space-y-5">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
              <Send className="w-4 h-4 text-sky-400" />
              <span>Telegram Channel &amp; Support Telegram ID</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Yahan se aap apna Official Telegram Channel aur Support Telegram ID add/update kar sakte hain. Ye details website footer, Contact Helpdesk, Support page, Legal pages aur login popup par show hoti hain.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-slate-300 font-semibold mb-1">
                Telegram Channel Link or Username
              </label>
              <input
                type="text"
                value={telegramChannelUrl}
                onChange={(e) => setTelegramChannelUrl(e.target.value)}
                placeholder="e.g., https://t.me/yourchannel or @yourchannel"
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-sky-500 text-white focus:outline-none"
              />
              {telegramChannelUrl.trim() && (
                <div className="mt-1 text-[11px] text-sky-300/90 truncate">
                  Preview: {formatTelegramDisplay(telegramChannelUrl)}
                  {normalizeTelegramLink(telegramChannelUrl)
                    ? ` → ${normalizeTelegramLink(telegramChannelUrl)}`
                    : ''}
                </div>
              )}
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1">
                Support Telegram ID / Username
              </label>
              <input
                type="text"
                value={telegramSupportId}
                onChange={(e) => setTelegramSupportId(e.target.value)}
                placeholder="e.g., @vaultpanel_support or https://t.me/vaultpanel_support"
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 text-white focus:outline-none"
              />
              {telegramSupportId.trim() && (
                <div className="mt-1 text-[11px] text-cyan-300/90 truncate">
                  Preview: {formatTelegramDisplay(telegramSupportId)}
                  {normalizeTelegramLink(telegramSupportId)
                    ? ` → ${normalizeTelegramLink(telegramSupportId)}`
                    : ''}
                </div>
              )}
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1">
                Channel Popup Heading (Optional)
              </label>
              <input
                type="text"
                value={telegramChannelName}
                onChange={(e) => setTelegramChannelName(e.target.value)}
                placeholder="Official Telegram Channel"
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-sky-500 text-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1">
                Admin Telegram ID / Username (Optional)
              </label>
              <input
                type="text"
                value={telegramAdminId}
                onChange={(e) => setTelegramAdminId(e.target.value)}
                placeholder="e.g., @your_admin_id or https://t.me/your_admin_id"
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-sky-500 text-white focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="w-full flex items-center gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={telegramPopupEnabled}
                  onChange={(e) => setTelegramPopupEnabled(e.target.checked)}
                  className="rounded bg-slate-900 border-slate-800 text-sky-500"
                />
                <div>
                  <div className="text-xs font-bold text-white">Show Telegram Popup on User Login</div>
                  <div className="text-[10px] text-slate-400">
                    Displays channel &amp; support Telegram ID popup on login with a Skip option
                  </div>
                </div>
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-white text-xs font-bold hover:brightness-110 disabled:opacity-60 transition-all cursor-pointer"
          >
            {saving ? <SquareMorphLoader className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'Saving...' : 'Save All Settings'}</span>
          </button>
        </div>
      </form>

      {/* Staff & Admin Privilege Control */}
      <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
          <Shield className="w-4 h-4 text-purple-400" />
          <span>Admin &amp; Support Role Delegation</span>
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
            onChange={(e) => setSelectedRoleToAssign(e.target.value as AdminRole)}
            className="w-full sm:w-44 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-semibold focus:outline-none"
          >
            <option value="user">Regular User</option>
            <option value="support">Support Staff</option>
            <option value="admin">Administrator</option>
            <option value="super_admin">Super Admin</option>
          </select>

          <button
            type="button"
            onClick={() => void handleAssignRole()}
            disabled={updatingRole}
            className="w-full sm:w-auto px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white font-bold transition-all cursor-pointer"
          >
            {updatingRole ? 'Updating...' : 'Update Role'}
          </button>
        </div>
      </div>
    </div>
  );
};
