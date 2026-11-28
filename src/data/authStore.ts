import { create } from 'zustand';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { firebaseServices } from '@/data/firebase';

export interface AuthState {
  configured: boolean;
  initialized: boolean;
  user: User | null;
  submitting: boolean;
  error: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  clearError: () => void;
}

function mapAuthError(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = String(err.code);
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
      return 'Email atau kata sandi salah.';
    }
    if (code === 'auth/user-not-found') {
      return 'Akun tidak ditemukan.';
    }
    if (code === 'auth/invalid-email') {
      return 'Format email tidak valid.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Terlalu banyak percobaan login. Coba lagi nanti.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Koneksi jaringan gagal saat menghubungi Firebase Auth.';
    }
  }
  return err instanceof Error ? err.message : 'Gagal masuk ke Firebase Auth.';
}

export const useAuthStore = create<AuthState>((set) => ({
  configured: firebaseServices.configured,
  initialized: !firebaseServices.configured,
  user: null,
  submitting: false,
  error: null,

  signIn: async (email, password) => {
    const auth = firebaseServices.auth;
    if (!auth) {
      set({ error: 'Firebase belum dikonfigurasi.' });
      return;
    }
    set({ submitting: true, error: null });
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      set({ submitting: false });
    } catch (err: unknown) {
      set({ submitting: false, error: mapAuthError(err) });
    }
  },

  signOut: async () => {
    const auth = firebaseServices.auth;
    if (!auth) return;
    await firebaseSignOut(auth);
  },

  clearError: () => {
    set({ error: null });
  },
}));

if (firebaseServices.auth) {
  onAuthStateChanged(firebaseServices.auth, (user) => {
    useAuthStore.setState({ user, initialized: true });
  });
}
