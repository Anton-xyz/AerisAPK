import { ArrowRight, Cpu } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button, Panel } from '@/design';

export interface AddDevicePromptProps {
  pageTitle?: string;
}

export function AddDevicePrompt({ pageTitle }: AddDevicePromptProps) {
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
                Nilai telemetri disembunyikan hingga Anda menambahkan minimal satu device di halaman Device.
              </p>
            </div>
          </div>

          <Link to="/devices" className="w-full sm:w-auto sm:self-start">
            <Button variant="primary" className="min-h-[48px] w-full sm:w-auto">
              <span>Buka Halaman Device</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </Link>
        </div>
      </Panel>
    </div>
  );
}
