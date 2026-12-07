import React, { useState } from 'react';
import { Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Shield,
  ArrowRight,
  AlertCircle,
  Loader2,
  ArrowLeft,
  Globe,
  UserPlus,
  LogIn,
} from 'lucide-react';
import {
  signInWithGoogle,
  signInWithGoogleRedirect,
  signInWithEmail,
  registerWithEmail,
} from '../lib/firebase';
import {
  checkUserRegistrationStatus,
  completeGoogleRegistration,
} from '../lib/walletApi';
import { clearLoginAnnouncementSession } from '../lib/announcementApi';
import { useAuth } from '../context/AuthContext';
import { AuthLoadingScreen } from '../components/ProtectedRoute';

function getFriendlyAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing. Please try again.';
    case 'auth/popup-blocked':
      return 'Popup was blocked on your browser. Allow popups or use Email & Password below.';
    case 'auth/unauthorized-domain':
      return `Domain "${host}" is not authorized in Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. New user? Use the Register tab above.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Login above.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    default:
      return (err as Error)?.message || 'Authentication failed. Please try again.';
  }
}

export const LoginPage: React.FC = () => {
  const {
    user,
    loading,
    needsRegistration,
    checkingRegistration,
    markRegistrationComplete,
    sessionError,
    clearSessionError,
  } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [popupSlow, setPopupSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestedFrom = (location.state as { from?: { pathname: string } })?.from?.pathname;
  const from =
    !requestedFrom || requestedFrom === '/dashboard' || requestedFrom === '/dashboard/'
      ? '/dashboard/services'
      : requestedFrom;

  if (loading || checkingRegistration) {
    return <AuthLoadingScreen />;
  }

  if (user) {
    return <Navigate to={needsRegistration ? '/complete-registration' : from} replace />;
  }

  const handleGoogleLogin = async () => {
    clearSessionError();
    setError(null);
    setSubmitting(true);
    setPopupSlow(false);

    const slowTimer = setTimeout(() => {
      setPopupSlow(true);
    }, 4500);

    try {
      const cred = await signInWithGoogle();
      clearTimeout(slowTimer);
      if (cred?.user) {
        clearLoginAnnouncementSession(cred.user.uid);
        const isReg = await checkUserRegistrationStatus(
          cred.user.uid,
          cred.user.email
        ).catch(() => false);
        navigate(isReg ? from : '/complete-registration', { replace: true });
      }
    } catch (err: any) {
      clearTimeout(slowTimer);
      const code = err?.code || '';
      if (code === 'auth/popup-blocked' || code === 'auth/cancelled-popup-request') {
        setError('Popup was blocked by your browser. Allow popups or register/login with Email below.');
      } else {
        setError(getFriendlyAuthError(err));
      }
    } finally {
      clearTimeout(slowTimer);
      setSubmitting(false);
    }
  };

  const handleGoogleDirectRedirect = async () => {
    clearSessionError();
    setError(null);
    setRedirecting(true);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setError(getFriendlyAuthError(err));
      setRedirecting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearSessionError();
    setError(null);

    if (mode === 'register') {
      if (fullName.trim().length < 2) {
        setError('Please enter your full name (at least 2 characters).');
        return;
      }
      if (phone.replace(/\D/g, '').length < 10) {
        setError('Please enter a valid 10-digit Mobile / WhatsApp number.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const cred = await signInWithEmail(email.trim(), password);
        clearLoginAnnouncementSession(cred.user.uid);
        const isReg = await checkUserRegistrationStatus(
          cred.user.uid,
          cred.user.email
        ).catch(() => false);
        navigate(isReg ? from : '/complete-registration', { replace: true });
      } else {
        const cred = await registerWithEmail(email.trim(), password);
        clearLoginAnnouncementSession(cred.user.uid);
        await completeGoogleRegistration({
          uid: cred.user.uid,
          email: cred.user.email || email.trim(),
          displayName: fullName.trim(),
          phone: phone.trim(),
        });
        markRegistrationComplete(fullName.trim());
        navigate(from, { replace: true });
      }
    } catch (err) {
      setError(getFriendlyAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const activeError = error || sessionError;

  return (
    <div className="min-h-screen bg-slate-950 bg-grid-pattern flex flex-col items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-96 radial-glow pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to VAULT PANEL Overview</span>
        </Link>

        <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
          <div className="text-center mb-5">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 p-0.5 mb-3 shadow-lg shadow-indigo-600/30">
              <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
                <Shield className="w-6 h-6 text-cyan-400" />
              </div>
            </div>
            <h1 className="text-2xl font-extrabold text-white tracking-tight">
              VAULT PANEL
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              {mode === 'register'
                ? 'New User Registration — Create your account first'
                : 'Sign in to access your User Dashboard'}
            </p>
          </div>

          {/* Register First / Login Tabs */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950 border border-slate-800 mb-5">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mode === 'register'
                  ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Register (New User)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mode === 'login'
                  ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Login</span>
            </button>
          </div>

          {activeError && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
              <span>{activeError}</span>
            </div>
          )}

          {popupSlow && (
            <div className="mb-5 p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs text-amber-200 flex flex-col gap-2.5 animate-in fade-in">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                <span className="leading-snug">
                  Google popup is stuck or blocked? Allow popups in your browser, use Email &amp; Password below, or try Mobile Redirect.
                </span>
              </div>
              <button
                type="button"
                onClick={handleGoogleDirectRedirect}
                className="w-full py-2 px-3 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-xs shadow-md transition-all cursor-pointer text-center"
              >
                Try Mobile Redirect Sign-In
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={submitting || redirecting}
            className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-semibold text-sm shadow-md transition-all cursor-pointer disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
            ) : (
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.05h3.87c2.26-2.09 3.67-5.17 3.67-9.15z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.87-3.05c-1.08.72-2.45 1.16-4.06 1.16-3.13 0-5.78-2.11-6.73-4.96H1.25v3.15C3.25 21.36 7.35 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.24c-.25-.72-.38-1.49-.38-2.24s.13-1.52.38-2.24V6.61H1.25C.45 8.22 0 10.06 0 12s.45 3.78 1.25 5.39l4.02-3.15z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.35 0 3.25 2.64 1.25 6.61l4.02 3.15c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
            )}
            <span>
              {submitting
                ? 'Connecting to Google...'
                : mode === 'register'
                ? 'Register with Google (Recommended)'
                : 'Continue with Google (Recommended)'}
            </span>
          </button>

          <div className="mt-2">
            <button
              type="button"
              onClick={handleGoogleDirectRedirect}
              disabled={submitting || redirecting}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-slate-800/70 hover:bg-slate-800 border border-slate-700/70 text-slate-300 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              {redirecting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                  <span>Redirecting to Google...</span>
                </>
              ) : (
                <>
                  <Globe className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Redirect Google Sign-In (Mobile Browser Fallback)</span>
                </>
              )}
            </button>
          </div>

          <div className="relative my-5 flex items-center justify-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-800" />
            </div>
            <span className="relative px-3 bg-slate-900 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              {mode === 'register' ? 'or register with email' : 'or sign in with email'}
            </span>
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Mobile / WhatsApp Number *
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Email Address *
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@gmail.com"
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Password *
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-sm font-semibold text-white shadow-lg shadow-indigo-600/30 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <span>{mode === 'register' ? 'Create Account & Continue' : 'Sign In'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <p className="text-[11px] text-slate-400 text-center pt-1 leading-relaxed">
              By continuing, you agree to our{' '}
              <Link to="/terms" className="text-cyan-400 hover:underline">
                Terms of Service
              </Link>
              ,{' '}
              <Link to="/privacy" className="text-cyan-400 hover:underline">
                Privacy Policy
              </Link>
              , and{' '}
              <Link to="/refund" className="text-cyan-400 hover:underline">
                Refund Policy
              </Link>
              .
            </p>
          </form>
        </div>
      </div>
    </div>
  );
};
