import { useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { ArrowLeft, Download, RotateCcw, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { evaluateDeviceStatus, useNowMs } from '@/data/freshness';
import { formatCo2Pp } from '@/data/co2Display';
import { useLiveStore } from '@/data/liveStore';
import { Button, EmptyState, Panel, ScrollReveal, StaggerItem, StatusPill } from '@/design';
import {
  AUTO_RECORD_INTERVAL_MS,
  estimateGramsFromPpm,
  gramsToAct,
  safeNumber,
  useCarbonBlockchainStore,
  verifyBlockchainIntegrity,
  type BlockchainIntegrityResult,
} from '@/features/blockchain/useCarbonBlockchainStore';
import { AddDevicePrompt } from '@/features/devices/AddDevicePrompt';

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('id-ID', { hour12: false });
}

export function BlockchainWalletPage() {
  const nowMs = useNowMs();
  const deviceId = useLiveStore((s) => s.deviceId);
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const mqttClientConnected = useLiveStore((s) => s.mqttClientConnected);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const env = useLiveStore((s) => s.environment);

  const blocks = useCarbonBlockchainStore((s) => s.blocks);
  const resetHistory = useCarbonBlockchainStore((s) => s.resetHistory);
  const [expandedBlock, setExpandedBlock] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  const integrity = useMemo<BlockchainIntegrityResult>(
    () => verifyBlockchainIntegrity(deviceId, blocks),
    [deviceId, blocks],
  );

  const devStatus = evaluateDeviceStatus({
    connectionOnline: deviceOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: env.data?.ts ?? null,
    nowMs,
  });

  const isSynced = mqttClientConnected && devStatus.online;
  const rawCo2 = env.data?.co2_ppm ?? null;
  const co2Ppm = rawCo2 !== null && Number.isFinite(rawCo2) && rawCo2 > 0 ? rawCo2 : null;
  const co2Valid = Boolean(env.data?.co2_valid && co2Ppm !== null && !env.invalid);
  const packetTs = env.data?.ts ?? null;

  const totals = useMemo(() => {
    const grams = blocks.reduce((acc, b) => acc + safeNumber(b.gramsCo2, 0), 0);
    const act = blocks.reduce((acc, b) => acc + safeNumber(b.actEarned, 0), 0);
    return {
      grams: Number(grams.toFixed(2)),
      act: Number(act.toFixed(4)),
    };
  }, [blocks]);

  const liveRateAct = useMemo(() => {
    if (co2Ppm === null) return 0;
    return gramsToAct(estimateGramsFromPpm(co2Ppm));
  }, [co2Ppm]);

  const cycleProgress = useMemo(() => {
    if (!isSynced || !co2Valid) return { pct: 0, remainingSec: 60 };
    const newest = blocks[0];
    if (!newest) return { pct: 100, remainingSec: 0 };
    const newestMs = Date.parse(newest.ts);
    const elapsed = Number.isNaN(newestMs) ? 0 : Math.max(0, nowMs - newestMs);
    const pct = Math.min(100, Math.max(4, Math.round((elapsed / AUTO_RECORD_INTERVAL_MS) * 100)));
    const remainingSec = Math.max(0, Math.ceil((AUTO_RECORD_INTERVAL_MS - elapsed) / 1000));
    return { pct, remainingSec };
  }, [isSynced, co2Valid, blocks, nowMs]);

  const handleResetHistory = () => {
    resetHistory(packetTs);
    setExpandedBlock(null);
  };

  const handleExportAuditJson = async () => {
    if (exporting || blocks.length === 0) return;
    setExporting(true);
    try {
      const verified = verifyBlockchainIntegrity(deviceId, blocks);
      const payload = JSON.stringify(
        {
          deviceId,
          exportedAt: new Date().toISOString(),
          chainIntegrity: {
            isValid: verified.isValid,
            verifiedCount: verified.verifiedCount,
            corruptedBlockNumber: verified.corruptedBlockNumber,
            reason: verified.reason,
          },
          totalGramsCo2: totals.grams,
          totalAct: totals.act,
          blocks,
        },
        null,
        2,
      );
      const fileName = `aeris-carbon-audit-${deviceId || 'device'}-${new Date().toISOString().slice(0, 10)}.json`;
      if (Capacitor.isNativePlatform()) {
        const written = await Filesystem.writeFile({
          path: fileName,
          data: payload,
          directory: Directory.Cache,
        });
        await Share.share({
          title: 'Ekspor Audit Carbon Blockchain AERIS',
          url: written.uri,
        });
      } else {
        const blob = new Blob([payload], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => {
          URL.revokeObjectURL(url);
        }, 1000);
      }
    } finally {
      setExporting(false);
    }
  };

  if (!deviceIdConfirmed) {
    return <AddDevicePrompt pageTitle="Carbon Blockchain" />;
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header Halaman */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-20 font-semibold text-on-surface">Carbon Blockchain</h1>
        <Link to="/health">
          <Button variant="secondary" size="sm">
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Kembali</span>
          </Button>
        </Link>
      </div>

      {/* Grid 3 Kartu Metrik Utama */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <StaggerItem index={0}>
          <Panel
            title="Total Perolehan"
            rightSlot={
              <StatusPill
                status={isSynced ? 'ok' : 'offline'}
                label={isSynced ? 'Live' : 'Standby'}
              />
            }
            className="h-full"
          >
            <div className="flex flex-col gap-1">
              <span className="text-20 font-semibold text-on-surface tabular-nums">
                {totals.act.toFixed(4)} ACT
              </span>
              <span className="text-11 text-on-surface-muted tabular-nums">
                {co2Ppm !== null
                  ? `+${liveRateAct.toFixed(4)} ACT / siklus`
                  : 'Menunggu sensor CO₂'}
              </span>
            </div>
          </Panel>
        </StaggerItem>

        <StaggerItem index={1}>
          <Panel title="Sensor CO₂ Live" className="h-full">
            <div className="flex flex-col gap-1">
              <span className="text-20 font-semibold text-on-surface tabular-nums">
                {formatCo2Pp(co2Ppm)}
              </span>
              <span className="text-11 text-info tabular-nums">
                Tercatat {totals.grams.toFixed(2)} g CO₂
              </span>
            </div>
          </Panel>
        </StaggerItem>

        <StaggerItem index={2}>
          <Panel title="Blok Tercatat" className="h-full">
            <div className="flex flex-col gap-2">
              <span className="text-20 font-semibold text-on-surface tabular-nums">
                {String(blocks.length)} Blok
              </span>
              <div className="flex flex-col gap-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg border border-outline-nav">
                  <div
                    className="h-full rounded-full bg-[#2563EB] transition-[width] duration-700 ease-out"
                    style={{ width: `${String(cycleProgress.pct)}%` }}
                  />
                </div>
                <span className="text-11 text-on-surface-muted tabular-nums">
                  {isSynced && co2Valid
                    ? `Siklus otomatis · ${String(cycleProgress.remainingSec)} dtk`
                    : 'Menunggu aliran sensor'}
                </span>
              </div>
            </div>
          </Panel>
        </StaggerItem>
      </div>

      {/* Kartu Riwayat Pencatatan Siklus */}
      <ScrollReveal>
        <Panel
          title="Riwayat Pencatatan"
          rightSlot={
            <div className="flex flex-wrap items-center gap-2">
              {blocks.length > 0 ? (
                <StatusPill
                  status={integrity.isValid ? 'ok' : 'fault'}
                  label={
                    integrity.isValid
                      ? `Hash Valid (${String(integrity.verifiedCount)})`
                      : `Anomali #${String(integrity.corruptedBlockNumber ?? '?')}`
                  }
                />
              ) : null}
              <span className="text-11 text-on-surface-muted tabular-nums">
                {String(blocks.length)} Blok
              </span>
              {blocks.length > 0 ? (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={exporting}
                    onClick={() => {
                      void handleExportAuditJson();
                    }}
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>{exporting ? 'Menyiapkan...' : 'Ekspor JSON'}</span>
                  </Button>
                  <Button variant="secondary" size="sm" onClick={handleResetHistory}>
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Reset Riwayat</span>
                  </Button>
                </>
              ) : null}
            </div>
          }
        >
          {blocks.length > 0 ? (
            <div className="mb-2.5 flex items-center gap-1.5 text-11 text-on-surface-muted">
              <ShieldCheck
                className={`h-3.5 w-3.5 shrink-0 ${integrity.isValid ? 'text-success' : 'text-error'}`}
                aria-hidden="true"
              />
              <span>
                {integrity.isValid
                  ? `Rantai hash SHA-256 terverifikasi (${String(integrity.verifiedCount)} blok · 1.000 g CO₂ = 1,0000 ACT).`
                  : `Peringatan integritas pada blok #${String(integrity.corruptedBlockNumber ?? '?')}: ${integrity.reason ?? 'Hash tidak cocok'}`}
              </span>
            </div>
          ) : null}
          {blocks.length === 0 ? (
            <EmptyState
              title="Belum ada pencatatan"
              description="Belum ada pencatatan. Nilai blockchain akan bertambah otomatis saat sensor CO₂ aktif mengirim data."
            />
          ) : (
            <div className="divide-y divide-[#1E202B]">
              {blocks.map((block) => {
                const isExpanded = expandedBlock === block.blockNumber;

                return (
                  <div key={`${String(block.blockNumber)}-${block.ts}`}>
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => {
                        setExpandedBlock((prev) =>
                          prev === block.blockNumber ? null : block.blockNumber,
                        );
                      }}
                      className="w-full flex flex-wrap items-center justify-between gap-2 py-2.5 text-left text-12 hover:bg-white/[0.02] transition-colors"
                    >
                      <div className="flex flex-wrap items-center gap-2.5 min-w-0 tabular-nums">
                        <span className="font-mono font-semibold text-on-surface">
                          #{String(block.blockNumber)}
                        </span>
                        <span className="text-nav-active-label">{formatTime(block.ts)}</span>
                        <span className="text-on-surface">{formatCo2Pp(block.co2Ppm)}</span>
                      </div>

                      <div className="flex items-center gap-3 tabular-nums shrink-0">
                        <span className="text-11 text-on-surface-muted">
                          {block.gramsCo2.toFixed(2)} g CO₂
                        </span>
                        <span className="font-medium text-success">
                          +{safeNumber(block.actEarned, 0).toFixed(4)} ACT
                        </span>
                      </div>
                    </button>

                    <div
                      className={`grid transition-[grid-template-rows,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                        }`}
                      aria-hidden={!isExpanded}
                    >
                      <div className="overflow-hidden">
                        <div className="mb-3 rounded-[8px] border border-outline-nav bg-bg p-3 divide-y divide-outline-nav text-11">
                          <div className="flex items-center justify-between gap-2 pb-2">
                            <span className="text-on-surface-muted">Perangkat</span>
                            <span className="font-mono text-on-surface">{deviceId}</span>
                          </div>
                          {block.tempC !== null ? (
                            <div className="flex items-center justify-between gap-2 py-2">
                              <span className="text-on-surface-muted">Suhu</span>
                              <span className="text-on-surface tabular-nums">
                                {block.tempC.toFixed(1)} °C
                              </span>
                            </div>
                          ) : null}
                          <div className="flex items-center justify-between gap-2 py-2">
                            <span className="text-on-surface-muted">CO₂</span>
                            <span className="text-on-surface tabular-nums">
                              {formatCo2Pp(block.co2Ppm)} ({block.gramsCo2.toFixed(2)} g)
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-2">
                            <span className="text-on-surface-muted">Perolehan</span>
                            <span className="font-medium text-success tabular-nums">
                              +{safeNumber(block.actEarned, 0).toFixed(4)} ACT
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </ScrollReveal>
    </div>
  );
}

export default BlockchainWalletPage;
