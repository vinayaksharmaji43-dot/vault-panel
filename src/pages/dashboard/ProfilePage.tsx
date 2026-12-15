import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Mail,
  Calendar,
  User as UserIcon,
  Lock,
  Camera,
  Wallet,
  TrendingUp,
  ShoppingBag,
  CheckCircle2,
  Clock,
  Settings,
  LogOut,
  AlertCircle,
  BarChart3,
} from 'lucide-react';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { updateProfile } from 'firebase/auth';
import { db, auth } from '../../lib/firebase';
import { uploadFileToSupabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { fetchUserWalletAndTransactions } from '../../lib/walletApi';
import { CardsSkeleton } from '../../components/dashboard/LoadingSkeleton';
import type { OrderDoc } from '../../types/dashboard';

export const ProfilePage: React.FC = () => {
  const { user, userProfile, refreshProfile, logout } = useAuth();
  const navigate = useNavigate();

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [walletBalance, setWalletBalance] = useState(0);
  const [totalSpent, setTotalSpent] = useState(0);
  const [currency, setCurrency] = useState('INR');
  const [orders, setOrders] = useState<OrderDoc[]>([]);

  const loadAccountStats = useCallback(async () => {
    if (!user) return;
    setStatsError(null);
    try {
      const walletData = await fetchUserWalletAndTransactions(user.uid);
      setWalletBalance(Number(walletData.wallet.availableBalance || 0));
      setTotalSpent(Number(walletData.wallet.totalSpending || 0));
      setCurrency(walletData.wallet.currency || 'INR');
      setOrders(walletData.orders || []);
    } catch (err) {
      setStatsError((err as Error)?.message || 'Failed to load account statistics.');
    } finally {
      setStatsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    setStatsLoading(true);
    void loadAccountStats();

    const handleWalletSync = () => {
      void loadAccountStats();
    };
    window.addEventListener('vault:wallet-updated', handleWalletSync);
    window.addEventListener('focus', handleWalletSync);
    return () => {
      window.removeEventListener('vault:wallet-updated', handleWalletSync);
      window.removeEventListener('focus', handleWalletSync);
    };
  }, [loadAccountStats]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    if (!file.type.startsWith('image/')) {
      alert('Please upload an image file.');
      return;
    }

    setUploadingAvatar(true);
    setStatusMessage(null);
    try {
      const res = await uploadFileToSupabase(file, 'vault-assets', 'avatars');
      if (res.url) {
        if (auth.currentUser) {
          await updateProfile(auth.currentUser, { photoURL: res.url });
        }

        await updateDoc(doc(db, 'users', user.uid), {
          photoURL: res.url,
          updatedAt: serverTimestamp(),
        });

        await refreshProfile();
        setStatusMessage('Profile photo updated successfully!');
      }
    } catch (err: any) {
      alert('Avatar upload error: ' + err.message);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const creationDate =
    userProfile?.createdAt
      ? formatDate(userProfile.createdAt)
      : user?.metadata?.creationTime
      ? formatDate(user.metadata.creationTime)
      : '—';

  const totalOrders = orders.length;
  const completedOrders = orders.filter((o) => o.status === 'Completed').length;
  const pendingOrders = orders.filter(
    (o) => o.status === 'Pending' || o.status === 'Processing'
  ).length;

  const accountStatCards = [
    {
      label: 'Wallet Balance',
      value: formatCurrency(walletBalance, currency),
      subtext: 'Available balance',
      icon: Wallet,
      iconBg: 'from-blue-600 to-cyan-500',
      hoverBorder: 'hover:border-cyan-500/40',
    },
    {
      label: 'Total Spent',
      value: formatCurrency(totalSpent, currency),
      subtext: 'Cumulative order spend',
      icon: TrendingUp,
      iconBg: 'from-indigo-600 to-purple-500',
      hoverBorder: 'hover:border-purple-500/40',
    },
    {
      label: 'Total Orders',
      value: totalOrders.toLocaleString(),
      subtext: 'All-time submitted',
      icon: ShoppingBag,
      iconBg: 'from-blue-600 to-indigo-500',
      hoverBorder: 'hover:border-blue-500/40',
    },
    {
      label: 'Completed Orders',
      value: completedOrders.toLocaleString(),
      subtext: 'Delivered orders',
      icon: CheckCircle2,
      iconBg: 'from-emerald-600 to-cyan-500',
      hoverBorder: 'hover:border-emerald-500/40',
    },
    {
      label: 'Pending & Processing Orders',
      value: pendingOrders.toLocaleString(),
      subtext: 'Currently in progress',
      icon: Clock,
      iconBg: 'from-sky-600 to-indigo-500',
      hoverBorder: 'hover:border-sky-500/40',
    },
  ];

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">My Profile</h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Your protected Google account identity, statistics, and VAULT PANEL profile details.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            to="/dashboard/settings"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-200 hover:text-white transition-colors"
          >
            <Settings className="w-3.5 h-3.5 text-cyan-400" />
            <span>Account Settings</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs font-semibold text-rose-300 hover:text-rose-200 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-semibold text-emerald-300">
          {statusMessage}
        </div>
      )}

      {/* Profile Identity Card */}
      <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row items-center gap-5 pb-6 border-b border-slate-800">
          <div className="relative group">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Profile'}
                className="w-20 h-20 rounded-2xl border-2 border-cyan-400 shadow-lg object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-20 h-20 rounded-2xl bg-indigo-600/30 border-2 border-indigo-400 flex items-center justify-center text-3xl font-bold text-white">
                {(user?.displayName || user?.email || 'U')[0].toUpperCase()}
              </div>
            )}

            <label className="absolute inset-0 rounded-2xl bg-slate-950/70 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white cursor-pointer transition-opacity text-[10px] font-semibold">
              {uploadingAvatar ? (
                <SquareMorphLoader className="w-5 h-5 text-cyan-400" />
              ) : (
                <>
                  <Camera className="w-5 h-5 text-cyan-400 mb-0.5" />
                  <span>Change</span>
                </>
              )}
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                disabled={uploadingAvatar}
                className="hidden"
              />
            </label>
          </div>

          <div className="text-center sm:text-left">
            <h3 className="text-xl font-bold text-white">
              {user?.displayName || userProfile?.displayName || 'VAULT PANEL Member'}
            </h3>
            <p className="text-sm text-cyan-300 font-mono">{user?.email}</p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mt-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                <ShieldCheck className="w-3.5 h-3.5" />
                Verified Google Account
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
              <UserIcon className="w-3.5 h-3.5 text-indigo-400" />
              <span>Full Name</span>
            </div>
            <div className="font-semibold text-white">
              {user?.displayName || userProfile?.displayName || '—'}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
              <Mail className="w-3.5 h-3.5 text-cyan-400" />
              <span>Email Address</span>
            </div>
            <div className="font-semibold text-white truncate">{user?.email || '—'}</div>
          </div>

          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
              <Calendar className="w-3.5 h-3.5 text-amber-400" />
              <span>Account Creation Date</span>
            </div>
            <div className="font-semibold text-white">{creationDate}</div>
          </div>

          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
              <Lock className="w-3.5 h-3.5 text-emerald-400" />
              <span>Account Status</span>
            </div>
            <div className="font-semibold text-emerald-400 capitalize">
              {userProfile?.status || 'active'}
            </div>
          </div>
        </div>
      </div>

      {/* Account Statistics Section */}
      <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600/25 to-cyan-500/20 border border-blue-500/30 flex items-center justify-center text-cyan-300">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white">Account Statistics</h3>
              <p className="text-[11px] sm:text-xs text-slate-400">
                Live balance and order metrics synchronized with your VAULT PANEL account.
              </p>
            </div>
          </div>

          <Link
            to="/dashboard/wallet?addFunds=true"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-400/30 text-xs font-semibold text-cyan-300 transition-colors"
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Add Funds</span>
          </Link>
        </div>

        {statsError && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{statsError}</span>
          </div>
        )}

        {statsLoading ? (
          <CardsSkeleton count={5} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
            {accountStatCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className={`group rounded-2xl bg-slate-950/75 border border-slate-800/90 ${card.hoverBorder} p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-blue-950/40`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 leading-tight">
                      {card.label}
                    </span>
                    <div
                      className={`w-8 h-8 rounded-xl bg-gradient-to-br ${card.iconBg} flex items-center justify-center shadow-md shrink-0 transition-transform duration-200 group-hover:scale-105`}
                    >
                      <Icon className="w-4 h-4 text-white" />
                    </div>
                  </div>
                  <div className="text-xl font-extrabold text-white tracking-tight truncate">
                    {card.value}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">{card.subtext}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
