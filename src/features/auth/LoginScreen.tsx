import { ArrowLeft, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '@/data/authStore';
import { ErrorState } from '@/design';

export interface LoginScreenProps {
  backTo?: string;
}

export function LoginScreen({ backTo = '/' }: LoginScreenProps) {
  const configured = useAuthStore((s) => s.configured);
  const submitting = useAuthStore((s) => s.submitting);
  const error = useAuthStore((s) => s.error);
  const signInWithGoogle = useAuthStore((s) => s.signInWithGoogle);
  const clearError = useAuthStore((s) => s.clearError);

  return (
    <main className="aeris-min-h-screen w-full bg-bg text-on-surface flex flex-col justify-between aeris-overflow-clip">
      <header className="fixed top-0 inset-x-0 z-30 bg-bg/85 backdrop-blur-xl border-b border-outline-nav pt-[env(safe-area-inset-top)]">
        <div className="w-full max-w-[1440px] 2xl:max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 h-[56px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/aeris-logo.png"
              alt="AERIS"
              className="h-6 sm:h-7 w-auto object-contain shrink-0 brightness-125 contrast-125"
            />
            <span className="text-14 sm:text-15 font-semibold tracking-tight text-on-surface truncate">
              AERIS Dashboard
            </span>
          </div>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center px-4 pt-[calc(76px+env(safe-area-inset-top))] pb-6">
        <div className="aeris-card w-full max-w-[380px] p-5 sm:p-6">
          <div className="flex items-center justify-center gap-2.5 sm:gap-3 mb-2">
            <img
              src="/aeris-logo.png"
              alt="AERIS"
              className="w-7 h-7 sm:w-8 sm:h-8 object-contain shrink-0 brightness-125 contrast-125"
            />
            <h1 className="text-18 font-semibold tracking-tight text-on-surface">
              AERIS Dashboard
            </h1>
          </div>
          <p className="text-12 text-center text-nav-active-label mb-5">
            Masuk untuk melihat kondisi alat.
          </p>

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
                className="btn-violet-gradient inline-flex w-full items-center justify-center gap-2.5 rounded-[8px] px-4 py-[11px] text-12 font-semibold text-[#FFFFFF] transition-[transform,filter] duration-150 ease-out hover:brightness-110 active:scale-[0.97] active:brightness-95 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
              >
                <img
                  src="/google-logo.png"
                  alt="Google"
                  className="w-5 h-5 object-contain shrink-0"
                />
                <span>{submitting ? 'Menghubungkan...' : 'Masuk dengan Google'}</span>
              </button>

              <Link
                to={backTo}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-[8px] border border-outline-nav px-4 py-2.5 text-12 font-medium text-nav-active-label hover:text-on-surface hover:border-borderHi transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Kembali ke Dashboard</span>
              </Link>
            </div>
          )}
        </div>
      </div>

      <footer className="h-[44px] border-t border-outline-nav">
        <div className="w-full max-w-[1440px] 2xl:max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between text-11 text-on-surface-muted tabular-nums">
          <span>AERIS Dashboard</span>
          <span>v0.1.0</span>
        </div>
      </footer>
    </main>
  );
}
