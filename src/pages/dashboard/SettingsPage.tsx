import React, { useState } from 'react';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { Save, CheckCircle2, AlertCircle, Shield } from 'lucide-react';
import { db } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';

export const SettingsPage: React.FC = () => {
  const { user, userProfile, refreshProfile } = useAuth();

  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(
    userProfile?.notificationsEnabled ?? true
  );
  const [emailAlerts, setEmailAlerts] = useState<boolean>(
    userProfile?.emailAlerts ?? true
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        notificationsEnabled,
        emailAlerts,
        updatedAt: serverTimestamp(),
      });
      await refreshProfile();
      setSaved(true);
    } catch (err) {
      setError((err as Error)?.message || 'Failed to update settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Account Settings</h2>
        <p className="text-xs sm:text-sm text-slate-400">
          Manage your VAULT PANEL notification preferences and security settings.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {saved && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs sm:text-sm text-emerald-300 flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>Account settings saved successfully.</span>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6 sm:p-8 space-y-6"
      >
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="text-sm font-bold text-white">In-App Order Notifications</div>
            <div className="text-xs text-slate-400">
              Receive real-time notifications for order status updates and admin announcements.
            </div>
          </div>
          <input
            type="checkbox"
            checked={notificationsEnabled}
            onChange={(e) => setNotificationsEnabled(e.target.checked)}
            className="w-5 h-5 accent-indigo-500 cursor-pointer"
          />
        </div>

        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="text-sm font-bold text-white">Email Activity Alerts</div>
            <div className="text-xs text-slate-400">
              Receive email notifications for important account and support ticket updates.
            </div>
          </div>
          <input
            type="checkbox"
            checked={emailAlerts}
            onChange={(e) => setEmailAlerts(e.target.checked)}
            className="w-5 h-5 accent-indigo-500 cursor-pointer"
          />
        </div>

        <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex items-start gap-3 text-xs text-slate-300">
          <Shield className="w-4 h-4 text-cyan-400 flex-shrink-0 mt-0.5" />
          <div>
            <strong className="text-white block">Google Authentication Protection</strong>
            Your email, UID, and Google sign-in identity are managed by Firebase Authentication and cannot be altered manually.
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-500 hover:from-indigo-500 hover:to-cyan-400 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition-all cursor-pointer disabled:opacity-60"
        >
          {saving ? <SquareMorphLoader className="w-4 h-4" /> : <Save className="w-4 h-4" />}
          <span>{saving ? 'Saving...' : 'Save Preferences'}</span>
        </button>
      </form>
    </div>
  );
};
