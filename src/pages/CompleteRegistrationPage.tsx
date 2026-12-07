import React, { useState } from 'react';
import { Navigate, Link, useNavigate } from 'react-router-dom';
import {
  Shield,
  CheckCircle2,
  Loader2,
  AlertCircle,
  UserCheck,
  Phone,
  LogOut,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { completeGoogleRegistration } from '../lib/walletApi';
import { AuthLoadingScreen } from '../components/ProtectedRoute';

export const CompleteRegistrationPage: React.FC = () => {
  const {
    user,
    loading,
    needsRegistration,
    checkingRegistration,
    markRegistrationComplete,
    logout,
  } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(
    user?.displayName || user?.email?.split('@')[0] || ''
  );
  const [phone, setPhone] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading || checkingRegistration) {
    return <AuthLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!needsRegistration) {
    return <Navigate to="/dashboard/services" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = displayName.trim();
    if (cleanName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }

    const digits = phone.replace(/\D/g, '');
    if (digits.length < 10) {
      setError('Please enter a valid 10-digit Mobile / WhatsApp number.');
      return;
    }

    if (!acceptedTerms) {
      setError('Please accept the Terms of Service to complete your registration.');
      return;
    }

    setSubmitting(true);
    try {
      await completeGoogleRegistration({
        uid: user.uid,
        email: user.email || '',
        displayName: cleanName,
        phone: phone.trim(),
      });
      markRegistrationComplete(cleanName);
      navigate('/dashboard/services', { replace: true });
    } catch (err) {
      setError((err as Error)?.message || 'Failed to complete registration. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 bg-grid-pattern flex flex-col items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-3xl h-96 radial-glow pointer-events-none" />

      <div className="w-full max-w-md relative z-10 rounded-2xl bg-slate-900/95 border border-slate-800 p-6 sm:p-8 shadow-2xl backdrop-blur-xl space-y-5">
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 p-0.5 mb-3 shadow-lg shadow-indigo-600/30">
            <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
              <Shield className="w-6 h-6 text-cyan-400" />
            </div>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
            Complete Your Registration
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            One-time setup using your connected Google account — after this you stay signed in!
          </p>
        </div>

        {/* Connected Google Profile Badge */}
        <div className="p-3.5 rounded-xl bg-slate-950/80 border border-emerald-500/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Google User'}
                className="w-10 h-10 rounded-full border border-emerald-400 flex-shrink-0"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-emerald-500/20 border border-emerald-400 flex items-center justify-center text-sm font-bold text-emerald-300 flex-shrink-0">
                {(user.email || 'U')[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
                <span>Google Account Linked</span>
              </div>
              <div className="text-xs text-slate-300 truncate font-mono">{user.email}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => logout()}
            title="Use a different Google account"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-300 cursor-pointer flex-shrink-0"
          >
            <LogOut className="w-3 h-3" />
            <span>Switch</span>
          </button>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Full Name *
            </label>
            <div className="relative">
              <UserCheck className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Enter your full name"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 text-sm text-white placeholder-slate-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Mobile / WhatsApp Number *
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 text-sm text-white placeholder-slate-500 focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-400">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 rounded bg-slate-950 border-slate-700 text-cyan-500"
            />
            <span>
              I confirm these details belong to me and agree to Vault Panel&apos;s{' '}
              <Link to="/terms" target="_blank" className="text-cyan-400 hover:underline">
                Terms of Service
              </Link>
              ,{' '}
              <Link to="/privacy" target="_blank" className="text-cyan-400 hover:underline">
                Privacy Policy
              </Link>
              , and{' '}
              <Link to="/refund" target="_blank" className="text-cyan-400 hover:underline">
                Refund &amp; Service Policy
              </Link>
              .
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-500 hover:from-indigo-500 hover:to-cyan-400 disabled:opacity-60 text-sm font-bold text-white shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Creating Your Account...</span>
              </>
            ) : (
              <>
                <span>Complete Registration &amp; Enter Panel</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
