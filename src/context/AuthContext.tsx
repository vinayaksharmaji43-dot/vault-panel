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
  onAuthStateChanged,
  onIdTokenChanged,
  signOutUser,
  type User,
} from '../lib/firebase';
import type { UserProfile } from '../types/dashboard';
import { syncUserToDirectory } from '../lib/walletApi';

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
    const isSuperAdminEmail = firebaseUser.email?.toLowerCase() === 'vinayaksharmaji43@gmail.com';
    try {
      // 3-second timeout protection so slow networks never block or hang the app
      const syncTimeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Profile sync timeout')), 3000)
      );

      const performSync = async () => {
        // Check if user has pre-granted or assigned admin role in adminUsers
        let assignedAdminRole: string | null = null;
        if (!isSuperAdminEmail) {
          try {
            const adminSnap = await getDoc(doc(db, 'adminUsers', firebaseUser.uid));
            if (adminSnap.exists() && adminSnap.data().role) {
              assignedAdminRole = adminSnap.data().role;
            } else if (firebaseUser.email) {
              const emailKey = firebaseUser.email.toLowerCase().replace(/[^a-z0-9]/g, '_');
              const emailSnap = await getDoc(doc(db, 'adminUsers', emailKey));
              if (emailSnap.exists() && emailSnap.data().role) {
                assignedAdminRole = emailSnap.data().role;
                await setDoc(
                  doc(db, 'adminUsers', firebaseUser.uid),
                  {
                    uid: firebaseUser.uid,
                    email: firebaseUser.email,
                    role: assignedAdminRole,
                    linkedAt: serverTimestamp(),
                  },
                  { merge: true }
                );
              }
            }
          } catch {}
        }

        // Sync or create user profile in Firestore
        const userRef = doc(db, 'users', firebaseUser.uid);
        const snap = await getDoc(userRef);

        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          if (data.status === 'suspended') {
            setSessionError('Your account has been suspended. Please contact support.');
            await signOutUser();
            setUser(null);
            setUserProfile(null);
            try { localStorage.removeItem(`vp_profile_${firebaseUser.uid}`); } catch {}
            return;
          }
          if (isSuperAdminEmail && data.role !== 'super_admin') {
            await setDoc(userRef, { role: 'super_admin', updatedAt: serverTimestamp() }, { merge: true });
            data.role = 'super_admin';
          } else if (assignedAdminRole && data.role !== assignedAdminRole) {
            await setDoc(userRef, { role: assignedAdminRole, updatedAt: serverTimestamp() }, { merge: true });
            data.role = assignedAdminRole as any;
          }
          setUserProfile(data);
          try { localStorage.setItem(`vp_profile_${firebaseUser.uid}`, JSON.stringify(data)); } catch {}
        } else {
          const targetRole = isSuperAdminEmail
            ? 'super_admin'
            : (assignedAdminRole as any) || 'user';

          const newProfile: UserProfile = {
            uid: firebaseUser.uid,
            email: firebaseUser.email || '',
            displayName: firebaseUser.displayName || 'Vault Panel User',
            photoURL: firebaseUser.photoURL || '',
            role: targetRole,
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
          try { localStorage.setItem(`vp_profile_${firebaseUser.uid}`, JSON.stringify(newProfile)); } catch {}
        }
      };

      await Promise.race([performSync(), syncTimeout]);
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
        try { localStorage.removeItem(`vp_profile_${firebaseUser.uid}`); } catch {}
      } else {
        // Fallback: check cached profile from localStorage
        let cached: UserProfile | null = null;
        try {
          const raw = localStorage.getItem(`vp_profile_${firebaseUser.uid}`);
          if (raw) cached = JSON.parse(raw);
        } catch {}

        if (cached) {
          if (isSuperAdminEmail) cached.role = 'super_admin';
          setUserProfile(cached);
        } else {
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
        }
      }
    }
  }, []);

  useEffect(() => {
    let unsubAuth: (() => void) | undefined;
    let unsubToken: (() => void) | undefined;
    let mounted = true;

    // Attach auth listener immediately
    unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (!mounted) return;
      if (firebaseUser) {
        setUser(firebaseUser);
        const isSuperAdminEmail = firebaseUser.email?.toLowerCase() === 'vinayaksharmaji43@gmail.com';
        let initialRole: UserProfile['role'] = isSuperAdminEmail ? 'super_admin' : 'user';
        try {
          const raw = localStorage.getItem(`vp_profile_${firebaseUser.uid}`);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed.role) initialRole = isSuperAdminEmail ? 'super_admin' : parsed.role;
          }
        } catch {}

        // Build an instant profile from the cached data / Firebase user object so the
        // dashboard renders instantly — zero network wait.
        setUserProfile({
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: firebaseUser.displayName || 'Vault Panel User',
          photoURL: firebaseUser.photoURL || '',
          role: initialRole,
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
        syncUserToDirectory({
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName,
        }).catch(() => {});
      }
    });

    unsubToken = onIdTokenChanged(auth, (firebaseUser) => {
      if (!mounted) return;
      if (!firebaseUser) {
        setUser(null);
        setUserProfile(null);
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
