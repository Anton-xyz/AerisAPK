import { useState, type FormEvent } from 'react';
import { Cpu, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useDeviceStore } from '@/data/deviceStore';
import { Button, Panel } from '@/design';

export interface AddDevicePromptProps {
  pageTitle?: string;
}

export function AddDevicePrompt({ pageTitle }: AddDevicePromptProps) {
  const addDevice = useDeviceStore((s) => s.addDevice);
  const [draftId, setDraftId] = useState('');
  const [draftLabel, setDraftLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = draftId.trim();
    if (!cleaned) {
      setError('Device ID wajib diisi.');
      return;
    }
    setError(null);
    addDevice(cleaned, draftLabel);
  };

  return (
    <div className="flex flex-col gap-4">
      {pageTitle ? (
        <h1 className="text-20 font-semibold text-on-surface">{pageTitle}</h1>
      ) : null}

      <Panel title="Belum Ada Device Terhubung">
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3 rounded-card bg-bg p-3.5">
            <Cpu className="mt-0.5 h-5 w-5 shrink-0 text-info" strokeWidth={1.75} aria-hidden="true" />
            <div className="flex flex-col gap-1">
              <p className="text-13 font-medium text-on-surface">
                Tambahkan device untuk menampilkan data
              </p>
              <p className="text-12 text-on-surface-muted">
                Nilai telemetri disembunyikan hingga Anda menambahkan minimal satu Device ID.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-11 text-on-surface-muted">Device ID</span>
                <input
                  type="text"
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

              <label className="flex flex-col gap-1">
                <span className="text-11 text-on-surface-muted">Nama / Label (opsional)</span>
                <input
                  type="text"
                  value={draftLabel}
                  onChange={(e) => {
                    setDraftLabel(e.target.value);
                  }}
                  placeholder="Contoh: Lab Utama"
                  className="min-h-[48px] rounded-card bg-bg px-3.5 py-2.5 text-13 text-on-surface placeholder:text-on-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
                />
              </label>
            </div>

            {error ? (
              <p className="text-11 text-error" role="alert">
                {error}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" variant="primary" className="min-h-[48px] w-full sm:w-auto">
                <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Tambah Device</span>
              </Button>
              <Link to="/devices" className="w-full sm:w-auto">
                <Button variant="secondary" className="min-h-[48px] w-full sm:w-auto">
                  <span>Kelola Daftar Device</span>
                </Button>
              </Link>
            </div>
          </form>
        </div>
      </Panel>
    </div>
  );
}
