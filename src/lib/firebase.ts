import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import {
  getAuth,
  browserLocalPersistence,
  setPersistence,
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
export const auth = getAuth(app);
export const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});

// Set persistence in background without blocking user gestures
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('browserLocalPersistence initialization:', err);
});

// Configure Google provider without forced account picker delay
const googleProvider = new GoogleAuthProvider();

// Initialize Analytics safely in supported browser environments
if (typeof window !== 'undefined') {
  isSupported()
    .then((supported) => {
      if (supported) {
        getAnalytics(app);
      }
    })
    .catch(() => {
      // Ignore analytics initialization errors (e.g., adblockers)
    });
}

/**
 * Fast Google Sign-in via popup (synchronous invocation preserves user gesture)
 */
export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

/**
 * Direct Google Sign-in via redirect (immune to popup blocking or cross-domain popup lag)
 */
export async function signInWithGoogleRedirect() {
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
