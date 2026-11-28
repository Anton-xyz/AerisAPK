import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Download, Search } from 'lucide-react';
import { getLazyFirestore } from '@/data/firebase';
import { useLiveStore } from '@/data/liveStore';
import type { TelemetryMinuteDoc } from '@/data/schema';
import { Button, EmptyState, ErrorState, LiveChart, Panel, Skeleton } from '@/design';

interface HistoryPoint {
  tsSec: number;
  co2: number | null;
}

function todayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function HistoryPage() {
  const deviceId = useLiveStore((s) => s.deviceId);
  const demoMode = useLiveStore((s) => s.demoMode);

  const [fromDate, setFromDate] = useState(todayDateStr);
  const [toDate, setToDate] = useState(todayDateStr);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [points, setPoints] = useState<HistoryPoint[]>([]);
  const [queriedOnce, setQueriedOnce] = useState(false);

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
        where('stream', '==', 'environment'),
        where('ts', '>=', startIso),
        where('ts', '<=', endIso),
        orderBy('ts', 'asc'),
        limit(240),
      );
      const snap = await getDocs(q);

      const collected: HistoryPoint[] = [];
      for (const docSnap of snap.docs) {
        const docData = docSnap.data() as Partial<TelemetryMinuteDoc>;
        if (!Array.isArray(docData.samples)) continue;
        for (const s of docData.samples) {
          const tsVal = typeof s['ts'] === 'string' ? Date.parse(s['ts']) : Number.NaN;
          const co2Val =
            typeof s['co2_ppm'] === 'number' && Number.isFinite(s['co2_ppm']) ? s['co2_ppm'] : null;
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

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-20 font-medium text-text-hi">Riwayat Telemetri</h1>

      <Panel title="Rentang Tanggal (Firestore)">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-11 uppercase tracking-[0.08em] text-text-mid">Dari</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
              }}
              className="min-h-[44px] rounded-sm border border-line bg-ink-950 px-3 font-mono text-13 text-text-hi"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-11 uppercase tracking-[0.08em] text-text-mid">Sampai</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
              }}
              className="min-h-[44px] rounded-sm border border-line bg-ink-950 px-3 font-mono text-13 text-text-hi"
            />
          </label>
          <Button
            variant="primary"
            className="min-h-[44px]"
            disabled={loading || demoMode}
            onClick={() => {
              void handleQuery();
            }}
          >
            <Search className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>{loading ? 'Memuat...' : 'Muat Riwayat'}</span>
          </Button>
          <Button
            variant="secondary"
            className="min-h-[44px]"
            disabled={points.length === 0}
            onClick={() => {
              void handleExportCsv();
            }}
          >
            <Download className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Ekspor CSV</span>
          </Button>
        </div>
      </Panel>

      {demoMode ? (
        <EmptyState
          title="Riwayat Firestore tidak tersedia di Mode Demo"
          description="Nonaktifkan Mode Demo dan masuk dengan akun Firebase untuk memuat histori perangkat."
        />
      ) : error ? (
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
        <Panel title={`Agregat CO₂ (${String(points.length)} titik)`}>
          <LiveChart
            timestamps={points.map((p) => p.tsSec)}
            series={[{ label: 'CO₂', unit: 'ppm', values: points.map((p) => p.co2) }]}
            height={220}
          />
        </Panel>
      )}
    </div>
  );
}
