import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { browserLocalPersistence, getAuth, setPersistence, type Auth } from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';
import type { Firestore } from 'firebase/firestore';

export interface FirebaseConfigState {
  configured: boolean;
  app: FirebaseApp | null;
  auth: Auth | null;
  rtdb: Database | null;
}

function readEnv(key: keyof ImportMetaEnv): string {
  const value: unknown = import.meta.env[key];
  return typeof value === 'string' ? value.trim() : '';
}

export function initFirebase(): FirebaseConfigState {
  const apiKey = readEnv('VITE_FIREBASE_API_KEY');
  const authDomain = readEnv('VITE_FIREBASE_AUTH_DOMAIN');
  const databaseURL = readEnv('VITE_FIREBASE_DATABASE_URL');
  const projectId = readEnv('VITE_FIREBASE_PROJECT_ID');
  const storageBucket = readEnv('VITE_FIREBASE_STORAGE_BUCKET');
  const messagingSenderId = readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID');
  const appId = readEnv('VITE_FIREBASE_APP_ID');

  if (!apiKey || !projectId || !databaseURL || !appId) {
    return {
      configured: false,
      app: null,
      auth: null,
      rtdb: null,
    };
  }

  const existing = getApps()[0];
  const app =
    existing ??
    initializeApp({
      apiKey,
      authDomain,
      databaseURL,
      projectId,
      storageBucket,
      messagingSenderId,
      appId,
    });

  const auth = getAuth(app);
  void setPersistence(auth, browserLocalPersistence).catch(() => {
    // Persistence fallback ditangani ulang saat sign-in
  });

  return {
    configured: true,
    app,
    auth,
    rtdb: getDatabase(app),
  };
}

export const firebaseServices = initFirebase();

let firestoreInstance: Firestore | null = null;

export async function getLazyFirestore(): Promise<Firestore | null> {
  if (!firebaseServices.app) return null;
  if (firestoreInstance) return firestoreInstance;
  const { getFirestore } = await import('firebase/firestore');
  firestoreInstance = getFirestore(firebaseServices.app);
  return firestoreInstance;
}

export async function ensureFirestoreNetworkEnabled(): Promise<void> {
  try {
    const db = await getLazyFirestore();
    if (!db) return;
    const { enableNetwork } = await import('firebase/firestore');
    await enableNetwork(db);
  } catch {
    // Non-blocking: Firestore akan otomatis mencoba ulang saat jaringan siap
  }
}
