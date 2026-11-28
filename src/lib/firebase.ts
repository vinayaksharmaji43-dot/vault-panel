import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import {
  getAuth,
  browserLocalPersistence,
  setPersistence,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  onIdTokenChanged,
  type User,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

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
export const db = getFirestore(app);

// Ensure persistent login across browser restarts and page refreshes
export const persistenceReady = setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.error('Failed to set browserLocalPersistence:', err);
});

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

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

export async function signInWithGoogle() {
  await persistenceReady;
  return signInWithPopup(auth, googleProvider);
}

export async function signInWithEmail(email: string, password: string) {
  await persistenceReady;
  return signInWithEmailAndPassword(auth, email, password);
}

export async function registerWithEmail(email: string, password: string) {
  await persistenceReady;
  return createUserWithEmailAndPassword(auth, email, password);
}

export async function signOutUser() {
  return signOut(auth);
}

export { onAuthStateChanged, onIdTokenChanged };
export type { User };
