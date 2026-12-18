import { Radio, WifiOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLiveStore } from '@/data/liveStore';

export function DataModeBanner() {
  const dataMode = useLiveStore((s) => s.dataMode);
  const deviceId = useLiveStore((s) => s.deviceId);

  if (dataMode === 'live' || dataMode === 'demo_grace') {
    return null;
  }

  if (dataMode === 'demo_no_device') {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-info/30 bg-info/10 px-3.5 py-2 text-12 text-on-surface"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Radio className="h-3.5 w-3.5 shrink-0 text-info" strokeWidth={1.75} aria-hidden="true" />
          <span className="truncate sm:whitespace-normal">
            Mode Simulasi (Demo) — menampilkan data dummy.
          </span>
        </div>
        <Link
          to="/devices"
          className="text-11 font-medium text-[#93C5FD] hover:underline shrink-0"
        >
          Hubungkan Device ID →
        </Link>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-outline-nav bg-bg px-3.5 py-2.5 text-12 text-on-surface-muted"
    >
      <div className="flex items-center gap-2 min-w-0">
        <WifiOff className="h-3.5 w-3.5 shrink-0 text-on-surface-muted" strokeWidth={1.75} aria-hidden="true" />
        <span>
          Perangkat offline. Menunggu data dari{' '}
          <strong className="font-semibold text-on-surface">{deviceId || 'perangkat'}</strong>...
        </span>
      </div>
    </div>
  );
}
