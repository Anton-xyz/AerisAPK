import { Capacitor } from '@capacitor/core';
import { create } from 'zustand';
import {
  browserLocalPersistence,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { useDeviceStore } from '@/data/deviceStore';
import { firebaseServices } from '@/data/firebase';
import { resetGuestSessionData } from '@/data/guestSession';
import { useLiveStore } from '@/data/liveStore';

export interface AuthUserProfile {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

export interface AuthState {
  configured: boolean;
  initialized: boolean;
  authLoading: boolean;
  user: AuthUserProfile | null;
  submitting: boolean;
  error: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  clearError: () => void;
}

function toUserProfile(user: User | null): AuthUserProfile | null {
  if (!user) return null;
  return {
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
    photoURL: user.photoURL,
  };
}

function getAuthErrorCode(err: unknown): string | null {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String(err.code);
  }
  return null;
}

function mapAuthError(err: unknown): string {
  const code = getAuthErrorCode(err);
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Login dibatalkan. Jendela masuk Google ditutup sebelum selesai.';
    case 'auth/cancelled-popup-request':
      return 'Permintaan login dibatalkan. Silakan coba lagi.';
    case 'auth/popup-blocked':
      return 'Popup login diblokir oleh browser. Izinkan popup atau coba lagi.';
    case 'auth/unauthorized-domain':
      return 'Domain aplikasi belum terdaftar di Authorized Domains pada Firebase Console.';
    case 'auth/operation-not-allowed':
      return 'Provider login Google belum diaktifkan di Firebase Console.';
    case 'auth/user-disabled':
      return 'Akun Google ini dinonaktifkan pada proyek Firebase.';
    case 'auth/network-request-failed':
      return 'Koneksi jaringan gagal saat menghubungi layanan Google/Firebase.';
    case 'auth/web-storage-unsupported':
      return 'Penyimpanan lokal browser tidak didukung atau diblokir. Aktifkan cookie/storage untuk masuk.';
    default: {
      const msg = err instanceof Error ? err.message : '';
      if (/cancel|12501/i.test(msg)) {
        return 'Login dibatalkan sebelum selesai.';
      }
      if (/10:|developer_error/i.test(msg)) {
        return 'Konfigurasi SHA-1 atau Google Sign-In di Firebase Console belum cocok dengan aplikasi ini.';
      }
      return msg || 'Gagal masuk dengan akun Google.';
    }
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  configured: firebaseServices.configured,
  initialized: !firebaseServices.configured,
  authLoading: firebaseServices.configured,
  user: null,
  submitting: false,
  error: null,

  signInWithGoogle: async () => {
    const auth = firebaseServices.auth;
    if (!auth) {
      set({ error: 'Konfigurasi Firebase belum lengkap.' });
      return;
    }

    set({ submitting: true, error: null });
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    try {
      if (Capacitor.isNativePlatform()) {
        await setPersistence(auth, browserLocalPersistence);
        const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
        const result = await FirebaseAuthentication.signInWithGoogle();
        const idToken = result.credential?.idToken;
        if (!idToken) {
          throw new Error('Token Google tidak diterima dari perangkat Android.');
        }
        const credential = GoogleAuthProvider.credential(idToken);
        await signInWithCredential(auth, credential);
        set({ submitting: false });
        return;
      }

      // Panggil signInWithPopup langsung dalam user gesture sinkron (tanpa await sebelumnya)
      // agar Safari iOS/macOS & iOS PWA tidak memblokir popup sebagai non-user-initiated.
      try {
        await signInWithPopup(auth, provider);
        set({ submitting: false });
      } catch (popupErr: unknown) {
        const code = getAuthErrorCode(popupErr);
        if (
          code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment'
        ) {
          await signInWithRedirect(auth, provider);
          return;
        }
        throw popupErr;
      }
    } catch (err: unknown) {
      set({ submitting: false, error: mapAuthError(err) });
    }
  },

  signOut: async () => {
    const auth = firebaseServices.auth;
    if (Capacitor.isNativePlatform()) {
      const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
      await FirebaseAuthentication.signOut().catch(() => undefined);
    }
    if (!auth) return;
    await firebaseSignOut(auth);
  },

  clearError: () => {
    set({ error: null });
  },
}));

if (firebaseServices.auth) {
  const auth = firebaseServices.auth;

  const authSafetyTimer =
    typeof window !== 'undefined'
      ? window.setTimeout(() => {
          const cur = useAuthStore.getState();
          if (cur.authLoading) {
            useAuthStore.setState({ authLoading: false, initialized: true });
          }
        }, 1500)
      : null;

  void getRedirectResult(auth).catch((err: unknown) => {
    useAuthStore.setState({
      submitting: false,
      error: mapAuthError(err),
    });
  });

  let previousAuthUid: string | null = null;

  onAuthStateChanged(auth, (firebaseUser) => {
    if (authSafetyTimer !== null) {
      window.clearTimeout(authSafetyTimer);
    }
    const nextUid = firebaseUser ? firebaseUser.uid : null;
    const liveState = useLiveStore.getState();
    const pendingDevice = nextUid ? liveState.pendingGuestDevice : null;

    if (nextUid && previousAuthUid === null) {
      // Transisi Guest -> Authenticated: bersihkan seluruh data sesi tamu ke 0
      // sebelum memuat data resmi milik akun yang baru login.
      resetGuestSessionData();
      if (pendingDevice) {
        useLiveStore.getState().setPendingGuestDevice(null);
      }
    } else if (!nextUid && previousAuthUid !== null) {
      resetGuestSessionData();
    }

    previousAuthUid = nextUid;
    useDeviceStore.getState().bindUserDevices(nextUid);
    if (nextUid && pendingDevice) {
      useDeviceStore.getState().addDevice(pendingDevice.id, pendingDevice.label);
    }

    useAuthStore.setState({
      user: toUserProfile(firebaseUser),
      initialized: true,
      authLoading: false,
      submitting: false,
    });
  });
}
