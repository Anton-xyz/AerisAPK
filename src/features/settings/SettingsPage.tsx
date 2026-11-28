import { useState, type FormEvent } from 'react';
import { Cpu, ExternalLink, FlaskConical, History, LogOut } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '@/data/authStore';
import { useLiveStore } from '@/data/liveStore';
import { usePreferencesStore } from '@/data/preferencesStore';
import { Button, Panel, StatusPill } from '@/design';
import { FRESHNESS_THRESHOLDS_MS } from '@/design/tokens';

const APP_VERSION = '0.1.0';

export function SettingsPage() {
  const deviceId = useLiveStore((s) => s.deviceId);
  const demoMode = useLiveStore((s) => s.demoMode);
  const setDeviceId = useLiveStore((s) => s.setDeviceId);
  const setDemoMode = useLiveStore((s) => s.setDemoMode);

  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);

  const lowQuality3D = usePreferencesStore((s) => s.lowQuality3D);
  const setLowQuality3D = usePreferencesStore((s) => s.setLowQuality3D);

  const [draftId, setDraftId] = useState(deviceId);

  const handleSaveDeviceId = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!draftId.trim()) return;
    setDeviceId(draftId);
  };

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-20 font-medium text-text-hi">Pengaturan</h1>

      {/* Akun & Mode Demo */}
      <Panel title="Akun & Sumber Data">
        <div className="flex flex-col gap-3 text-13">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col">
              <span className="text-text-mid">Akun aktif</span>
              <span className="font-mono text-text-hi">
                {user ? (user.email ?? user.uid) : demoMode ? 'Mode Demo Lokal' : 'Belum masuk'}
              </span>
            </div>
            {user ? (
              <Button
                variant="secondary"
                size="sm"
                className="min-h-[44px]"
                onClick={() => {
                  void signOut();
                }}
              >
                <LogOut className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Keluar</span>
              </Button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <div className="flex flex-col">
              <span className="text-text-hi">Mode Demo (Data Simulasi)</span>
              <span className="text-11 text-text-mid">
                Menghasilkan data lokal untuk presentasi tanpa koneksi alat.
              </span>
            </div>
            <Button
              variant={demoMode ? 'primary' : 'secondary'}
              size="sm"
              className="min-h-[44px]"
              onClick={() => {
                setDemoMode(!demoMode);
              }}
            >
              <FlaskConical className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>{demoMode ? 'Aktif' : 'Nonaktif'}</span>
            </Button>
          </div>
        </div>
      </Panel>

      {/* Device ID */}
      <Panel title="Perangkat Target">
        <form onSubmit={handleSaveDeviceId} className="flex flex-wrap items-end gap-2">
          <label className="flex-1 min-w-[180px] flex flex-col gap-1">
            <span className="text-11 uppercase tracking-[0.08em] text-text-mid">Device ID</span>
            <input
              type="text"
              value={draftId}
              onChange={(e) => {
                setDraftId(e.target.value);
              }}
              className="min-h-[44px] rounded-sm border border-line bg-ink-950 px-3 font-mono text-13 text-text-hi focus:border-violet-500 focus:outline-none"
            />
          </label>
          <Button type="submit" variant="secondary" className="min-h-[44px]">
            Terapkan
          </Button>
        </form>
      </Panel>

      {/* Kualitas 3D */}
      <Panel title="Tampilan 3D">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col">
            <span className="text-13 text-text-hi">Kualitas rendah (hemat GPU)</span>
            <span className="text-11 text-text-mid">
              Menonaktifkan bayangan kontak dan membatasi DPR ke 1.
            </span>
          </div>
          <Button
            variant={lowQuality3D ? 'primary' : 'secondary'}
            size="sm"
            className="min-h-[44px]"
            onClick={() => {
              void setLowQuality3D(!lowQuality3D);
            }}
          >
            {lowQuality3D ? 'Aktif' : 'Nonaktif'}
          </Button>
        </div>
      </Panel>

      {/* Ambang Kesegaran (Read-Only) */}
      <Panel title="Ambang Kesegaran Data" rightSlot={<StatusPill status="ok" label="Read-only" />}>
        <div className="grid grid-cols-3 gap-2 font-mono text-11">
          <div className="rounded-sm border border-line bg-ink-950 p-2.5">
            <div className="text-ok">Fresh</div>
            <div className="text-text-hi tabular-nums">
              &lt; {String(FRESHNESS_THRESHOLDS_MS.freshMaxMs / 1000)} dtk
            </div>
          </div>
          <div className="rounded-sm border border-line bg-ink-950 p-2.5">
            <div className="text-warn">Stale</div>
            <div className="text-text-hi tabular-nums">
              {String(FRESHNESS_THRESHOLDS_MS.freshMaxMs / 1000)}–
              {String(FRESHNESS_THRESHOLDS_MS.staleMaxMs / 1000)} dtk
            </div>
          </div>
          <div className="rounded-sm border border-line bg-ink-950 p-2.5">
            <div className="text-fault">Offline</div>
            <div className="text-text-hi tabular-nums">
              &gt; {String(FRESHNESS_THRESHOLDS_MS.staleMaxMs / 1000)} dtk
            </div>
          </div>
        </div>
      </Panel>

      {/* Riwayat & ML */}
      <Panel title="Data & Analitik">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Link to="/history" className="block">
            <Button variant="secondary" className="w-full min-h-[44px] justify-start">
              <History className="h-4 w-4 text-violet-300" strokeWidth={1.5} aria-hidden="true" />
              <span>Riwayat &amp; Ekspor CSV</span>
            </Button>
          </Link>
          <Link to="/ml" className="block">
            <Button variant="secondary" className="w-full min-h-[44px] justify-start">
              <Cpu className="h-4 w-4 text-violet-300" strokeWidth={1.5} aria-hidden="true" />
              <span>Analitik ML (Penasihat)</span>
            </Button>
          </Link>
        </div>
      </Panel>

      {/* Tentang */}
      <Panel title="Informasi Aplikasi">
        <div className="flex flex-wrap items-center justify-between gap-2 text-13">
          <span className="font-mono text-text-mid">Versi {APP_VERSION} · AERIS T2</span>
          <a
            href="https://aeris-id.web.app"
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-violet-300 hover:underline"
          >
            <span>aeris-id.web.app</span>
            <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
          </a>
        </div>
      </Panel>
    </div>
  );
}

export default SettingsPage;
