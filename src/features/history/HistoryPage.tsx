import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Download, Lock, Search, Trash2 } from 'lucide-react';
import { useBackOverlayStore } from '@/data/backOverlayStore';
import { useAuthStore } from '@/data/authStore';
import { getLazyFirestore } from '@/data/firebase';
import { useLiveStore } from '@/data/liveStore';
import type { TelemetryMinuteDoc } from '@/data/schema';
import {
  Button,
  EmptyState,
  ErrorState,
  MiniBars,
  Panel,
  Skeleton,
  TrendArea,
} from '@/design';
import { AddDevicePrompt } from '@/features/devices/AddDevicePrompt';

interface HistoryPoint {
  tsSec: number;
  co2: number | null;
}

type CleanupRange = 'last_24h' | 'last_7d' | 'last_14d' | 'last_21d' | 'last_30d';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const CLEANUP_OPTIONS: ReadonlyArray<{
  id: CleanupRange;
  label: string;
  description: string;
  durationMs: number;
}> = [
  {
    id: 'last_24h',
    label: 'Kurang dari 24 jam',
    description: 'Menghapus seluruh rekaman riwayat dari 24 jam terakhir hingga saat ini.',
    durationMs: 24 * HOUR_MS,
  },
  {
    id: 'last_7d',
    label: 'Kurang dari 7 hari',
    description: 'Menghapus seluruh rekaman riwayat dari 7 hari terakhir hingga saat ini.',
    durationMs: 7 * DAY_MS,
  },
  {
    id: 'last_14d',
    label: 'Kurang dari 14 hari',
    description: 'Menghapus seluruh rekaman riwayat dari 14 hari terakhir hingga saat ini.',
    durationMs: 14 * DAY_MS,
  },
  {
    id: 'last_21d',
    label: 'Kurang dari 21 hari',
    description: 'Menghapus seluruh rekaman riwayat dari 21 hari terakhir hingga saat ini.',
    durationMs: 21 * DAY_MS,
  },
  {
    id: 'last_30d',
    label: 'Kurang dari 30 hari',
    description: 'Menghapus seluruh rekaman riwayat dari 30 hari terakhir hingga saat ini.',
    durationMs: 30 * DAY_MS,
  },
];

function computeHourlyAverages(points: HistoryPoint[]): {
  timestamps: number[];
  values: Array<number | null>;
} {
  const buckets = new Map<number, { sum: number; count: number }>();
  for (const p of points) {
    if (p.co2 === null || !Number.isFinite(p.co2)) continue;
    const hourSec = Math.floor(p.tsSec / 3600) * 3600;
    const cur = buckets.get(hourSec) ?? { sum: 0, count: 0 };
    cur.sum += p.co2;
    cur.count += 1;
    buckets.set(hourSec, cur);
  }
  const sortedHours = Array.from(buckets.keys()).sort((a, b) => a - b);
  return {
    timestamps: sortedHours,
    values: sortedHours.map((h) => {
      const b = buckets.get(h);
      return b && b.count > 0 ? Math.round(b.sum / b.count) : null;
    }),
  };
}

function todayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function HistoryPage() {
  const deviceId = useLiveStore((s) => s.deviceId);
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const configured = useAuthStore((s) => s.configured);
  const initialized = useAuthStore((s) => s.initialized);
  const user = useAuthStore((s) => s.user);
  const authSubmitting = useAuthStore((s) => s.submitting);
  const authError = useAuthStore((s) => s.error);
  const signIn = useAuthStore((s) => s.signIn);
  const clearAuthError = useAuthStore((s) => s.clearError);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [fromDate, setFromDate] = useState(todayDateStr);
  const [toDate, setToDate] = useState(todayDateStr);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [points, setPoints] = useState<HistoryPoint[]>([]);
  const [queriedOnce, setQueriedOnce] = useState(false);

  const hourlyBars = useMemo(() => computeHourlyAverages(points), [points]);

  const [confirmCleanupOpen, setConfirmCleanupOpen] = useState(false);
  const [cleanupRange, setCleanupRange] = useState<CleanupRange>('last_24h');
  const [cleaning, setCleaning] = useState(false);
  const [cleanupMessage, setCleanupMessage] = useState<string | null>(null);
  const [cleanupError, setCleanupError] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmCleanupOpen) return;
    const unregister = useBackOverlayStore.getState().register(() => {
      if (!cleaning) {
        setConfirmCleanupOpen(false);
      }
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !cleaning) {
        setConfirmCleanupOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregister();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [cleaning, confirmCleanupOpen]);

  const handleLoginSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    void signIn(email, password);
  };

  const handleQuery = async () => {
    setLoading(true);
    setError(null);
    setQueriedOnce(true);

    try {
      const db = await getLazyFirestore();
      if (!db) {
        setPoints([]);
        setLoading(false);
        return;
      }

      const { collection, getDocs, limit, orderBy, query, where } =
        await import('firebase/firestore');
      const startIso = `${fromDate}T00:00:00.000Z`;
      const endIso = `${toDate}T23:59:59.999Z`;

      const colRef = collection(db, 'devices', deviceId, 'telemetry');
      const q = query(
        colRef,
        where('ts', '>=', startIso),
        where('ts', '<=', endIso),
        orderBy('ts', 'asc'),
        limit(240),
      );
      const snap = await getDocs(q);

      const collected: HistoryPoint[] = [];
      for (const docSnap of snap.docs) {
        const docData = docSnap.data() as Partial<TelemetryMinuteDoc>;

        if (Array.isArray(docData.samples)) {
          if (docData.stream && docData.stream !== 'environment') continue;
          for (const s of docData.samples) {
            const tsVal = typeof s['ts'] === 'string' ? Date.parse(s['ts']) : Number.NaN;
            const co2Val =
              typeof s['co2_ppm'] === 'number' && Number.isFinite(s['co2_ppm'])
                ? s['co2_ppm']
                : null;
            if (!Number.isNaN(tsVal)) {
              collected.push({ tsSec: Math.floor(tsVal / 1000), co2: co2Val });
            }
          }
          continue;
        }

        if (typeof docData.ts === 'string' && 'co2_ppm' in docData) {
          const tsVal = Date.parse(docData.ts);
          const co2Val =
            typeof docData.co2_ppm === 'number' && Number.isFinite(docData.co2_ppm)
              ? docData.co2_ppm
              : null;
          if (!Number.isNaN(tsVal)) {
            collected.push({ tsSec: Math.floor(tsVal / 1000), co2: co2Val });
          }
        }
      }
      collected.sort((a, b) => a.tsSec - b.tsSec);
      setPoints(collected);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat histori Firestore.');
    } finally {
      setLoading(false);
    }
  };

  const handleExportCsv = async () => {
    const header = 'timestamp_iso,co2_ppm\n';
    const rows = points
      .map((p) => `${new Date(p.tsSec * 1000).toISOString()},${String(p.co2 ?? '')}`)
      .join('\n');
    const csv = header + rows;
    const filename = `aeris_${deviceId}_${fromDate}_${toDate}.csv`;

    if (Capacitor.isNativePlatform()) {
      const res = await Filesystem.writeFile({
        path: filename,
        data: csv,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      await Share.share({
        title: `Ekspor CSV ${deviceId}`,
        url: res.uri,
      });
      return;
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCleanupExpired = async () => {
    if (!user) {
      setCleanupError('Perlu masuk akun Firebase terlebih dahulu.');
      setConfirmCleanupOpen(false);
      return;
    }

    setCleaning(true);
    setCleanupError(null);
    setCleanupMessage(null);

    try {
      const db = await getLazyFirestore();
      if (!db) {
        setCleanupError('Firestore belum siap.');
        return;
      }

      const { collection, getDocs, query, where, writeBatch } =
        await import('firebase/firestore');

      const selectedOpt =
        CLEANUP_OPTIONS.find((opt) => opt.id === cleanupRange) ?? CLEANUP_OPTIONS[0]!;
      const cutoffIso = new Date(Date.now() - selectedOpt.durationMs).toISOString();

      const colRef = collection(db, 'devices', deviceId, 'telemetry');
      const q = query(colRef, where('ts', '>=', cutoffIso));
      const snap = await getDocs(q);

      const BATCH_LIMIT = 500;
      let deletedCount = 0;

      for (let i = 0; i < snap.docs.length; i += BATCH_LIMIT) {
        const chunk = snap.docs.slice(i, i + BATCH_LIMIT);
        const batch = writeBatch(db);
        for (const docSnap of chunk) {
          batch.delete(docSnap.ref);
        }
        await batch.commit();
        deletedCount += chunk.length;
      }

      setCleanupMessage(
        deletedCount > 0
          ? `Berhasil menghapus ${String(deletedCount)} data riwayat.`
          : 'Tidak ada data pada rentang waktu tersebut.',
      );
      setConfirmCleanupOpen(false);
    } catch (err: unknown) {
      setCleanupError(err instanceof Error ? err.message : 'Gagal membersihkan data lama.');
      setConfirmCleanupOpen(false);
    } finally {
      setCleaning(false);
    }
  };

  if (!deviceIdConfirmed) {
    return <AddDevicePrompt pageTitle="Riwayat Telemetri" />;
  }

  if (!configured) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-20 font-medium text-text-hi">Riwayat Telemetri</h1>
        <EmptyState
          title="Firebase belum dikonfigurasi"
          description="Isi variabel VITE_FIREBASE_* di .env untuk membaca histori Firestore."
        />
      </div>
    );
  }

  if (!initialized) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-20 font-medium text-text-hi">Riwayat Telemetri</h1>
        <Skeleton height={220} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-20 font-medium text-text-hi">Riwayat Telemetri</h1>
        <Panel title="Masuk Akun Firebase">
          <form onSubmit={handleLoginSubmit} className="flex flex-col gap-3 max-w-sm">
            <p className="text-13 text-text-mid">
              Riwayat tersimpan di Cloud Firestore dan memerlukan login akun operator (hanya baca).
            </p>
            {authError ? <ErrorState title="Gagal masuk" message={authError} /> : null}
            <label className="flex flex-col gap-1">
              <span className="text-11 uppercase tracking-[0.08em] text-text-mid">Email</span>
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => {
                  if (authError) clearAuthError();
                  setEmail(e.target.value);
                }}
                placeholder="operator@aeris.id"
                className="min-h-[44px] rounded-[14px] border border-borderLo bg-ink-950 px-3.5 text-13 text-text-hi placeholder:text-text-lo focus:border-violet-500 focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-11 uppercase tracking-[0.08em] text-text-mid">Kata Sandi</span>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => {
                  if (authError) clearAuthError();
                  setPassword(e.target.value);
                }}
                placeholder="••••••••"
                className="min-h-[44px] rounded-[14px] border border-borderLo bg-ink-950 px-3.5 text-13 text-text-hi placeholder:text-text-lo focus:border-violet-500 focus:outline-none"
              />
            </label>
            <Button type="submit" variant="primary" disabled={authSubmitting} className="min-h-[44px]">
              <Lock className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>{authSubmitting ? 'Memproses...' : 'Masuk untuk Muat Riwayat'}</span>
            </Button>
          </form>
        </Panel>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-20 font-semibold text-on-surface">Riwayat Telemetri</h1>

      <Panel title="Rentang Tanggal (Firestore)">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-11 text-on-surface-muted">Dari</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
              }}
              className="min-h-[48px] rounded-card bg-bg px-3.5 text-13 text-on-surface tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-11 text-on-surface-muted">Sampai</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
              }}
              className="min-h-[48px] rounded-card bg-bg px-3.5 text-13 text-on-surface tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
            />
          </label>
          <Button
            variant="primary"
            className="min-h-[48px]"
            disabled={loading}
            onClick={() => {
              void handleQuery();
            }}
          >
            <Search className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{loading ? 'Memuat...' : 'Muat Riwayat'}</span>
          </Button>
          <Button
            variant="secondary"
            className="min-h-[48px]"
            disabled={points.length === 0}
            onClick={() => {
              void handleExportCsv();
            }}
          >
            <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Ekspor CSV</span>
          </Button>
          <Button
            variant="secondary"
            className="min-h-[48px]"
            disabled={cleaning || !user}
            onClick={() => {
              setCleanupMessage(null);
              setCleanupError(null);
              setConfirmCleanupOpen(true);
            }}
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{cleaning ? 'Menghapus...' : 'Bersihkan Riwayat'}</span>
          </Button>
        </div>

        {cleanupMessage ? (
          <p className="mt-3 text-12 text-success" role="status">
            {cleanupMessage}
          </p>
        ) : null}
        {cleanupError ? (
          <p className="mt-3 text-12 text-error" role="alert">
            {cleanupError}
          </p>
        ) : null}
      </Panel>

      {confirmCleanupOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cleanup-dialog-title"
          onClick={() => {
            if (!cleaning) setConfirmCleanupOpen(false);
          }}
        >
          <div
            className="aeris-card w-full max-w-sm p-5 flex flex-col gap-4"
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            <div className="flex flex-col gap-1">
              <h2 id="cleanup-dialog-title" className="text-15 font-medium text-text-hi">
                Bersihkan Riwayat
              </h2>
              <p className="text-13 text-text-mid">
                Pilih kurun waktu terakhir yang datanya akan dihapus dari Firestore (data yang lebih lama tetap dipertahankan):
              </p>
            </div>

            <div className="flex flex-col gap-2" role="radiogroup" aria-label="Rentang pembersihan">
              {CLEANUP_OPTIONS.map((opt) => {
                const selected = cleanupRange === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={cleaning}
                    onClick={() => {
                      setCleanupRange(opt.id);
                    }}
                    className={`flex flex-col items-start gap-0.5 rounded-[14px] border px-3.5 py-2.5 text-left transition-colors duration-200 ${
                      selected
                        ? 'border-violet-500 bg-ink-800 text-text-hi'
                        : 'border-borderLo bg-ink-950 text-text-mid hover:text-text-hi'
                    }`}
                  >
                    <span className="text-13 font-medium">{opt.label}</span>
                    <span className="text-11 text-text-lo">{opt.description}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="secondary"
                className="min-h-[44px]"
                disabled={cleaning}
                onClick={() => {
                  setConfirmCleanupOpen(false);
                }}
              >
                Batal
              </Button>
              <Button
                variant="primary"
                className="min-h-[44px]"
                disabled={cleaning}
                onClick={() => {
                  void handleCleanupExpired();
                }}
              >
                {cleaning ? 'Menghapus...' : 'Hapus'}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {error ? (
        <ErrorState
          message={error}
          onRetry={() => {
            void handleQuery();
          }}
        />
      ) : loading ? (
        <Skeleton height={220} />
      ) : points.length === 0 ? (
        <EmptyState
          title={queriedOnce ? 'Belum ada data pada rentang ini' : 'Pilih rentang tanggal'}
          description="Data agregat per menit dari Firestore akan ditampilkan sebagai grafik dan dapat diekspor ke CSV."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <Panel title={`Tren CO₂ (${String(points.length)} titik)`}>
            <TrendArea
              timestamps={points.map((p) => p.tsSec)}
              values={points.map((p) => p.co2)}
              label="CO₂"
              unit="ppm"
              height={220}
            />
          </Panel>

          <Panel title="Rata-rata CO₂ per Jam">
            <MiniBars
              timestamps={hourlyBars.timestamps}
              values={hourlyBars.values}
              label="Rata-rata CO₂"
              unit="ppm"
              height={140}
            />
          </Panel>
        </div>
      )}
    </div>
  );
}
