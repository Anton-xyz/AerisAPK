import { TriangleAlert } from 'lucide-react';
import { useAuthStore } from '@/data/authStore';
import { useLiveStore } from '@/data/liveStore';
import { ErrorState, StatusPill } from '@/design';

function GoogleGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#FFF"
        d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
      />
    </svg>
  );
}

export function LoginScreen() {
  const configured = useAuthStore((s) => s.configured);
  const submitting = useAuthStore((s) => s.submitting);
  const error = useAuthStore((s) => s.error);
  const signInWithGoogle = useAuthStore((s) => s.signInWithGoogle);
  const clearError = useAuthStore((s) => s.clearError);
  const deviceId = useLiveStore((s) => s.deviceId);

  return (
    <main className="min-h-[100dvh] w-full bg-bg text-on-surface flex flex-col justify-between overflow-x-hidden">
      <header className="h-[56px] border-b border-outline-nav">
        <div className="w-full max-w-[1440px] 2xl:max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <span className="text-[14px] sm:text-[15px] font-bold tracking-[0.04em] text-on-surface whitespace-nowrap">
              AERIS T2
            </span>
            <span className="tabular-nums rounded-[4px] bg-[#635BFF]/15 px-2 py-0.5 text-10 sm:text-11 font-semibold text-[#9A96FF] truncate">
              {deviceId}
            </span>
          </div>
          <StatusPill status="ok" label="MQTT" />
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center px-4 py-6">
        <div className="aeris-card w-full max-w-[380px] p-5 sm:p-6">
          <h1 className="text-[16px] font-semibold text-on-surface mb-1">AERIS T2</h1>
          <p className="text-12 text-nav-active-label mb-5">Masuk untuk akses dashboard.</p>

          {!configured ? (
            <div className="flex items-start gap-2.5 text-12 text-nav-active-label leading-relaxed border-t border-outline-nav pt-4">
              <TriangleAlert
                className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>
                Konfigurasi Firebase (<code className="text-11 text-on-surface">VITE_FIREBASE_*</code>)
                belum lengkap di <code className="text-11 text-on-surface">.env</code>.
              </span>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {error ? <ErrorState title="Gagal masuk" message={error} /> : null}

              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  if (error) clearError();
                  void signInWithGoogle();
                }}
                className="btn-violet-gradient inline-flex w-full items-center justify-center gap-2 rounded-[8px] px-4 py-[11px] text-12 font-semibold text-[#FFFFFF] transition-all duration-150 hover:brightness-110 active:brightness-95 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
              >
                <GoogleGlyph />
                <span>{submitting ? 'Menghubungkan...' : 'Masuk dengan Google'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <footer className="h-[44px] border-t border-outline-nav">
        <div className="w-full max-w-[1440px] 2xl:max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between text-11 text-on-surface-muted tabular-nums">
          <span>{deviceId}</span>
          <span>v0.1.0</span>
        </div>
      </footer>
    </main>
  );
}
