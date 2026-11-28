import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  persistenceReady,
  onAuthStateChanged,
  onIdTokenChanged,
  signOutUser,
  type User,
} from '../lib/firebase';
import type { UserProfile } from '../types/dashboard';

interface AuthContextValue {
  user: User | null;
  userProfile: UserProfile | null;
  loading: boolean;
  sessionError: string | null;
  clearSessionError: () => void;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const syncAndVerifyUser = useCallback(async (firebaseUser: User) => {
    try {
      // Force-check token validity (catches revoked/expired sessions)
      const idToken = await firebaseUser.getIdToken(false);

      // Verify user access and account status on Cloudflare Worker backend if available
      try {
        const res = await fetch('/api/auth/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
        });
        if (res.status === 401 || res.status === 403) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setSessionError(data.error || 'Your session has expired or access was revoked.');
          await signOutUser();
          setUser(null);
          setUserProfile(null);
          return;
        }
      } catch {
        // Fallback when running under Vite dev/preview without Worker proxy
      }

      // Check if user is the designated primary super admin
      const isSuperAdminEmail = firebaseUser.email?.toLowerCase() === 'vinayaksharmaji43@gmail.com';

      // Sync or create user profile in Firestore (respecting firestore.rules)
      const userRef = doc(db, 'users', firebaseUser.uid);
      const snap = await getDoc(userRef);

      if (snap.exists()) {
        const data = snap.data() as UserProfile;
        if (data.status === 'suspended') {
          setSessionError('Your account has been suspended. Please contact support.');
          await signOutUser();
          setUser(null);
          setUserProfile(null);
          return;
        }
        if (isSuperAdminEmail && data.role !== 'super_admin') {
          await setDoc(userRef, { role: 'super_admin', updatedAt: serverTimestamp() }, { merge: true });
          data.role = 'super_admin';
        }
        setUserProfile(data);
      } else {
        const newProfile: UserProfile = {
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: firebaseUser.displayName || 'Vault Panel User',
          photoURL: firebaseUser.photoURL || '',
          role: isSuperAdminEmail ? 'super_admin' : 'user',
          status: 'active',
          notificationsEnabled: true,
          emailAlerts: true,
        };
        await setDoc(userRef, {
          ...newProfile,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setUserProfile(newProfile);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/user-token-expired' ||
        code === 'auth/user-disabled' ||
        code === 'auth/id-token-revoked'
      ) {
        setSessionError('Your session expired or was revoked. Please sign in again.');
        await signOutUser();
        setUser(null);
        setUserProfile(null);
      } else {
        // Keep authenticated user even if Firestore rules/network temporarily fail
        setUserProfile({
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: firebaseUser.displayName || 'Vault Panel User',
          photoURL: firebaseUser.photoURL || '',
          role: 'user',
          status: 'active',
          notificationsEnabled: true,
          emailAlerts: true,
        });
      }
    }
  }, []);

  useEffect(() => {
    let unsubAuth: (() => void) | undefined;
    let unsubToken: (() => void) | undefined;
    let mounted = true;

    // Attach auth listener immediately — don't block on persistenceReady
    // (setPersistence resolves almost instantly but the .then() pattern
    //  delays the listener attachment unnecessarily)
    persistenceReady.catch(() => {});  // swallow — persistence is best-effort

    unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (!mounted) return;
      if (firebaseUser) {
        setUser(firebaseUser);
        const isSuperAdminEmail = firebaseUser.email?.toLowerCase() === 'vinayaksharmaji43@gmail.com';
        // Build an instant profile from the Firebase user object so the
        // dashboard can render immediately — no network wait.
        setUserProfile({
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: firebaseUser.displayName || 'Vault Panel User',
          photoURL: firebaseUser.photoURL || '',
          role: isSuperAdminEmail ? 'super_admin' : 'user',
          status: 'active',
          notificationsEnabled: true,
          emailAlerts: true,
        });
      } else {
        setUser(null);
        setUserProfile(null);
      }
      // ✅ Clear loading IMMEDIATELY — no waiting for Firestore or /api calls
      setLoading(false);

      // Background: sync full profile & verify session (non-blocking)
      if (firebaseUser) {
        syncAndVerifyUser(firebaseUser).catch(() => {});
      }
    });

    unsubToken = onIdTokenChanged(auth, async (firebaseUser) => {
      if (!mounted) return;
      if (firebaseUser) {
        try {
          await firebaseUser.getIdTokenResult();
        } catch {
          setSessionError('Session expired. Please sign in again.');
          await signOutUser();
        }
      }
    });

    return () => {
      mounted = false;
      unsubAuth?.();
      unsubToken?.();
    };
  }, [syncAndVerifyUser]);

  const logout = useCallback(async () => {
    setSessionError(null);
    await signOutUser();
    setUser(null);
    setUserProfile(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (auth.currentUser) {
      await syncAndVerifyUser(auth.currentUser);
    }
  }, [syncAndVerifyUser]);

  const clearSessionError = useCallback(() => setSessionError(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        loading,
        sessionError,
        clearSessionError,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
