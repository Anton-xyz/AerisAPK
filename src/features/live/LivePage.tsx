import { useMemo, useState } from 'react';
import { evaluateDeviceStatus, evaluateFreshness, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import type { CellData, Phase, PtcMode } from '@/data/schema';
import { publishMqttCommand, type MqttCommand } from '@/data/sources/mqtt';
import { useThrottledValue } from '@/data/useThrottledValue';
import {
  Button,
  CrownTempChart,
  ErrorState,
  OverlappingAreaChart,
  Panel,
  Skeleton,
  StatusPill,
  TrendArea,
  WidgetCard,
} from '@/design';
import { COLORS } from '@/design/tokens';
import { BackfillBanner } from '@/features/backfill/BackfillStatus';
import { AddDevicePrompt } from '@/features/devices/AddDevicePrompt';

function formatCellSubtitle(cell: CellData | null): string | undefined {
  if (!cell) return undefined;
  const parts: string[] = [cell.phase];
  if (cell.heater_on !== undefined) parts.push(`Heater: ${cell.heater_on ? 'ON' : 'OFF'}`);
  if (cell.servo_open !== undefined) parts.push(`Servo: ${cell.servo_open ? 'Buka' : 'Tutup'}`);
  if (cell.remaining_sec !== undefined) parts.push(`${String(cell.remaining_sec)}s`);
  return parts.join(' · ');
}

const CYCLE_COOLDOWN_MS: number = 0; // No cooldown untuk debugging (normal: 100_000)
const COOLDOWN_STORAGE_KEY = 'aeris_cycle_cmd_cooldown_until';
let memoryCooldownUntilMs = 0;

function readCooldownUntilMs(): number {
  if (CYCLE_COOLDOWN_MS <= 0) {
    return 0;
  }
  try {
    const raw = window.localStorage.getItem(COOLDOWN_STORAGE_KEY);
    const parsed = raw ? Number(raw) : 0;
    if (Number.isFinite(parsed) && parsed > memoryCooldownUntilMs) {
      memoryCooldownUntilMs = parsed;
    }
  } catch {
    // ignore storage errors
  }
  return memoryCooldownUntilMs;
}

function writeCooldownUntilMs(untilMs: number): void {
  memoryCooldownUntilMs = untilMs;
  try {
    window.localStorage.setItem(COOLDOWN_STORAGE_KEY, String(untilMs));
  } catch {
    // ignore storage errors
  }
}

const COMMAND_BUTTONS: ReadonlyArray<{ cmd: MqttCommand; label: string }> = [
  { cmd: 'start', label: 'Start' },
  { cmd: 'next', label: 'Next' },
  { cmd: 'stop', label: 'Stop' },
  { cmd: 'reset', label: 'Reset' },
];

type PtcCommand = Extract<MqttCommand, 'ptc_on' | 'ptc_off' | 'ptc_auto'>;

const PTC_BUTTONS: ReadonlyArray<{
  cmd: PtcCommand;
  label: string;
  feedback: string;
}> = [
  {
    cmd: 'ptc_on',
    label: 'PTC ON',
    feedback: 'Perintah "ptc_on" terkirim. PTC Heater diaktifkan (proteksi cut-off ≥ 90 °C).',
  },
  {
    cmd: 'ptc_off',
    label: 'PTC OFF',
    feedback: 'Perintah "ptc_off" terkirim. PTC Heater dimatikan.',
  },
  {
    cmd: 'ptc_auto',
    label: 'Mode Auto',
    feedback: 'Perintah "ptc_auto" terkirim. PTC Heater kembali ke mode otomatis.',
  },
];

function formatPtcModeBadge(mode: PtcMode | undefined): {
  label: string;
  classes: string;
} {
  switch (mode) {
    case 'manual_on':
      return { label: 'MANUAL ON', classes: 'bg-warning/10 text-warning' };
    case 'manual_off':
      return { label: 'MANUAL OFF', classes: 'bg-white/[0.06] text-on-surface-muted' };
    case 'auto':
      return { label: 'AUTO', classes: 'bg-info/10 text-info' };
    default:
      return { label: '—', classes: 'bg-white/[0.04] text-on-surface-muted' };
  }
}

type RangeMinutes = 1 | 5 | 15;

function sliceByWindow(
  timestamps: number[],
  values: Array<number | null>,
  windowSec: number,
): { timestamps: number[]; values: Array<number | null> } {
  const last = timestamps[timestamps.length - 1];
  if (last === undefined) return { timestamps: [], values: [] };
  const cutoff = last - windowSec;
  let startIdx = 0;
  while (startIdx < timestamps.length && (timestamps[startIdx] ?? 0) < cutoff) {
    startIdx += 1;
  }
  return {
    timestamps: timestamps.slice(startIdx),
    values: values.slice(startIdx),
  };
}

const CYCLE_ORDER: ReadonlyArray<Phase> = [
  'idle',
  'capture',
  'isolation',
  'regeneration',
  'harvest',
];

function formatPhaseName(phase: Phase | undefined): string {
  if (!phase || phase === 'unknown') return '—';
  if (phase === 'regeneration') return 'Regen';
  if (phase === 'fault') return 'Fault';
  return phase.charAt(0).toUpperCase() + phase.slice(1);
}

function getCycleQueue(
  current: Phase | undefined,
  history: ReadonlyArray<{ phase: Phase; ts: string }>,
  offline: boolean,
): { prev: string; current: string; next: string } {
  if (offline || !current || current === 'unknown') {
    return { prev: '—', current: '—', next: '—' };
  }
  const idx = CYCLE_ORDER.indexOf(current);
  const prevFromHistory = history[1]?.phase;
  const prevPhase =
    prevFromHistory ?? (idx > 0 ? CYCLE_ORDER[idx - 1] : undefined);
  const nextPhase =
    idx >= 0
      ? current === 'harvest'
        ? 'capture'
        : CYCLE_ORDER[(idx + 1) % CYCLE_ORDER.length]
      : undefined;

  return {
    prev: formatPhaseName(prevPhase),
    current: formatPhaseName(current),
    next: formatPhaseName(nextPhase),
  };
}

export function LivePage() {
  const [rangeMin, setRangeMin] = useState<RangeMinutes>(5);
  const [sendingCmd, setSendingCmd] = useState<MqttCommand | null>(null);
  const [cooldownUntilMs, setCooldownUntilMs] = useState<number>(() => readCooldownUntilMs());
  const [cmdFeedback, setCmdFeedback] = useState<string | null>(null);
  const [cmdError, setCmdError] = useState<string | null>(null);
  const [sendingPtcCmd, setSendingPtcCmd] = useState<PtcCommand | null>(null);
  const [ptcFeedback, setPtcFeedback] = useState<string | null>(null);
  const [ptcError, setPtcError] = useState<string | null>(null);

  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const dataSource = useLiveStore((s) => s.dataSource);
  const mqttClientConnected = useLiveStore((s) => s.mqttClientConnected);
  const rawSeries = useLiveStore((s) => s.series);
  const series = useThrottledValue(rawSeries, 250); // ~4 Hz throttle
  const envSlot = useLiveStore((s) => s.environment);
  const c1Slot = useLiveStore((s) => s.cell_01);
  const c2Slot = useLiveStore((s) => s.cell_02);
  const systemSlot = useLiveStore((s) => s.system);
  const c1PhaseHistory = useLiveStore((s) => s.phaseHistory.cell_01);
  const pSlot = useLiveStore((s) => s.pressure);
  const pressureStatus = pSlot.data?.sensor_status;
  const listenerError = useLiveStore((s) => s.listenerError);
  const retryConnection = useLiveStore((s) => s.retryConnection);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const envTs = envSlot.data?.ts ?? null;
  const nowMs = useNowMs();

  const devStatus = evaluateDeviceStatus({
    connectionOnline: deviceOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: envTs,
    nowMs,
  });

  const co2Freshness = evaluateFreshness({
    tsIso: envSlot.data?.ts ?? null,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: envSlot.data ? (envSlot.data.co2_valid ? 'valid' : 'invalid') : undefined,
    invalidPayload: envSlot.invalid,
  });
  const dhtFreshness = evaluateFreshness({
    tsIso: envSlot.data?.ts ?? null,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: envSlot.data ? (envSlot.data.dht_valid ? 'valid' : 'invalid') : undefined,
    invalidPayload: envSlot.invalid,
  });
  const c1Freshness = evaluateFreshness({
    tsIso: c1Slot.data?.ts ?? null,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: c1Slot.data?.sensor_status,
    invalidPayload: c1Slot.invalid,
  });
  const c2Freshness = evaluateFreshness({
    tsIso: c2Slot.data?.ts ?? null,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: c2Slot.data?.sensor_status,
    invalidPayload: c2Slot.invalid,
  });
  const pFreshness = evaluateFreshness({
    tsIso: pSlot.data?.ts ?? null,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: pSlot.data?.sensor_status,
    invalidPayload: pSlot.invalid,
  });

  const windowSec = rangeMin * 60;

  const envTempSlice = useMemo(() => {
    const sliced = sliceByWindow(series.envTemp.timestamps, series.envTemp.values, windowSec);
    if (envSlot.data?.dht_valid && envSlot.data.temperature_c !== null) {
      const liveTemp = envSlot.data.temperature_c;
      const tsMs = Date.parse(envSlot.data.ts);
      const liveTsSec = Number.isNaN(tsMs)
        ? Math.floor(Date.now() / 1000)
        : Math.floor(tsMs / 1000);

      const validLen = sliced.values.filter(
        (v): v is number => typeof v === 'number' && Number.isFinite(v),
      ).length;

      if (validLen === 0) {
        return { timestamps: [liveTsSec], values: [liveTemp] };
      }

      const lastVal = sliced.values[sliced.values.length - 1];
      if (lastVal !== liveTemp) {
        return {
          timestamps: [...sliced.timestamps, liveTsSec],
          values: [...sliced.values, liveTemp],
        };
      }
    }
    return sliced;
  }, [series.envTemp, windowSec, envSlot.data]);
  const co2Slice = useMemo(
    () => sliceByWindow(series.co2.timestamps, series.co2.values, windowSec),
    [series.co2, windowSec],
  );
  const rhSlice = useMemo(
    () => sliceByWindow(series.humidity.timestamps, series.humidity.values, windowSec),
    [series.humidity, windowSec],
  );
  const c1Slice = useMemo(
    () => sliceByWindow(series.cell01Temp.timestamps, series.cell01Temp.values, windowSec),
    [series.cell01Temp, windowSec],
  );
  const c2Slice = useMemo(
    () => sliceByWindow(series.cell02Temp.timestamps, series.cell02Temp.values, windowSec),
    [series.cell02Temp, windowSec],
  );
  const pSlice = useMemo(
    () => sliceByWindow(series.pressure.timestamps, series.pressure.values, windowSec),
    [series.pressure, windowSec],
  );

  const isLoading = !lastUpdate && series.co2.timestamps.length === 0 && !listenerError;

  if (!deviceIdConfirmed) {
    return <AddDevicePrompt pageTitle="Grafik Live" />;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-20 font-semibold text-on-surface">Grafik Live</h1>
          <StatusPill
            status={
              devStatus.freshness === 'fresh'
                ? 'ok'
                : devStatus.freshness === 'stale'
                  ? 'warn'
                  : 'offline'
            }
            label={
              devStatus.freshness === 'fresh'
                ? 'Online'
                : devStatus.freshness === 'stale'
                  ? 'Stale'
                  : 'Offline'
            }
          />
        </div>

        <div className="flex items-center gap-2" role="group" aria-label="Rentang waktu grafik">
          {([1, 5, 15] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setRangeMin(m);
              }}
              className={`min-h-[48px] rounded-full px-4 text-12 tabular-nums transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2 ${
                rangeMin === m
                  ? 'bg-nav-active-dot text-surface-nav font-semibold'
                  : 'bg-surface text-on-surface-muted font-medium hover:text-on-surface hover:bg-white/[0.08]'
              }`}
            >
              {String(m)} mnt
            </button>
          ))}
        </div>
      </div>

      {listenerError ? (
        <ErrorState
          message={listenerError}
          onRetry={() => {
            retryConnection();
          }}
        />
      ) : null}

      <BackfillBanner />

      {isLoading ? (
        <div className="flex flex-col gap-4">
          <Skeleton height={220} />
          <Skeleton height={220} />
        </div>
      ) : (
        <>
          {/* Hero: Grafik suhu DHT22 di crown */}
          <Panel
            title="Suhu Udara Crown (DHT22)"
            rightSlot={
              <span className="text-11 text-on-surface-muted">Geser untuk detail</span>
            }
          >
            <CrownTempChart
              timestamps={envTempSlice.timestamps}
              values={envTempSlice.values}
              height={220}
            />
          </Panel>

          {/* Kartu per metrik */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <WidgetCard
              label="CO₂ Udara"
              value={envSlot.data?.co2_valid ? envSlot.data.co2_ppm : null}
              unit="ppm"
              decimals={0}
              size="default"
              status={envSlot.invalid ? 'invalid' : co2Freshness.state}
              ageLabel={co2Freshness.ageLabel}
              subtitle={
                envSlot.data?.cycle_count !== undefined
                  ? `Siklus #${String(envSlot.data.cycle_count)}`
                  : undefined
              }
            >
              <TrendArea
                timestamps={co2Slice.timestamps}
                values={co2Slice.values}
                label="CO₂"
                unit="ppm"
                height={125}
                compact
              />
            </WidgetCard>

            <WidgetCard
              label="Kelembaban Udara"
              value={envSlot.data?.dht_valid ? envSlot.data.humidity_rh : null}
              unit="%RH"
              decimals={1}
              size="default"
              status={envSlot.invalid ? 'invalid' : dhtFreshness.state}
              ageLabel={dhtFreshness.ageLabel}
            >
              <TrendArea
                timestamps={rhSlice.timestamps}
                values={rhSlice.values}
                label="RH"
                unit="%RH"
                strokeColor={COLORS.ok}
                height={125}
                compact
              />
            </WidgetCard>

            {/* Diagram gabungan Suhu Cell_01 & Cell_02 dalam 1 kesatuan */}
            <Panel
              title="Suhu Cell_01 & Cell_02"
              className="md:col-span-2"
              rightSlot={
                <span className="text-11 text-on-surface-muted">Geser untuk detail</span>
              }
            >
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="flex items-center justify-between gap-2 rounded-card bg-bg px-3.5 py-2.5">
                    <div className="flex flex-col min-w-0">
                      <span className="text-11 text-on-surface-muted">Cell_01</span>
                      <span className="text-20 font-semibold tabular-nums text-on-surface">
                        {c1Slot.data?.sensor_status === 'valid' &&
                        c1Slot.data.temperature_c !== null
                          ? `${c1Slot.data.temperature_c.toFixed(1)} °C`
                          : '—'}
                      </span>
                      {formatCellSubtitle(c1Slot.data) ? (
                        <span className="text-11 text-on-surface-muted truncate">
                          {formatCellSubtitle(c1Slot.data)}
                        </span>
                      ) : null}
                    </div>
                    <StatusPill
                      status={
                        c1Slot.invalid
                          ? 'fault'
                          : c1Freshness.state === 'fresh'
                            ? 'ok'
                            : c1Freshness.state === 'stale'
                              ? 'warn'
                              : 'offline'
                      }
                      label={c1Freshness.ageLabel ?? (c1Slot.invalid ? 'Invalid' : undefined)}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-card bg-bg px-3.5 py-2.5">
                    <div className="flex flex-col min-w-0">
                      <span className="text-11 text-on-surface-muted">Cell_02</span>
                      <span className="text-20 font-semibold tabular-nums text-on-surface">
                        {c2Slot.data?.sensor_status === 'valid' &&
                        c2Slot.data.temperature_c !== null
                          ? `${c2Slot.data.temperature_c.toFixed(1)} °C`
                          : '—'}
                      </span>
                      {formatCellSubtitle(c2Slot.data) ? (
                        <span className="text-11 text-on-surface-muted truncate">
                          {formatCellSubtitle(c2Slot.data)}
                        </span>
                      ) : null}
                    </div>
                    <StatusPill
                      status={
                        c2Slot.invalid
                          ? 'fault'
                          : c2Freshness.state === 'fresh'
                            ? 'ok'
                            : c2Freshness.state === 'stale'
                              ? 'warn'
                              : 'offline'
                      }
                      label={c2Freshness.ageLabel ?? (c2Slot.invalid ? 'Invalid' : undefined)}
                    />
                  </div>
                </div>

                <OverlappingAreaChart
                  primary={{
                    label: 'Cell_01',
                    unit: '°C',
                    color: COLORS.info,
                    timestamps: c1Slice.timestamps,
                    values: c1Slice.values,
                    currentValue:
                      c1Slot.data?.sensor_status === 'valid' ? c1Slot.data.temperature_c : null,
                  }}
                  secondary={{
                    label: 'Cell_02',
                    unit: '°C',
                    color: COLORS.success,
                    timestamps: c2Slice.timestamps,
                    values: c2Slice.values,
                    currentValue:
                      c2Slot.data?.sensor_status === 'valid' ? c2Slot.data.temperature_c : null,
                  }}
                  height={190}
                  emptyText="Menunggu data suhu Cell_01 & Cell_02 realtime..."
                />
              </div>
            </Panel>
          </div>

          <WidgetCard
            label="Tekanan"
            value={pressureStatus === 'valid' ? pSlot.data?.pressure_kpa : null}
            unit="kPa"
            decimals={2}
            size="default"
            status={pSlot.invalid ? 'invalid' : pFreshness.state}
            ageLabel={pFreshness.ageLabel}
            subtitle={
              pressureStatus === 'not_installed'
                ? 'Sensor belum dipasang pada prototipe T2'
                : pSlot.data
                  ? [
                      pSlot.data.pressure_mbar !== undefined && pSlot.data.pressure_mbar !== null
                        ? `${String(pSlot.data.pressure_mbar)} mbar`
                        : null,
                      pSlot.data.pump_on !== undefined
                        ? `Pompa: ${pSlot.data.pump_on ? 'ON' : 'OFF'}`
                        : null,
                      pSlot.data.valve_open !== undefined
                        ? `Katup: ${pSlot.data.valve_open ? 'Buka' : 'Tutup'}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || undefined
                  : undefined
            }
          >
            {pressureStatus === 'not_installed' ? null : (
              <TrendArea
                timestamps={pSlice.timestamps}
                values={pSlice.values}
                label="Tekanan"
                unit="kPa"
                height={125}
                compact
              />
            )}
          </WidgetCard>

          {/* Kontrol Siklus */}
          {(() => {
            const cooldownSec =
              cooldownUntilMs > nowMs ? Math.ceil((cooldownUntilMs - nowMs) / 1000) : 0;
            const activePhase = systemSlot.data?.phase_summary ?? c1Slot.data?.phase;
            const queue = getCycleQueue(
              activePhase,
              c1PhaseHistory,
              devStatus.freshness === 'offline',
            );
            const cycleNum = envSlot.data?.cycle_count;

            return (
              <Panel
                title="Kontrol Siklus"
                rightSlot={
                  <StatusPill
                    status={
                      cooldownSec > 0
                        ? 'warn'
                        : dataSource === 'mqtt' && mqttClientConnected
                          ? 'ok'
                          : 'offline'
                    }
                    label={
                      cooldownSec > 0
                        ? `Cooldown ${String(cooldownSec)} dtk`
                        : dataSource === 'mqtt'
                          ? mqttClientConnected
                            ? 'Siap'
                            : 'Terputus'
                          : 'Mode pasif'
                    }
                  />
                }
              >
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-card bg-bg p-3 flex flex-col items-center gap-1 min-w-0">
                      <span className="text-11 text-on-surface-muted">Sebelumnya</span>
                      <span className="text-15 font-medium text-on-surface-muted truncate">
                        {queue.prev}
                      </span>
                    </div>

                    <div className="rounded-card bg-bg p-3 flex flex-col items-center gap-1 min-w-0">
                      <div className="flex items-center gap-1">
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-nav-active-dot shrink-0"
                          aria-hidden="true"
                        />
                        <span className="text-11 text-nav-active-dot font-medium">
                          {cycleNum !== undefined ? `Terkini · #${String(cycleNum)}` : 'Terkini'}
                        </span>
                      </div>
                      <span className="text-15 font-semibold text-on-surface truncate">
                        {queue.current}
                      </span>
                    </div>

                    <div className="rounded-card bg-bg p-3 flex flex-col items-center gap-1 min-w-0">
                      <span className="text-11 text-on-surface-muted">Selanjutnya</span>
                      <span className="text-15 font-medium text-on-surface truncate">
                        {queue.next}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {COMMAND_BUTTONS.map(({ cmd, label }) => (
                      <Button
                        key={cmd}
                        variant={cmd === 'start' ? 'primary' : 'secondary'}
                        className="min-h-[48px]"
                        disabled={
                          dataSource !== 'mqtt' ||
                          !mqttClientConnected ||
                          sendingCmd !== null ||
                          cooldownSec > 0
                        }
                        onClick={() => {
                          if (sendingCmd !== null || Date.now() < readCooldownUntilMs()) {
                            return;
                          }
                          setSendingCmd(cmd);
                          setCmdFeedback(null);
                          setCmdError(null);
                          void publishMqttCommand(cmd)
                            .then(() => {
                              if (CYCLE_COOLDOWN_MS > 0) {
                                const nextUntil = Date.now() + CYCLE_COOLDOWN_MS;
                                writeCooldownUntilMs(nextUntil);
                                setCooldownUntilMs(nextUntil);
                                setCmdFeedback(
                                  `Perintah "${cmd}" terkirim. Cooldown ${String(Math.ceil(CYCLE_COOLDOWN_MS / 1000))} detik aktif.`,
                                );
                              } else {
                                setCmdFeedback(`Perintah "${cmd}" terkirim.`);
                              }
                            })
                            .catch((err: unknown) => {
                              setCmdError(
                                err instanceof Error ? err.message : 'Gagal mengirim perintah.',
                              );
                            })
                            .finally(() => {
                              setSendingCmd(null);
                            });
                        }}
                      >
                        {sendingCmd === cmd
                          ? 'Mengirim...'
                          : cooldownSec > 0
                            ? `${label} (${String(cooldownSec)}s)`
                            : label}
                      </Button>
                    ))}
                  </div>
                  {cmdFeedback ? (
                    <p className="text-11 text-success tabular-nums" role="status">
                      {cmdFeedback}
                    </p>
                  ) : null}
                  {cmdError ? (
                    <p className="text-11 text-error" role="alert">
                      {cmdError}
                    </p>
                  ) : null}
                </div>
              </Panel>
            );
          })()}

          {/* Kontrol Manual PTC Heater */}
          {(() => {
            const ptcOn = systemSlot.data?.ptc_on ?? c1Slot.data?.heater_on;
            const ptcMode = systemSlot.data?.ptc_mode;
            const ptcPin = systemSlot.data?.ptc_pin ?? 7;
            const modeBadge = formatPtcModeBadge(ptcMode);

            return (
              <Panel
                title={`PTC Heater (Relay Ch 1 · GPIO ${String(ptcPin)})`}
                rightSlot={
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded-sm px-2 py-0.5 text-11 font-medium whitespace-nowrap ${modeBadge.classes}`}
                    >
                      {modeBadge.label}
                    </span>
                    <StatusPill
                      status={ptcOn === true ? 'ok' : 'offline'}
                      label={ptcOn === true ? 'ON' : ptcOn === false ? 'OFF' : '—'}
                    />
                  </div>
                }
              >
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {PTC_BUTTONS.map(({ cmd, label, feedback }) => (
                      <Button
                        key={cmd}
                        variant={cmd === 'ptc_on' ? 'primary' : 'secondary'}
                        className="min-h-[48px]"
                        disabled={
                          dataSource !== 'mqtt' ||
                          !mqttClientConnected ||
                          sendingPtcCmd !== null
                        }
                        onClick={() => {
                          if (sendingPtcCmd !== null) return;
                          setSendingPtcCmd(cmd);
                          setPtcFeedback(null);
                          setPtcError(null);
                          void publishMqttCommand(cmd)
                            .then(() => {
                              setPtcFeedback(feedback);
                            })
                            .catch((err: unknown) => {
                              setPtcError(
                                err instanceof Error
                                  ? err.message
                                  : 'Gagal mengirim perintah PTC.',
                              );
                            })
                            .finally(() => {
                              setSendingPtcCmd(null);
                            });
                        }}
                      >
                        {sendingPtcCmd === cmd ? 'Mengirim...' : label}
                      </Button>
                    ))}
                  </div>

                  <p className="text-11 text-on-surface-muted">
                    Proteksi suhu otomatis: PTC Heater tetap cut-off jika suhu sel ≥ 90 °C.
                  </p>

                  {ptcFeedback ? (
                    <p className="text-11 text-success" role="status">
                      {ptcFeedback}
                    </p>
                  ) : null}
                  {ptcError ? (
                    <p className="text-11 text-error" role="alert">
                      {ptcError}
                    </p>
                  ) : null}
                </div>
              </Panel>
            );
          })()}
        </>
      )}
    </div>
  );
}

export default LivePage;
