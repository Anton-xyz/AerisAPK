import { useState, type FormEvent } from 'react';
import { FlaskConical, Lock, TriangleAlert } from 'lucide-react';
import { useAuthStore } from '@/data/authStore';
import { useLiveStore } from '@/data/liveStore';
import { Button, ErrorState, Panel, StatusPill } from '@/design';

export function LoginScreen() {
  const configured = useAuthStore((s) => s.configured);
  const submitting = useAuthStore((s) => s.submitting);
  const error = useAuthStore((s) => s.error);
  const signIn = useAuthStore((s) => s.signIn);
  const clearError = useAuthStore((s) => s.clearError);
  const setDemoMode = useLiveStore((s) => s.setDemoMode);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    void signIn(email, password);
  };

  return (
    <main className="min-h-screen w-full bg-ink-950 text-text-hi flex items-center justify-center p-4">
      <div className="w-full max-w-sm flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <span className="font-mono text-11 uppercase tracking-[0.08em] text-violet-300">
            AERIS T2 MONITOR
          </span>
          <h1 className="text-20 font-medium text-text-hi">Akses Telemetri</h1>
          <p className="text-13 text-text-mid">Pemantauan direct air capture CO₂ (hanya baca).</p>
        </div>

        {!configured ? (
          <Panel
            title="Konfigurasi Firebase"
            rightSlot={<StatusPill status="warn" label="Belum siap" />}
          >
            <div className="flex flex-col gap-4">
              <div className="flex items-start gap-2.5 text-13 text-text-mid">
                <TriangleAlert
                  className="mt-0.5 h-4 w-4 shrink-0 text-warn"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-1">
                  <span className="font-medium text-text-hi">Firebase belum dikonfigurasi</span>
                  <span>
                    Variabel lingkungan <code className="font-mono text-11">VITE_FIREBASE_*</code>{' '}
                    kosong atau belum lengkap. Anda tetap dapat menguji antarmuka lewat Mode Demo.
                  </span>
                </div>
              </div>
              <Button
                variant="primary"
                onClick={() => {
                  setDemoMode(true);
                }}
              >
                <FlaskConical className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Masuk Mode Demo</span>
              </Button>
            </div>
          </Panel>
        ) : (
          <Panel title="Masuk Akun" rightSlot={<StatusPill status="ok" label="Firebase siap" />}>
            <form onSubmit={handleSubmit} className="flex flex-col gap-3">
              {error ? <ErrorState title="Gagal masuk" message={error} /> : null}

              <label className="flex flex-col gap-1">
                <span className="text-11 uppercase tracking-[0.08em] text-text-mid">Email</span>
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => {
                    if (error) clearError();
                    setEmail(e.target.value);
                  }}
                  placeholder="operator@aeris.id"
                  className="rounded-sm border border-line bg-ink-950 px-3 py-2 text-13 text-text-hi placeholder:text-text-lo focus:border-violet-500 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-11 uppercase tracking-[0.08em] text-text-mid">
                  Kata Sandi
                </span>
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => {
                    if (error) clearError();
                    setPassword(e.target.value);
                  }}
                  placeholder="••••••••"
                  className="rounded-sm border border-line bg-ink-950 px-3 py-2 text-13 text-text-hi placeholder:text-text-lo focus:border-violet-500 focus:outline-none"
                />
              </label>

              <div className="pt-1 flex flex-col gap-2">
                <Button type="submit" variant="primary" disabled={submitting}>
                  <Lock className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  <span>{submitting ? 'Memverifikasi...' : 'Masuk'}</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setDemoMode(true);
                  }}
                >
                  <FlaskConical className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  <span>Masuk Mode Demo</span>
                </Button>
              </div>
            </form>
          </Panel>
        )}
      </div>
    </main>
  );
}
