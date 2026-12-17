import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Cpu, Plus, Trash2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAuthStore } from '@/data/authStore';
import { formatDeviceIdValidationError, validateDeviceId } from '@/data/deviceIdValidation';
import { useDeviceStore } from '@/data/deviceStore';
import { evaluateDeviceStatus, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { Button, EmptyState, Panel, StatusPill } from '@/design';
import { GuestModeWarningModal } from '@/features/auth/GuestModeWarningModal';

export function DevicesPage() {
  const devices = useDeviceStore((s) => s.devices);
  const activeDeviceId = useDeviceStore((s) => s.activeDeviceId);
  const addDevice = useDeviceStore((s) => s.addDevice);
  const selectDevice = useDeviceStore((s) => s.selectDevice);
  const removeDevice = useDeviceStore((s) => s.removeDevice);

  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const envTs = useLiveStore((s) => s.environment.data?.ts ?? null);
  const nowMs = useNowMs();

  const activeStatus = evaluateDeviceStatus({
    connectionOnline: deviceOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: envTs,
    nowMs,
  });

  const user = useAuthStore((s) => s.user);
  const [searchParams, setSearchParams] = useSearchParams();
  const deviceIdInputRef = useRef<HTMLInputElement | null>(null);

  const [draftId, setDraftId] = useState('');
  const [draftLabel, setDraftLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pendingGuestEntry, setPendingGuestEntry] = useState<{
    id: string;
    label?: string;
  } | null>(null);

  useEffect(() => {
    if (searchParams.get('focusDeviceId') === 'true') {
      deviceIdInputRef.current?.focus();
      const next = new URLSearchParams(searchParams);
      next.delete('focusDeviceId');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleAdd = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = draftId.replace(/\s+/g, '').toUpperCase();
    if (!cleaned) {
      setError('ID perangkat wajib diisi.');
      return;
    }
    const check = validateDeviceId(cleaned);
    if (!check.valid) {
      setError(formatDeviceIdValidationError(check.reason));
      return;
    }
    setError(null);
    const cleanLabel = draftLabel.trim() || undefined;
    if (user) {
      addDevice(check.normalizedId, cleanLabel);
      setDraftId('');
      setDraftLabel('');
      return;
    }
    setPendingGuestEntry({ id: check.normalizedId, label: cleanLabel });
  };

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-20 font-semibold text-on-surface">Perangkat</h1>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-4 items-start">
        {/* Tambah Perangkat (inline) */}
        <Panel title="Tambah Perangkat" className="lg:col-span-5">
        <form onSubmit={handleAdd} className="flex flex-col gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-11 text-on-surface-muted">ID Perangkat</span>
              <input
                ref={deviceIdInputRef}
                type="text"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                value={draftId}
                onChange={(e) => {
                  if (error) setError(null);
                  setDraftId(e.target.value);
                }}
                placeholder="AERIS-XXXX-XXXX"
                className="min-h-[42px] rounded-[8px] bg-bg border border-borderHi px-3 py-2 text-12 text-on-surface placeholder:text-on-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-11 text-on-surface-muted">Label (opsional)</span>
              <input
                type="text"
                value={draftLabel}
                onChange={(e) => {
                  setDraftLabel(e.target.value);
                }}
                placeholder="Contoh: Lab Utama"
                className="min-h-[42px] rounded-[8px] bg-bg border border-borderHi px-3 py-2 text-12 text-on-surface placeholder:text-on-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
              />
            </label>
          </div>

          {error ? (
            <p className="text-11 text-error" role="alert">
              {error}
            </p>
          ) : null}

          <Button type="submit" variant="primary" className="min-h-[44px] w-full sm:w-auto sm:self-start">
            <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Tambah Perangkat</span>
          </Button>
        </form>
      </Panel>

        {/* Daftar Perangkat */}
        <Panel title={`Daftar Perangkat (${String(devices.length)})`} className="lg:col-span-7">
        {devices.length === 0 ? (
          <EmptyState
            title="Belum ada perangkat"
            description="Tambahkan ID perangkat di atas untuk mulai memantau alat AERIS T2."
          />
        ) : (
          <div className="divide-y divide-outline-nav">
            {devices.map((dev) => {
              const isActive = dev.id === activeDeviceId;
              return (
                <div
                  key={dev.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Cpu
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-[#93C5FD]' : 'text-on-surface-muted'
                      }`}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap tabular-nums">
                        <span className="text-13 font-semibold text-on-surface">{dev.id}</span>
                        {dev.label ? (
                          <span className="text-12 text-on-surface-muted truncate">· {dev.label}</span>
                        ) : null}
                      </div>
                      <span className="text-11 text-on-surface-muted">
                        {isActive
                          ? activeStatus.online
                            ? 'Dipilih · Tersambung'
                            : 'Dipilih · Offline'
                          : 'Tersimpan'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isActive ? (
                      <StatusPill
                        status={activeStatus.online ? 'ok' : 'offline'}
                        label={activeStatus.online ? 'Aktif' : 'Aktif (Offline)'}
                      />
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="min-h-[40px]"
                        onClick={() => {
                          selectDevice(dev.id);
                        }}
                      >
                        <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        <span>Pilih</span>
                      </Button>
                    )}

                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Hapus device ${dev.id}`}
                      className="min-h-[40px] text-error hover:text-error"
                      onClick={() => {
                        removeDevice(dev.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      <span>Hapus</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </Panel>
      </div>
      <GuestModeWarningModal
        open={pendingGuestEntry !== null}
        onContinueAsGuest={() => {
          if (!pendingGuestEntry) return;
          useLiveStore.getState().setGuestSession(true);
          addDevice(pendingGuestEntry.id, pendingGuestEntry.label);
          setPendingGuestEntry(null);
          setDraftId('');
          setDraftLabel('');
        }}
        onLoginNow={() => {
          if (pendingGuestEntry) {
            useLiveStore.getState().setPendingGuestDevice(pendingGuestEntry);
          }
          setPendingGuestEntry(null);
        }}
        onCancel={() => {
          setPendingGuestEntry(null);
        }}
      />
    </div>
  );
}

export default DevicesPage;
