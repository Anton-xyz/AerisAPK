import { useState } from 'react';
import { AlertTriangle, BookOpen, ChevronDown, Cpu, History, Sliders, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { evaluateDeviceStatus, useNowMs } from '@/data/freshness';
import { formatCo2Pp } from '@/data/co2Display';
import { useLiveStore } from '@/data/liveStore';
import { formatDiagnosticError, isCellInstalled, type SensorStatus } from '@/data/schema';
import { publishMlRecipeCommand } from '@/data/sources/mqtt';
import {
  Button,
  Panel,
  ScrollReveal,
  StaggerItem,
  StatusPill,
  WidgetCard,
  type StatusKind,
} from '@/design';
import { DataModeBanner } from '@/features/live/DataModeBanner';
import { useLinUcb } from '@/features/ml/useLinUcbStore';

function sensorStatusLabel(st: SensorStatus | undefined, invalid: boolean): string {
  if (invalid) return 'Data bermasalah';
  switch (st) {
    case 'valid':
      return 'Normal';
    case 'invalid':
      return 'Bermasalah';
    case 'disconnected':
      return 'Terputus';
    case 'not_installed':
      return 'Belum dipasang';
    default:
      return 'Offline';
  }
}

function sensorStatusToKind(st: SensorStatus | undefined, invalid: boolean): StatusKind {
  if (invalid || st === 'invalid') return 'fault';
  if (st === 'valid') return 'ok';
  if (st === 'not_installed') return 'not_installed';
  return 'offline';
}

function formatTs(tsIso: string | null): string {
  if (!tsIso) return '—';
  const d = new Date(tsIso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('id-ID', { hour12: false });
}

export function HealthPage() {
  const nowMs = useNowMs();
  const deviceId = useLiveStore((s) => s.deviceId);
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const dataSource = useLiveStore((s) => s.dataSource);
  const internetOnline = useLiveStore((s) => s.internetOnline);
  const firebaseConnected = useLiveStore((s) => s.firebaseConnected);
  const mqttClientConnected = useLiveStore((s) => s.mqttClientConnected);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const demoMode = useLiveStore((s) => s.demoMode);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);

  const env = useLiveStore((s) => s.environment);
  const cell01 = useLiveStore((s) => s.cell_01);
  const cell02 = useLiveStore((s) => s.cell_02);
  const connection = useLiveStore((s) => s.connection);
  const pressure = useLiveStore((s) => s.pressure);
  const systemData = useLiveStore((s) => s.system.data);
  const diagnostics = useLiveStore((s) => s.diagnostics);

  const [applyingRecipe, setApplyingRecipe] = useState(false);
  const [confirmResetAi, setConfirmResetAi] = useState(false);
  const [mlFeedback, setMlFeedback] = useState<string | null>(null);
  const [mlError, setMlError] = useState<string | null>(null);

  const {
    recommendation,
    weather,
    totalCycles,
    lastOutcomeSummary,
    learningHistory,
    currentEnergySavingPct,
    avgEnergySavingPct,
    bestObservedRecipeName,
    anomalyAlert,
    autoPilotEnabled,
    lastAutoAppliedAt,
    co2DeltaPpmPerMin,
    tempDeltaCPerMin,
    recentAvgReward,
    rewardDeltaVsBaselinePct,
    predictiveSummary,
    setAutoPilotEnabled,
    dismissAnomalyAlert,
    recordCycleOutcome,
    resetModel,
  } = useLinUcb(deviceIdConfirmed ? deviceId : null, { enableSideEffects: false });

  const [showMlExplainer, setShowMlExplainer] = useState(false);
  const [showMlTechDetails, setShowMlTechDetails] = useState(false);

  const devStatus = evaluateDeviceStatus({
    connectionOnline: deviceOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: env.data?.ts ?? null,
    nowMs,
  });

  const cell01Installed = isCellInstalled(cell01.data);
  const cell02Installed = isCellInstalled(cell02.data);

  const unitSensors = [
    ...(cell01Installed || !cell01.data
      ? [{ index: 1, status: cell01.data?.sensor_status, invalid: cell01.invalid }]
      : []),
    ...(cell02Installed || !cell02.data
      ? [{ index: 2, status: cell02.data?.sensor_status, invalid: cell02.invalid }]
      : []),
  ];

  const sensorRows: ReadonlyArray<{
    name: string;
    status: SensorStatus | undefined;
    invalid: boolean;
  }> = [
    {
      name: 'Sensor CO₂',
      status: env.data ? (env.data.co2_valid ? 'valid' : 'invalid') : undefined,
      invalid: env.invalid,
    },
    {
      name: 'Sensor Suhu & Kelembapan',
      status: env.data ? (env.data.dht_valid ? 'valid' : 'invalid') : undefined,
      invalid: env.invalid,
    },
    ...unitSensors.map((unit) => ({
      name: `Sensor Suhu Unit ${String(unit.index)} (C${String(unit.index)})`,
      status: unit.status,
      invalid: unit.invalid,
    })),
    {
      name: 'Sensor Tekanan',
      status: pressure.data?.sensor_status,
      invalid: pressure.invalid,
    },
  ];

  const recentFive = [...learningHistory].reverse().slice(0, 5);
  const co2LiveDisplay =
    env.data?.co2_valid ? formatCo2Pp(env.data.co2_ppm) : '—';

  return (
    <div className="flex flex-col gap-4">
      <DataModeBanner />
      <h1 className="text-20 font-semibold text-on-surface">Kondisi Alat</h1>

      {/* Hero: Ringkasan kondisi alat */}
      <StaggerItem index={0}>
        <WidgetCard
          label="Kondisi Umum"
          value={
            devStatus.freshness === 'fresh'
              ? diagnostics.data && diagnostics.data.errors.length > 0
                ? `${String(diagnostics.data.errors.length)} Gangguan`
                : 'Normal'
              : devStatus.freshness === 'stale'
                ? 'Data Lama'
                : 'Offline'
          }
          size="hero"
          status={
            devStatus.freshness === 'offline'
              ? 'offline'
              : diagnostics.data && diagnostics.data.errors.length > 0
                ? 'fault'
                : devStatus.freshness
          }
          ageLabel={devStatus.ageLabel}
          subtitle={`Aplikasi: Internet ${internetOnline ? 'Terhubung' : 'Putus'} · Server ${
            dataSource === 'mqtt'
              ? mqttClientConnected
                ? 'Terhubung'
                : 'Putus'
              : dataSource === 'firebase'
                ? firebaseConnected
                  ? 'Terhubung'
                  : 'Putus'
                : demoMode
                  ? 'Demo'
                  : 'Putus'
          }`}
        />
      </StaggerItem>

      {/* Status Koneksi Dual-ESP (ESP 1 Connections & ESP 2 Hardware) */}
      {(() => {
        const connData = connection.data;
        const esp1Online =
          connData?.online === true && devStatus.online && devStatus.freshness === 'fresh';
        const wifiSsid = connData?.wifi_ssid?.trim() ? connData.wifi_ssid.trim() : '—';

        const diagErrors = diagnostics.data?.errors ?? [];
        const hasEsp2OfflineErr = diagErrors.includes('esp2_espnow_offline');
        const esp2State: 'online' | 'offline' | 'unknown' = !esp1Online
          ? 'unknown'
          : connData.esp2_online === true && !hasEsp2OfflineErr
            ? 'online'
            : 'offline';

        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <Panel
              title="ESP 1 - CONNECTIONS"
              rightSlot={
                <StatusPill
                  status={esp1Online ? 'ok' : 'offline'}
                  label={esp1Online ? 'Online' : 'Offline'}
                />
              }
            >
              <div className="text-12 text-on-surface-muted truncate">
                WIFI SSID : <strong className="font-medium text-on-surface">{wifiSsid}</strong>
              </div>
            </Panel>

            <Panel
              title="ESP 2 - HARDWARE"
              rightSlot={
                <StatusPill
                  status={esp2State === 'online' ? 'ok' : 'offline'}
                  label={
                    esp2State === 'online'
                      ? 'Online'
                      : esp2State === 'unknown'
                        ? 'Menunggu ESP 1'
                        : 'Offline'
                  }
                />
              }
            >
              <div className="text-12">
                <span
                  className={`font-medium ${
                    esp2State === 'online'
                      ? 'text-success'
                      : esp2State === 'unknown'
                        ? 'text-on-surface-muted'
                        : 'text-error'
                  }`}
                >
                  {esp2State === 'online'
                    ? 'Terhubung dengan ESP 1'
                    : esp2State === 'unknown'
                      ? 'Menunggu ESP 1'
                      : 'Tidak terhubung dengan ESP 1'}
                </span>
              </div>
            </Panel>
          </div>
        );
      })()}

      {/* Asisten Pengatur Siklus Otomatis (LinUCB) */}
      <StaggerItem index={1}>
        <Panel
          title="Asisten Pengatur Siklus Otomatis"
          rightSlot={
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusPill
                status={
                  recommendation.maturityStage === 'Optimal'
                    ? 'ok'
                    : recommendation.maturityStage === 'Kalibrasi'
                      ? 'warn'
                      : 'offline'
                }
                label={
                  recommendation.maturityStage === 'Optimal'
                    ? 'Siap Optimal'
                    : recommendation.maturityStage === 'Kalibrasi'
                      ? 'Mulai Pintar'
                      : 'Sedang Belajar'
                }
              />
              <StatusPill
                status={devStatus.online && mqttClientConnected ? 'ok' : 'offline'}
                label={devStatus.online && mqttClientConnected ? 'Aktif' : 'Standby'}
              />
            </div>
          }
        >
          <div className="flex flex-col gap-3.5">
            {/* Pengantar ramah pemula */}
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-info">LinUCB Machine Learning</span>
              <p className="text-12 text-on-surface-muted leading-relaxed">
                Sistem ini mempelajari suhu, kelembapan, dan kadar CO₂ di sekitar alat agar durasi
                &amp; pemanasan setiap siklus semakin efisien dari waktu ke waktu.
              </p>
            </div>

            {/* Rekomendasi Aktif dalam bahasa jelas */}
            <div className="rounded-xl border-0 bg-white/[0.03] p-3.5 flex flex-col gap-2.5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-13 font-semibold text-on-surface">
                  Setelan Disarankan: {recommendation.bestRecipe.name}
                </span>
                {recommendation.safetyGuardActive && recommendation.safetyGuardLabel ? (
                  <StatusPill status="warn" label={recommendation.safetyGuardLabel} />
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-12 tabular-nums">
                <div className="rounded-lg border-0 bg-black/25 px-3 py-2">
                  <span className="block text-[11px] text-on-surface-muted">Durasi Serap</span>
                  <span className="font-medium text-on-surface">
                    {String(recommendation.bestRecipe.absorbMin)} menit
                  </span>
                </div>
                <div className="rounded-lg border-0 bg-black/25 px-3 py-2">
                  <span className="block text-[11px] text-on-surface-muted">Target Pemanasan</span>
                  <span className="font-medium text-on-surface">
                    {recommendation.bestRecipe.ptcEnabled
                      ? `${String(recommendation.bestRecipe.regenTempC)} °C`
                      : 'Tidak dipanaskan'}
                  </span>
                </div>
                <div className="rounded-lg border-0 bg-black/25 px-3 py-2">
                  <span className="block text-[11px] text-on-surface-muted">
                    Status Pemanas (PTC)
                  </span>
                  <span className="font-medium text-on-surface">
                    {recommendation.bestRecipe.ptcEnabled ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>
              </div>

              <p className="text-11 text-on-surface-muted">{recommendation.reasonText}</p>
            </div>

            {/* Panel Edukasi Singkat: Bagaimana sistem ini belajar? */}
            <div className="rounded-xl border-0 bg-white/[0.02] overflow-hidden">
              <button
                type="button"
                aria-expanded={showMlExplainer}
                onClick={() => {
                  setShowMlExplainer((v) => !v);
                }}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-white/[0.03] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-emerald-400/40"
              >
                <div className="flex items-center gap-2">
                  <BookOpen className="h-3.5 w-3.5 text-info shrink-0" aria-hidden="true" />
                  <span className="text-12 font-medium text-on-surface">
                    Bagaimana sistem ini belajar?
                  </span>
                </div>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-on-surface-muted transition-transform duration-200 ${
                    showMlExplainer ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {showMlExplainer ? (
                <div className="border-t border-white/[0.06] px-3.5 py-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-11">
                  <div className="rounded-lg border-0 bg-black/25 p-2.5 flex items-start gap-2">
                    <Cpu className="h-4 w-4 text-blue-300 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <span className="block font-medium text-on-surface">1. Baca Kondisi</span>
                      <span className="text-on-surface-muted">
                        Melihat suhu, kelembapan &amp; CO₂ ruangan.
                      </span>
                    </div>
                  </div>
                  <div className="rounded-lg border-0 bg-black/25 p-2.5 flex items-start gap-2">
                    <Sliders
                      className="h-4 w-4 text-emerald-300 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <span className="block font-medium text-on-surface">
                        2. Pilih Setelan Terbaik
                      </span>
                      <span className="text-on-surface-muted">
                        Menentukan durasi serap &amp; suhu pemanas yang paling pas.
                      </span>
                    </div>
                  </div>
                  <div className="rounded-lg border-0 bg-black/25 p-2.5 flex items-start gap-2">
                    <Sparkles
                      className="h-4 w-4 text-amber-300 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <span className="block font-medium text-on-surface">
                        3. Evaluasi &amp; Semakin Pintar
                      </span>
                      <span className="text-on-surface-muted">
                        Setelah 1 siklus selesai, hasilnya dinilai agar siklus berikutnya lebih hemat
                        &amp; maksimal.
                      </span>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Detail Teknis (ML) */}
            <div>
              <button
                type="button"
                aria-expanded={showMlTechDetails}
                onClick={() => {
                  setShowMlTechDetails((v) => !v);
                }}
                className="text-11 font-medium text-info hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-emerald-400/40 rounded"
              >
                {showMlTechDetails ? 'Sembunyikan Detail Teknis (ML)' : 'Lihat Detail Teknis (ML)'}
              </button>

              {showMlTechDetails ? (
                <div className="mt-2 rounded-xl border-0 bg-black/25 p-3 flex flex-col gap-1.5 text-11 text-on-surface-muted tabular-nums">
                  {recommendation.topFactors.length > 0 ? (
                    <p className="text-info">
                      Faktor utama: {recommendation.topFactors.join(' · ')}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>
                      Tren ΔCO₂: {co2DeltaPpmPerMin > 0 ? '+' : ''}
                      {co2DeltaPpmPerMin.toFixed(1)} ppm/mnt
                    </span>
                    <span>
                      ΔT: {tempDeltaCPerMin > 0 ? '+' : ''}
                      {tempDeltaCPerMin.toFixed(2)} °C/mnt
                    </span>
                    <span>
                      Keseimbangan Efisiensi: {String(recommendation.efficiencyBalanceScore)}%
                    </span>
                    <span>
                      Hemat Energi: {currentEnergySavingPct >= 0 ? '+' : ''}
                      {currentEnergySavingPct.toFixed(1)}%
                    </span>
                    {recommendation.scores[0] ? (
                      <span>UCB Score: {recommendation.scores[0].ucbScore.toFixed(3)}</span>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>

            {/* 4 tombol kontrol kompak */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={autoPilotEnabled}
                onClick={() => {
                  setAutoPilotEnabled(!autoPilotEnabled);
                }}
                className={`inline-flex min-h-[34px] items-center gap-2 rounded-[6px] border px-3 py-1 text-12 font-medium transition-colors ${
                  autoPilotEnabled
                    ? 'border-[#2563EB] bg-[#2563EB]/15 text-on-surface'
                    : 'border-borderHi bg-surface text-nav-active-label hover:text-on-surface'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    autoPilotEnabled ? 'bg-success' : 'bg-on-surface-muted'
                  }`}
                  aria-hidden="true"
                />
                <span>Auto-Pilot</span>
              </button>

              <Button
                variant="primary"
                size="sm"
                disabled={!devStatus.online || !mqttClientConnected || applyingRecipe}
                onClick={() => {
                  setApplyingRecipe(true);
                  setMlError(null);
                  setMlFeedback(null);
                  void publishMlRecipeCommand({
                    recipeId: recommendation.bestRecipe.id,
                    absorbMin: recommendation.bestRecipe.absorbMin,
                    ptcEnabled: recommendation.bestRecipe.ptcEnabled,
                    regenTempC: recommendation.bestRecipe.regenTempC,
                  })
                    .then(() => {
                      setMlFeedback(
                        `Mode ${recommendation.bestRecipe.name} dikirim ke unit ${deviceId}.`,
                      );
                    })
                    .catch((err: unknown) => {
                      setMlError(
                        err instanceof Error ? err.message : 'Gagal mengirim mode ke unit.',
                      );
                    })
                    .finally(() => {
                      setApplyingRecipe(false);
                    });
                }}
              >
                {applyingRecipe ? 'Mengirim...' : 'Terapkan ke Unit'}
              </Button>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setConfirmResetAi(false);
                  setMlError(null);
                  const drop = recordCycleOutcome();
                  setMlFeedback(
                    `Siklus tercatat (${recommendation.bestRecipe.name}: -${formatCo2Pp(drop)} CO₂).`,
                  );
                }}
              >
                Simulasi Siklus
              </Button>

              {!confirmResetAi ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setConfirmResetAi(true);
                  }}
                >
                  Reset
                </Button>
              ) : (
                <div className="inline-flex items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="border-error/40 text-error hover:text-error"
                    onClick={() => {
                      resetModel();
                      setConfirmResetAi(false);
                      setMlError(null);
                      setMlFeedback('Memori model LinUCB direset.');
                    }}
                  >
                    Konfirmasi
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setConfirmResetAi(false);
                    }}
                  >
                    Batal
                  </Button>
                </div>
              )}
            </div>

            {autoPilotEnabled &&
            (systemData?.phase_detail
              ? systemData.phase_detail === 'idle' || systemData.phase_detail === 'standby'
              : systemData?.phase_summary === 'idle') ? (
              <p className="text-11 text-on-surface-muted">
                Auto-Pilot Standby: menunggu siklus Start (tidak mengirim perintah saat mode IDLE).
              </p>
            ) : null}

            {lastAutoAppliedAt || mlFeedback || mlError ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-11 tabular-nums">
                {lastAutoAppliedAt ? (
                  <span className="text-on-surface-muted">
                    Auto-Pilot terakhir: {formatTs(lastAutoAppliedAt)}
                  </span>
                ) : null}
                {mlFeedback ? (
                  <span className="text-info" role="status">
                    {mlFeedback}
                  </span>
                ) : null}
                {mlError ? (
                  <span className="text-error" role="alert">
                    {mlError}
                  </span>
                ) : null}
              </div>
            ) : null}

            {/* Peringatan Anomaly Guard */}
            {anomalyAlert?.detected ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 border-y border-warning/30 py-2 text-11 text-warning"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{anomalyAlert.message}</span>
                </div>
                <button
                  type="button"
                  onClick={dismissAnomalyAlert}
                  className="text-11 font-medium text-warning underline-offset-2 hover:underline shrink-0"
                >
                  Abaikan
                </button>
              </div>
            ) : null}

            {/* Ringkasan Metrik Datar */}
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-outline-nav border-y border-outline-nav py-2.5 text-11 tabular-nums">
              <div className="flex flex-col gap-0.5 pr-3 pb-2 sm:pb-0 min-w-0">
                <span className="text-10 text-on-surface-muted">Pengalaman AI &amp; Reward</span>
                <span className="text-13 font-semibold text-on-surface">
                  {String(recommendation.confidencePct)}% · {String(totalCycles)} siklus
                </span>
                {recentAvgReward !== null ? (
                  <span className="text-10 text-on-surface-muted">
                    Reward {recentAvgReward.toFixed(2)} (
                    {rewardDeltaVsBaselinePct !== null && rewardDeltaVsBaselinePct >= 0 ? '+' : ''}
                    {rewardDeltaVsBaselinePct !== null ? rewardDeltaVsBaselinePct.toFixed(1) : '0.0'}
                    % vs awal)
                  </span>
                ) : null}
              </div>
              <div className="flex flex-col gap-0.5 px-0 sm:px-3 pb-2 sm:pb-0 min-w-0">
                <span className="text-10 text-on-surface-muted">Rata-rata Hemat</span>
                <span className="text-13 font-semibold text-on-surface">
                  {avgEnergySavingPct >= 0 ? '+' : ''}
                  {avgEnergySavingPct.toFixed(1)}%
                </span>
              </div>
              <div className="flex flex-col gap-0.5 pr-3 sm:px-3 pt-2 sm:pt-0 min-w-0">
                <span className="text-10 text-on-surface-muted">Terbaik Teramati</span>
                <span className="text-13 font-semibold text-on-surface truncate">
                  {bestObservedRecipeName ?? '—'}
                </span>
              </div>
              <div className="flex flex-col gap-0.5 sm:pl-3 pt-2 sm:pt-0 min-w-0">
                <span className="text-10 text-on-surface-muted">Cuaca &amp; CO₂</span>
                <span className="text-13 font-semibold text-on-surface truncate">
                  {weather.tempC.toFixed(1)} °C · {String(Math.round(weather.rhPct))}% ·{' '}
                  {co2LiveDisplay}
                </span>
              </div>
            </div>

            {/* Proyeksi Prediktif 5-10 Menit & Indikator Kejenuhan Sorben */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 border-b border-outline-nav pb-3 text-11 tabular-nums">
              <div className="flex flex-col gap-1 min-w-0">
                <span className="text-10 font-medium text-on-surface-muted">
                  Proyeksi Suhu 5–10 Menit (Holt&apos;s Trend)
                </span>
                <div className="flex flex-col gap-0.5 text-on-surface">
                  <span>
                    Unit 1:{' '}
                    {predictiveSummary.unit1.currentC !== null
                      ? `${predictiveSummary.unit1.currentC.toFixed(1)} → ${String(predictiveSummary.unit1.projected5MinC ?? '—')} / ${String(predictiveSummary.unit1.projected10MinC ?? '—')} °C`
                      : 'Menunggu data'}{' '}
                    <span className="text-on-surface-muted">
                      ({predictiveSummary.unit1.trendLabel})
                    </span>
                  </span>
                  <span>
                    Unit 2:{' '}
                    {predictiveSummary.unit2.currentC !== null
                      ? `${predictiveSummary.unit2.currentC.toFixed(1)} → ${String(predictiveSummary.unit2.projected5MinC ?? '—')} / ${String(predictiveSummary.unit2.projected10MinC ?? '—')} °C`
                      : 'Menunggu data'}{' '}
                    <span className="text-on-surface-muted">
                      ({predictiveSummary.unit2.trendLabel})
                    </span>
                  </span>
                  {predictiveSummary.unit1.minutesToSafetyLimit !== null ||
                  predictiveSummary.unit2.minutesToSafetyLimit !== null ? (
                    <span className="text-warning">
                      Estimasi menuju batas aman 100 °C:{' '}
                      {String(
                        Math.min(
                          predictiveSummary.unit1.minutesToSafetyLimit ?? 999,
                          predictiveSummary.unit2.minutesToSafetyLimit ?? 999,
                        ),
                      )}{' '}
                      menit
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-col gap-1 min-w-0 md:border-l md:border-outline-nav md:pl-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-10 font-medium text-on-surface-muted">
                    Efisiensi Serap &amp; Kejenuhan
                  </span>
                  <StatusPill
                    status={
                      predictiveSummary.saturation.status === 'saturated'
                        ? 'warn'
                        : predictiveSummary.saturation.status === 'saturating'
                          ? 'warn'
                          : 'ok'
                    }
                    label={`${String(predictiveSummary.saturation.efficiencyPct)}%`}
                  />
                </div>
                <p className="text-11 text-on-surface-muted leading-snug">
                  {predictiveSummary.saturation.adviceText}
                </p>
              </div>
            </div>

            {/* AI Composite Health Score (0-100) & Root-Cause Ranking */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-nav pb-3 text-11 tabular-nums">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-10 font-medium text-on-surface-muted">
                  AI Health Score:
                </span>
                <span className="text-13 font-semibold text-on-surface">
                  {String(predictiveSummary.compositeHealth.score)}/100
                </span>
                <StatusPill
                  status={
                    predictiveSummary.compositeHealth.score >= 85
                      ? 'ok'
                      : predictiveSummary.compositeHealth.score >= 65
                        ? 'warn'
                        : 'fault'
                  }
                  label={predictiveSummary.compositeHealth.statusLabel}
                />
              </div>
              <span className="text-11 text-on-surface-muted truncate">
                {predictiveSummary.compositeHealth.topCauses.join(' · ')}
              </span>
            </div>

            {/* Peringkat 9 Mode & Tren Riwayat */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Kolom Kiri: Peringkat 9 Mode */}
              <div className="lg:col-span-6 flex flex-col gap-1.5 min-w-0">
                <span className="text-11 font-medium text-on-surface-muted">Peringkat 9 Mode</span>
                <div className="divide-y divide-outline-nav">
                  {(() => {
                    const ucbValues = recommendation.scores.map((s) => s.ucbScore);
                    const minScore = Math.min(...ucbValues);
                    const maxScore = Math.max(...ucbValues);
                    const span = maxScore - minScore;

                    return recommendation.scores.map((item, idx) => {
                      const isWinner =
                        !item.safetyBlocked &&
                        (idx === 0 || item.recipe.id === recommendation.bestRecipe.id);
                      const matchPct =
                        span > 0.0001
                          ? Math.round(35 + ((item.ucbScore - minScore) / span) * 63)
                          : 85;
                      const formulaTooltip = `UCB: ${item.ucbScore.toFixed(3)} | Ekspektasi: ${item.expectedReward.toFixed(2)} | Eksplorasi: ${item.explorationBonus.toFixed(2)} | Prior: ${item.warmStartBonus.toFixed(2)}${
                        item.safetyReason ? ` | ${item.safetyReason}` : ''
                      }`;

                      return (
                        <div
                          key={item.recipe.id}
                          title={formulaTooltip}
                          className={`flex flex-col gap-1 py-2 ${item.safetyBlocked ? 'opacity-55' : ''}`}
                        >
                          <div className="flex items-center justify-between gap-2 text-12 tabular-nums">
                            <div className="flex items-baseline gap-2 min-w-0">
                              <span
                                className={`truncate ${
                                  isWinner
                                    ? 'font-semibold text-on-surface'
                                    : 'text-nav-active-label'
                                }`}
                              >
                                {item.recipe.name}
                              </span>
                              {item.safetyBlocked && item.safetyReason ? (
                                <span className="text-10 text-warning shrink-0">
                                  {item.safetyReason}
                                </span>
                              ) : item.safetyPriority && item.safetyReason ? (
                                <span className="text-10 text-info shrink-0">
                                  {item.safetyReason}
                                </span>
                              ) : (
                                <span className="text-10 text-on-surface-muted truncate hidden sm:inline">
                                  {item.recipe.bestForLabel}
                                </span>
                              )}
                            </div>
                            <span className="text-11 text-on-surface-muted shrink-0">
                              {String(item.pulls)}x ·{' '}
                              <span className="font-semibold text-on-surface">
                                {String(matchPct)}%
                              </span>
                            </span>
                          </div>
                          <div className="h-[3px] w-full overflow-hidden rounded-full bg-outline-nav">
                            <div
                              className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                                isWinner ? 'bg-[#2563EB]' : 'bg-[#3B4254]'
                              }`}
                              style={{ width: `${String(matchPct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>

              {/* Kolom Kanan: Tren 20 Siklus & 5 Riwayat Terakhir */}
              <div className="lg:col-span-6 flex flex-col gap-3 min-w-0 border-t lg:border-t-0 lg:border-l border-outline-nav pt-3 lg:pt-0 lg:pl-4">
                <div className="flex items-center justify-between gap-2 text-11">
                  <span className="font-medium text-on-surface-muted">
                    Tren 20 Siklus ({String(learningHistory.length)}/20)
                  </span>
                  {lastOutcomeSummary ? (
                    <span className="text-11 text-on-surface-muted tabular-nums">
                      Terakhir: -{formatCo2Pp(lastOutcomeSummary.co2DropPpm)}
                    </span>
                  ) : null}
                </div>

                {learningHistory.length === 0 ? (
                  <p className="text-12 text-on-surface-muted">Belum ada riwayat siklus tercatat.</p>
                ) : (
                  <>
                    <svg
                      viewBox="0 0 240 40"
                      className="w-full h-10 overflow-visible"
                      role="img"
                      aria-label="Grafik tren skor 20 siklus terakhir"
                    >
                      <line
                        x1="0"
                        y1="20"
                        x2="240"
                        y2="20"
                        stroke="#1E202B"
                        strokeWidth="1"
                        strokeDasharray="3 3"
                      />
                      {(() => {
                        const rewards = learningHistory.map((e) => e.rewardScore);
                        const minR = Math.min(...rewards, -0.5);
                        const maxR = Math.max(...rewards, 0.5);
                        const spanR = maxR - minR || 1;
                        const count = rewards.length;
                        const pts = rewards.map((r, idx) => {
                          const x = count === 1 ? 120 : (idx / (count - 1)) * 232 + 4;
                          const y = 34 - ((r - minR) / spanR) * 28;
                          return { x, y };
                        });
                        const poly = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
                        return (
                          <>
                            {pts.length > 1 ? (
                              <polyline
                                fill="none"
                                stroke="#38BDF8"
                                strokeWidth="1.5"
                                strokeLinejoin="round"
                                strokeLinecap="round"
                                points={poly}
                              />
                            ) : null}
                            {pts.map((p, i) => (
                              <circle
                                key={String(i)}
                                cx={p.x}
                                cy={p.y}
                                r={i === pts.length - 1 ? 2.5 : 1.75}
                                fill={i === pts.length - 1 ? '#2563EB' : '#38BDF8'}
                              />
                            ))}
                          </>
                        );
                      })()}
                    </svg>

                    <div className="divide-y divide-outline-nav border-t border-outline-nav">
                      {recentFive.map((entry) => {
                        const efficient = entry.rewardScore >= 0;
                        return (
                          <div
                            key={`${String(entry.cycleIndex)}-${entry.timestamp}`}
                            className="flex flex-wrap items-center justify-between gap-2 py-2 text-12 tabular-nums"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-11 text-on-surface-muted">
                                #{String(entry.cycleIndex)}
                              </span>
                              <span className="text-on-surface truncate">{entry.recipeName}</span>
                              <span className="text-10 text-on-surface-muted">
                                {entry.mode === 'auto' ? 'Auto' : 'Simulasi'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0 text-11">
                              <span className="text-on-surface-muted">
                                {entry.estimatedEnergySavingPct >= 0 ? '+' : ''}
                                {entry.estimatedEnergySavingPct.toFixed(1)}%
                              </span>
                              <span className={efficient ? 'text-success' : 'text-warning'}>
                                {efficient ? 'Efisien' : 'Boros'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </Panel>
      </StaggerItem>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-4 items-start">
        <div className="lg:col-span-7 flex flex-col gap-3.5 min-w-0">
          {/* Status Tiap Sensor */}
          <Panel title="Status Tiap Sensor">
            <div className="divide-y divide-outline-nav">
              {sensorRows.map((row) => (
                <div
                  key={row.name}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-12"
                >
                  <span className="text-on-surface">{row.name}</span>
                  <StatusPill
                    status={sensorStatusToKind(row.status, row.invalid)}
                    label={sensorStatusLabel(row.status, row.invalid)}
                  />
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-3.5 min-w-0">
          <ScrollReveal>
            <div className="flex flex-col gap-3.5">
              {/* Catatan Gangguan */}
              <Panel
                title="Catatan Gangguan"
                rightSlot={
                  <span className="text-11 text-on-surface-muted tabular-nums">
                    {formatTs(diagnostics.data?.last_error_ts ?? null)}
                  </span>
                }
              >
                {!diagnostics.data || diagnostics.data.errors.length === 0 ? (
                  <p className="text-12 text-on-surface-muted">Tidak ada gangguan tercatat.</p>
                ) : (
                  <ul className="flex flex-col gap-1.5">
                    {diagnostics.data.errors.map((err, i) => (
                      <li key={`${err}-${String(i)}`} className="text-11 text-error break-all">
                        {formatDiagnosticError(err)}
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>

              {/* Quick access to History */}
              <Link to="/history" className="block">
                <Button variant="secondary" className="w-full min-h-[48px] justify-start">
                  <History className="h-4 w-4 text-info" strokeWidth={1.75} aria-hidden="true" />
                  <span>Riwayat &amp; Unduh Data</span>
                </Button>
              </Link>
            </div>
          </ScrollReveal>
        </div>
      </div>
    </div>
  );
}

export default HealthPage;
