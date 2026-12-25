import { initializeApp } from 'firebase/app';
import {
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  onIdTokenChanged,
  type User,
} from 'firebase/auth';
import { initializeFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyB90dexxharddcTt3G8KvDiEZ6BSCFWHwA',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'vault-panel-ca732.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'vault-panel-ca732',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'vault-panel-ca732.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '1027937092473',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:1027937092473:web:da4fa68c935b54e0eb65a8',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-1J31YQ0GDK',
};

const app = initializeApp(firebaseConfig);
export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
  popupRedirectResolver: browserPopupRedirectResolver,
});
export const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});

// Configure Google provider
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Defer Analytics initialization until after initial render
if (typeof window !== 'undefined') {
  const initAnalytics = () => {
    import('firebase/analytics')
      .then(async ({ getAnalytics, isSupported }) => {
        if (await isSupported()) {
          getAnalytics(app);
        }
      })
      .catch(() => {
        // Ignore analytics initialization errors (e.g., adblockers)
      });
  };
  if ('requestIdleCallback' in window) {
    (window as Window & { requestIdleCallback: (cb: () => void) => void }).requestIdleCallback(initAnalytics);
  } else {
    setTimeout(initAnalytics, 1500);
  }
}

/**
 * Google Sign-in via popup with automatic redirect fallback when mobile browsers block popups
 */
export async function signInWithGoogle() {
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      try {
        sessionStorage.setItem('vp_google_redirect_pending', '1');
      } catch {}
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

/**
 * Direct Google Sign-in via redirect (fallback for browsers where popups are blocked)
 */
export async function signInWithGoogleRedirect() {
  try {
    sessionStorage.setItem('vp_google_redirect_pending', '1');
  } catch {}
  return signInWithRedirect(auth, googleProvider);
}

/**
 * Checks if returning from a Google redirect sign-in
 */
export async function checkRedirectResult() {
  return getRedirectResult(auth);
}

export async function signInWithEmail(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email, password);
}

export async function registerWithEmail(email: string, password: string) {
  return createUserWithEmailAndPassword(auth, email, password);
}

export async function signOutUser() {
  return signOut(auth);
}

export { onAuthStateChanged, onIdTokenChanged };
export type { User };
