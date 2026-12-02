import { useState, type FormEvent } from 'react';
import { ArrowRight, Cpu } from 'lucide-react';
import { useLiveStore } from '@/data/liveStore';
import { Button, Panel } from '@/design';

export function DeviceIdGate() {
  const confirmDeviceId = useLiveStore((s) => s.confirmDeviceId);
  const [draftId, setDraftId] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = draftId.trim();
    if (!cleaned) {
      setError('Device ID wajib diisi.');
      return;
    }
    setError(null);
    confirmDeviceId(cleaned);
  };

  return (
    <main className="min-h-screen w-full bg-bg text-on-surface flex items-center justify-center p-6">
      <div className="w-full max-w-sm flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-info shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="text-11 font-medium text-on-surface-muted">AERIS T2 MONITOR</span>
          </div>
          <h1 className="text-20 font-semibold text-on-surface">Masukkan Device ID</h1>
          <p className="text-12 text-on-surface-muted">
            Tentukan ID perangkat target sebelum memuat data telemetri realtime.
          </p>
        </div>

        <Panel title="Perangkat Target">
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-11 text-on-surface-muted">Device ID</span>
              <input
                type="text"
                autoFocus
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                value={draftId}
                onChange={(e) => {
                  if (error) setError(null);
                  setDraftId(e.target.value);
                }}
                placeholder="Contoh: B5ED20"
                className="min-h-[48px] rounded-card bg-bg px-3.5 py-2.5 text-13 text-on-surface placeholder:text-on-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
              />
            </label>

            {error ? (
              <p className="text-11 text-error" role="alert">
                {error}
              </p>
            ) : null}

            <Button type="submit" variant="primary" className="min-h-[48px] w-full">
              <span>Masuk Dashboard</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </form>
        </Panel>
      </div>
    </main>
  );
}
