import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuthStore } from '@/data/authStore';
import { evaluateDeviceStatus, evaluateFreshness, useNowMs } from '@/data/freshness';
import { scaleCo2Series, toCo2PpValue } from '@/data/co2Display';
import { useLiveStore } from '@/data/liveStore';
import {
  isCellInstalled,
  type CellData,
  type LedAnimationMode,
  type Phase,
  type PhaseDetail,
} from '@/data/schema';
import {
  publishLedAnimationCommand,
  publishLedBrightnessCommand,
  publishMqttCommand,
  type MqttCommand,
} from '@/data/sources/mqtt';
import { useThrottledValue } from '@/data/useThrottledValue';
import {
  Button,
  CrownTempChart,
  ErrorState,
  LiveValue,
  OverlappingAreaChart,
  Panel,
  PhaseIndicator,
  ScrollReveal,
  StaggerItem,
  StatusPill,
  TrendArea,
  WidgetCard,
} from '@/design';
import { COLORS } from '@/design/tokens';
import { BackfillBanner } from '@/features/backfill/BackfillStatus';
import { DataModeBanner } from '@/features/live/DataModeBanner';
import { LiquidGlassLedSlider } from '@/features/live/LiquidGlassLedSlider';

function formatRemainingMmSs(seconds: number | undefined): string | null {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return null;
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatCellSubtitle(cell: CellData | null): string | undefined {
  if (!cell) return undefined;
  const parts: string[] = [formatPhaseName(cell.phase)];
  if (cell.heater_on !== undefined) parts.push(`Pemanas: ${cell.heater_on ? 'Aktif' : 'Mati'}`);
  if (cell.servo_open !== undefined) parts.push(`Katup: ${cell.servo_open ? 'Buka' : 'Tutup'}`);
  if (cell.remaining_sec !== undefined) parts.push(`${String(cell.remaining_sec)}s`);
  return parts.join(' · ');
}

const CYCLE_COOLDOWN_MS: number = 0;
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

type CanonicalPhaseDetail = 'absorb' | 'regen' | 'cooling' | 'harvest' | 'idle';

interface PendingPhaseLock {
  cmd: MqttCommand;
  expectedPhases: CanonicalPhaseDetail[];
}

const PENDING_LOCK_TIMEOUT_MS = 4500;

const PHASE_DETAIL_META: Record<
  CanonicalPhaseDetail,
  {
    label: string;
    stepLabel: string;
    prevLabel: string;
    nextPhase: CanonicalPhaseDetail | null;
    nextLabel: string;
    defaultSec: (absorbMin: number) => number | null;
  }
> = {
  absorb: {
    label: 'Absorb',
    stepLabel: '1/4',
    prevLabel: 'Idle',
    nextPhase: 'regen',
    nextLabel: 'Regen',
    defaultSec: (absorbMin) => absorbMin * 60,
  },
  regen: {
    label: 'Regen',
    stepLabel: '2/4',
    prevLabel: 'Absorb',
    nextPhase: 'cooling',
    nextLabel: 'Cooling',
    defaultSec: () => 600,
  },
  cooling: {
    label: 'Cooling',
    stepLabel: '3/4',
    prevLabel: 'Regen',
    nextPhase: 'harvest',
    nextLabel: 'Harvest',
    defaultSec: () => 120,
  },
  harvest: {
    label: 'Harvest',
    stepLabel: '4/4',
    prevLabel: 'Cooling',
    nextPhase: 'idle',
    nextLabel: 'Idle',
    defaultSec: () => 90,
  },
  idle: {
    label: 'Idle',
    stepLabel: 'Standby',
    prevLabel: 'Harvest',
    nextPhase: null,
    nextLabel: 'Absorb (Start)',
    defaultSec: () => null,
  },
};

function resolveCanonicalPhaseDetail(
  phaseDetail: PhaseDetail | undefined,
  phaseSummary: Phase | undefined,
): CanonicalPhaseDetail | 'fault' | undefined {
  if (phaseSummary === 'fault') return 'fault';
  if (phaseDetail !== undefined) {
    return phaseDetail === 'standby' ? 'idle' : phaseDetail;
  }
  switch (phaseSummary) {
    case 'capture':
      return 'absorb';
    case 'regeneration':
      return 'regen';
    case 'isolation':
      return 'cooling';
    case 'harvest':
      return 'harvest';
    case 'idle':
      return 'idle';
    default:
      return undefined;
  }
}

function formatPhaseName(phase: Phase | undefined): string {
  if (!phase || phase === 'unknown') return '—';
  switch (phase) {
    case 'capture':
      return 'Absorb';
    case 'regeneration':
      return 'Regen';
    case 'isolation':
      return 'Cooling';
    case 'harvest':
      return 'Harvest';
    case 'idle':
      return 'Idle';
    case 'fault':
      return 'Fault';
  }
}

function getExpectedPhasesForCommand(
  cmd: MqttCommand,
  currentDetail: CanonicalPhaseDetail | undefined,
): CanonicalPhaseDetail[] {
  switch (cmd) {
    case 'start':
      return ['absorb'];
    case 'stop':
    case 'reset':
      return ['idle'];
    case 'next':
      switch (currentDetail) {
        case 'absorb':
          return ['regen', 'cooling'];
        case 'regen':
          return ['cooling'];
        case 'cooling':
          return ['harvest'];
        case 'harvest':
          return ['idle'];
        default:
          return ['idle'];
      }
    default:
      return [];
  }
}

export function LivePage() {
  const [rangeMin, setRangeMin] = useState<RangeMinutes>(5);
  const [sendingCmd, setSendingCmd] = useState<MqttCommand | null>(null);
  const [pendingCmd, setPendingCmd] = useState<MqttCommand | null>(null);
  const [pendingPhaseLock, setPendingPhaseLock] = useState<PendingPhaseLock | null>(null);
  const [cooldownUntilMs, setCooldownUntilMs] = useState<number>(() => readCooldownUntilMs());
  const [cmdFeedback, setCmdFeedback] = useState<string | null>(null);
  const [cmdError, setCmdError] = useState<string | null>(null);

  const user = useAuthStore((s) => s.user);
  const isGuestSession = useLiveStore((s) => s.isGuestSession);
  const dataMode = useLiveStore((s) => s.dataMode);
  const dataSource = useLiveStore((s) => s.dataSource);
  const mqttClientConnected = useLiveStore((s) => s.mqttClientConnected);
  const rawSeries = useLiveStore((s) => s.series);
  const series = useThrottledValue(rawSeries, 250); // ~4 Hz throttle
  const envSlot = useLiveStore((s) => s.environment);
  const c1Slot = useLiveStore((s) => s.cell_01);
  const c2Slot = useLiveStore((s) => s.cell_02);
  const systemSlot = useLiveStore((s) => s.system);
  const diagnosticsSlot = useLiveStore((s) => s.diagnostics);
  const listenerError = useLiveStore((s) => s.listenerError);

  const [ledBrightness, setLedBrightness] = useState<number>(
    () => systemSlot.data?.led_brightness ?? 128,
  );
  const [ledAnimation, setLedAnimation] = useState<LedAnimationMode>(
    () => systemSlot.data?.led_animation ?? 'meteor',
  );
  const isDraggingLedRef = useRef(false);
  const ledDebounceTimerRef = useRef<number | null>(null);
  const ledBrightnessHoldUntilRef = useRef<number>(0);
  const ledAnimationHoldUntilRef = useRef<number>(0);

  const firmwareLedBrightness = systemSlot.data?.led_brightness;
  const firmwareLedAnimation = systemSlot.data?.led_animation;
  const systemReceivedAtMs = systemSlot.receivedAtMs;
  const liveResolvedDetail = resolveCanonicalPhaseDetail(
    systemSlot.data?.phase_detail,
    systemSlot.data?.phase_summary,
  );

  useEffect(() => {
    if (!pendingPhaseLock) return;
    if (
      liveResolvedDetail &&
      liveResolvedDetail !== 'fault' &&
      pendingPhaseLock.expectedPhases.includes(liveResolvedDetail)
    ) {
      setPendingPhaseLock(null);
      setCmdFeedback(`Siklus aktif: ${PHASE_DETAIL_META[liveResolvedDetail].label}.`);
    }
  }, [pendingPhaseLock, liveResolvedDetail, systemReceivedAtMs]);

  useEffect(() => {
    if (!pendingPhaseLock) return;
    const timer = window.setTimeout(() => {
      setPendingPhaseLock(null);
    }, PENDING_LOCK_TIMEOUT_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [pendingPhaseLock]);
  useEffect(() => {
    if (
      firmwareLedBrightness !== undefined &&
      !isDraggingLedRef.current &&
      Date.now() >= ledBrightnessHoldUntilRef.current
    ) {
      setLedBrightness(firmwareLedBrightness);
    }
  }, [firmwareLedBrightness, systemReceivedAtMs]);

  useEffect(() => {
    if (
      firmwareLedAnimation !== undefined &&
      Date.now() >= ledAnimationHoldUntilRef.current
    ) {
      setLedAnimation(firmwareLedAnimation);
    }
  }, [firmwareLedAnimation, systemReceivedAtMs]);

  useEffect(() => {
    return () => {
      if (ledDebounceTimerRef.current !== null) {
        window.clearTimeout(ledDebounceTimerRef.current);
      }
    };
  }, []);

  const scheduleLedPublish = (nextVal: number, immediate: boolean) => {
    if (ledDebounceTimerRef.current !== null) {
      window.clearTimeout(ledDebounceTimerRef.current);
      ledDebounceTimerRef.current = null;
    }
    const send = () => {
      void publishLedBrightnessCommand(nextVal).catch((err: unknown) => {
        setCmdError(err instanceof Error ? err.message : 'Gagal mengatur brightness LED.');
      });
    };
    if (immediate) {
      send();
    } else {
      ledDebounceTimerRef.current = window.setTimeout(send, 135);
    }
  };
  const retryConnection = useLiveStore((s) => s.retryConnection);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const envTs = envSlot.data?.ts ?? null;
  const nowMs = useNowMs();

  const latestReceivedAtMs = Math.max(
    envSlot.receivedAtMs ?? 0,
    c1Slot.receivedAtMs ?? 0,
    c2Slot.receivedAtMs ?? 0,
    systemSlot.receivedAtMs ?? 0,
  );

  const devStatus = evaluateDeviceStatus({
    connectionOnline: deviceOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: envTs,
    receivedAtMs: latestReceivedAtMs > 0 ? latestReceivedAtMs : null,
    nowMs,
  });

  const co2Freshness = evaluateFreshness({
    tsIso: envSlot.data?.ts ?? null,
    receivedAtMs: envSlot.receivedAtMs,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: envSlot.data ? (envSlot.data.co2_valid ? 'valid' : 'invalid') : undefined,
    invalidPayload: envSlot.invalid,
  });
  const dhtFreshness = evaluateFreshness({
    tsIso: envSlot.data?.ts ?? null,
    receivedAtMs: envSlot.receivedAtMs,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: envSlot.data ? (envSlot.data.dht_valid ? 'valid' : 'invalid') : undefined,
    invalidPayload: envSlot.invalid,
  });
  const c1Freshness = evaluateFreshness({
    tsIso: c1Slot.data?.ts ?? null,
    receivedAtMs: c1Slot.receivedAtMs,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: c1Slot.data?.sensor_status,
    invalidPayload: c1Slot.invalid,
  });
  const c2Freshness = evaluateFreshness({
    tsIso: c2Slot.data?.ts ?? null,
    receivedAtMs: c2Slot.receivedAtMs,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: c2Slot.data?.sensor_status,
    invalidPayload: c2Slot.invalid,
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

  const cell01Installed = isCellInstalled(c1Slot.data);
  const cell02Installed = isCellInstalled(c2Slot.data);
  const hasAnyCellData = Boolean(c1Slot.data || c2Slot.data);

  return (
    <div className="flex flex-col gap-4 pb-28 sm:pb-12">
      <DataModeBanner />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-20 font-semibold text-on-surface">Pantau Langsung</h1>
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
                ? 'Aktif'
                : devStatus.freshness === 'stale'
                  ? 'Data Lama'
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
              className={`min-h-[36px] rounded-[8px] px-3.5 text-12 tabular-nums transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2 ${
                rangeMin === m
                  ? 'btn-violet-gradient text-[#FFFFFF] font-semibold'
                  : 'bg-surface border border-outline-nav text-nav-active-label font-medium hover:text-on-surface hover:border-borderHi'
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

      {!user && isGuestSession ? (
        <div
          className="rounded-[8px] border border-warning/35 bg-warning/10 px-3.5 py-2 text-11 text-warning"
          role="status"
        >
          Mode Tamu aktif — data tidak tersimpan dan akan di-reset saat login.
        </div>
      ) : null}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 xl:gap-4 items-start">
            <div className="xl:col-span-8 flex flex-col gap-3.5 min-w-0">
              {/* Hero: Grafik suhu udara sekitar */}
              <StaggerItem index={0}>
                <Panel
                  title="Suhu Udara Sekitar"
                  rightSlot={
                    <LiveValue
                      valueKey={
                        envSlot.data?.dht_valid && envSlot.data.temperature_c !== null
                          ? envSlot.data.temperature_c.toFixed(1)
                          : null
                      }
                      className="text-[16px] font-bold text-on-surface"
                    >
                      {envSlot.data?.dht_valid && envSlot.data.temperature_c !== null
                        ? `${envSlot.data.temperature_c.toFixed(1)} °C`
                        : '—'}
                    </LiveValue>
                  }
                >
                  <CrownTempChart
                    timestamps={envTempSlice.timestamps}
                    values={envTempSlice.values}
                    height={200}
                  />
                </Panel>
              </StaggerItem>

              {/* Kartu per metrik */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
                <WidgetCard
                  label="Kadar CO₂ Udara"
                  value={envSlot.data?.co2_valid ? toCo2PpValue(envSlot.data.co2_ppm) : null}
                  unit="ppm"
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
                    values={scaleCo2Series(co2Slice.values)}
                    label="CO₂"
                    unit="ppm"
                    strokeColor={COLORS.brandPurple}
                    height={110}
                    compact
                  />
                </WidgetCard>

                <WidgetCard
                  label="Kelembapan Udara"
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
                    label="Kelembapan"
                    unit="%RH"
                    strokeColor={COLORS.info}
                    height={110}
                    compact
                  />
                </WidgetCard>

                {/* Suhu Unit (Dinamis sesuai jumlah unit terpasang) */}
                {cell01Installed && cell02Installed ? (
                  <Panel
                    title="Suhu Unit 1 & Unit 2"
                    className="sm:col-span-2"
                    rightSlot={
                      <div className="flex items-center gap-3 text-11 sm:text-12 tabular-nums">
                        <span className="text-nav-active-label">
                          Unit 1{' '}
                          <strong className="text-info">
                            {c1Slot.data?.sensor_status === 'valid' &&
                            c1Slot.data.temperature_c !== null
                              ? `${c1Slot.data.temperature_c.toFixed(1)} °C`
                              : '—'}
                          </strong>
                        </span>
                        <span className="text-nav-active-label">
                          Unit 2{' '}
                          <strong className="text-[#93C5FD]">
                            {c2Slot.data?.sensor_status === 'valid' &&
                            c2Slot.data.temperature_c !== null
                              ? `${c2Slot.data.temperature_c.toFixed(1)} °C`
                              : '—'}
                          </strong>
                        </span>
                      </div>
                    }
                  >
                    <div className="flex flex-col gap-3 min-w-0">
                      <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-outline-nav border-b border-outline-nav pb-2.5">
                        <div className="flex items-center justify-between gap-2 pb-2 sm:pb-0 sm:pr-3 min-w-0">
                          <div className="flex flex-col min-w-0">
                            <span className="text-11 text-on-surface-muted">Unit 1</span>
                            {formatCellSubtitle(c1Slot.data) ? (
                              <span className="text-11 text-nav-active-label truncate">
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
                            label={c1Freshness.ageLabel ?? (c1Slot.invalid ? 'Bermasalah' : undefined)}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 sm:pt-0 sm:pl-3 min-w-0">
                          <div className="flex flex-col min-w-0">
                            <span className="text-11 text-on-surface-muted">Unit 2</span>
                            {formatCellSubtitle(c2Slot.data) ? (
                              <span className="text-11 text-nav-active-label truncate">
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
                            label={c2Freshness.ageLabel ?? (c2Slot.invalid ? 'Bermasalah' : undefined)}
                          />
                        </div>
                      </div>

                      <OverlappingAreaChart
                        primary={{
                          label: 'Unit 1',
                          unit: '°C',
                          color: COLORS.info,
                          timestamps: c1Slice.timestamps,
                          values: c1Slice.values,
                          currentValue:
                            c1Slot.data?.sensor_status === 'valid' ? c1Slot.data.temperature_c : null,
                        }}
                        secondary={{
                          label: 'Unit 2',
                          unit: '°C',
                          color: COLORS.brandPurple,
                          timestamps: c2Slice.timestamps,
                          values: c2Slice.values,
                          currentValue:
                            c2Slot.data?.sensor_status === 'valid' ? c2Slot.data.temperature_c : null,
                        }}
                        height={180}
                        emptyText="Menunggu data suhu Unit 1 & Unit 2..."
                      />
                    </div>
                  </Panel>
                ) : cell01Installed || cell02Installed ? (
                  (() => {
                    const isFirst = cell01Installed;
                    const slot = isFirst ? c1Slot : c2Slot;
                    const freshness = isFirst ? c1Freshness : c2Freshness;
                    const slice = isFirst ? c1Slice : c2Slice;
                    const label = isFirst ? 'Suhu Unit 1' : 'Suhu Unit 2';
                    return (
                      <WidgetCard
                        label={label}
                        value={slot.data?.sensor_status === 'valid' ? slot.data.temperature_c : null}
                        unit="°C"
                        decimals={1}
                        size="default"
                        status={slot.invalid ? 'invalid' : freshness.state}
                        ageLabel={freshness.ageLabel}
                        subtitle={formatCellSubtitle(slot.data)}
                        className="sm:col-span-2"
                      >
                        <TrendArea
                          timestamps={slice.timestamps}
                          values={slice.values}
                          label={label}
                          unit="°C"
                          strokeColor={COLORS.brandPurple}
                          height={140}
                          compact
                        />
                      </WidgetCard>
                    );
                  })()
                ) : (
                  <section className="aeris-card sm:col-span-2 px-4 py-3.5 flex items-center justify-between gap-2">
                    <span className="text-12 font-semibold text-on-surface">Suhu Unit</span>
                    <span className="text-11 text-on-surface-muted">
                      {hasAnyCellData ? 'Belum ada unit terpasang' : 'Menunggu data unit...'}
                    </span>
                  </section>
                )}
              </div>
            </div>

            <div className="xl:col-span-4 flex flex-col gap-3.5 min-w-0">
              <ScrollReveal>
              {/* Kontrol Siklus */}
              {(() => {
                const cooldownSec =
                  cooldownUntilMs > nowMs ? Math.ceil((cooldownUntilMs - nowMs) / 1000) : 0;
                const isOffline = devStatus.freshness === 'offline';
                const rawSummary = systemSlot.data?.phase_summary ?? c1Slot.data?.phase;
                const resolvedDetail = resolveCanonicalPhaseDetail(
                  systemSlot.data?.phase_detail,
                  rawSummary,
                );
                const activeDetail: CanonicalPhaseDetail | undefined =
                  !isOffline && resolvedDetail && resolvedDetail !== 'fault'
                    ? resolvedDetail
                    : undefined;
                const detailMeta = activeDetail ? PHASE_DETAIL_META[activeDetail] : null;
                const cycleNum = envSlot.data?.cycle_count;

                const isIdleMode = devStatus.online && activeDetail === 'idle';
                const isCycleRunning =
                  devStatus.online && activeDetail !== undefined && activeDetail !== 'idle';

                const absorbMin = systemSlot.data?.absorb_min ?? 45;
                const baseRemainingS =
                  activeDetail === 'idle' || activeDetail === undefined
                    ? null
                    : (systemSlot.data?.phase_remaining_s ??
                        c1Slot.data?.remaining_sec ??
                        PHASE_DETAIL_META[activeDetail].defaultSec(absorbMin));
                const syncBaseMs =
                  systemSlot.data?.phase_remaining_s !== undefined
                    ? systemSlot.receivedAtMs
                    : c1Slot.data?.remaining_sec !== undefined
                      ? c1Slot.receivedAtMs
                      : null;
                const elapsedSinceSync =
                  syncBaseMs !== null && syncBaseMs > 0
                    ? Math.max(0, Math.floor((nowMs - syncBaseMs) / 1000))
                    : 0;
                const displayRemainingS =
                  baseRemainingS !== null ? Math.max(0, baseRemainingS - elapsedSinceSync) : null;
                const remainingLabel =
                  displayRemainingS !== null ? formatRemainingMmSs(displayRemainingS) : null;
                const completedCycles = systemSlot.data?.completed_cycles;

                const diagErrors = diagnosticsSlot.data?.errors ?? [];
                const bothDsDisconnected =
                  (diagErrors.includes('ds18b20_1_disconnected') &&
                    diagErrors.includes('ds18b20_2_disconnected')) ||
                  (c1Slot.data !== null &&
                    c1Slot.data.sensor_status !== 'valid' &&
                    c2Slot.data !== null &&
                    c2Slot.data.sensor_status !== 'valid');
                const ptcEcoDisabled = systemSlot.data?.ptc_enabled === false;
                const regenSkipNote =
                  activeDetail === 'regen' || activeDetail === 'cooling'
                    ? bothDsDisconnected
                      ? 'Sensor DS18B20 tidak terbaca — firmware otomatis melewati Regen ke Cooling.'
                      : ptcEcoDisabled
                        ? 'Mode Eco (PTC nonaktif) — Regen dilewati ke Cooling.'
                        : null
                    : null;
                const harvestPumpNote =
                  activeDetail === 'harvest'
                    ? systemSlot.data?.pump_on
                      ? 'Pompa Solenoid + Vakum ON (4 detik pertama dari total 90 detik).'
                      : 'Pompa aktif 4 detik pertama dari total 90 detik (sisa waktu stabilisasi).'
                    : null;
                const isPending = sendingCmd !== null || pendingPhaseLock !== null;

                return (
                  <Panel
                    title="Kontrol Siklus"
                    rightSlot={
                      <StatusPill
                        status={
                          cooldownSec > 0 || isPending
                            ? 'warn'
                            : dataMode !== 'live'
                              ? 'offline'
                              : dataSource === 'mqtt' && mqttClientConnected
                                ? 'ok'
                                : 'offline'
                        }
                        label={
                          isPending
                            ? 'Menunggu konfirmasi...'
                            : cooldownSec > 0
                              ? `Cooldown ${String(cooldownSec)} dtk`
                              : dataMode !== 'live'
                                ? dataMode === 'offline_empty'
                                  ? 'Offline'
                                  : 'Mode Demo'
                                : dataSource === 'mqtt'
                                  ? mqttClientConnected
                                    ? 'Siap'
                                    : 'Terputus'
                                  : 'Mode pasif'
                        }
                      />
                    }
                  >
                    <div className="flex flex-col gap-3.5">
                      <div className="grid grid-cols-3 divide-x divide-outline-nav text-center">
                        <div className="px-2 flex flex-col items-center gap-0.5 min-w-0">
                          <span className="text-11 text-on-surface-muted">Sebelumnya</span>
                          <span className="text-13 font-semibold text-nav-active-label truncate max-w-full">
                            {isOffline ? '—' : (detailMeta?.prevLabel ?? '—')}
                          </span>
                        </div>

                        <div className="px-2 flex flex-col items-center gap-0.5 min-w-0">
                          <span className="text-11 text-[#93C5FD] font-semibold">
                            {cycleNum !== undefined ? `Terkini · #${String(cycleNum)}` : 'Terkini'}
                          </span>
                          <span className="text-15 font-bold text-on-surface truncate max-w-full">
                            {isOffline
                              ? '—'
                              : resolvedDetail === 'fault'
                                ? 'Fault'
                                : detailMeta
                                  ? `${detailMeta.label} (${detailMeta.stepLabel})`
                                  : '—'}
                          </span>
                        </div>

                        <div className="px-2 flex flex-col items-center gap-0.5 min-w-0">
                          <span className="text-11 text-on-surface-muted">Selanjutnya</span>
                          <span className="text-13 font-semibold text-nav-active-label truncate max-w-full">
                            {isOffline ? '—' : (detailMeta?.nextLabel ?? '—')}
                          </span>
                        </div>
                      </div>

                      <PhaseIndicator
                        phase={isOffline ? 'unknown' : (rawSummary ?? 'unknown')}
                        phaseDetail={isOffline ? 'unknown' : (resolvedDetail ?? 'unknown')}
                      />

                      {devStatus.online && mqttClientConnected && (isIdleMode || isCycleRunning) ? (
                        <div
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-[8px] border px-3 py-2 text-11 ${
                            isIdleMode
                              ? 'border-info/35 bg-info/10'
                              : 'border-outline-nav bg-bg'
                          }`}
                        >
                          <div className="flex flex-col gap-0.5 min-w-0">
                            <span className="font-medium text-on-surface">
                              {isIdleMode
                                ? 'IDLE / Standby (Menunggu Tombol Start) · Semua Aktuator OFF'
                                : `Siklus Berjalan · ${detailMeta?.label ?? ''}${remainingLabel ? ` · ${remainingLabel}` : ''}`}
                            </span>
                            <span className="text-10 text-on-surface-muted">
                              {isIdleMode
                                ? 'Tekan Start untuk memulai Absorb (Absorb → Regen → Cooling → Harvest → Idle).'
                                : `Urutan berikutnya: ${detailMeta?.label ?? ''} → ${detailMeta?.nextLabel ?? ''}.`}
                            </span>
                            {regenSkipNote ? (
                              <span className="text-10 text-warning">{regenSkipNote}</span>
                            ) : null}
                            {harvestPumpNote ? (
                              <span className="text-10 text-[#93C5FD]">{harvestPumpNote}</span>
                            ) : null}
                          </div>
                          {completedCycles !== undefined ? (
                            <span className="tabular-nums text-nav-active-label shrink-0">
                              Siklus selesai: {String(completedCycles)}
                            </span>
                          ) : null}
                        </div>
                      ) : null}

                      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-2.5">
                        {COMMAND_BUTTONS.map(({ cmd, label }) => {
                          const startBlockedMidCycle = cmd === 'start' && !isIdleMode;
                          const nextBlockedIdle = cmd === 'next' && !isCycleRunning;
                          const stopBlockedIdle = cmd === 'stop' && !isCycleRunning;
                          const isStartReady = cmd === 'start' && isIdleMode;
                          const buttonBlocked =
                            startBlockedMidCycle || nextBlockedIdle || stopBlockedIdle;
                          const isThisPending =
                            sendingCmd === cmd || pendingPhaseLock?.cmd === cmd;

                          return (
                            <Button
                              key={cmd}
                              variant={cmd === 'start' ? 'primary' : 'secondary'}
                              className={`min-h-[44px] ${
                                isStartReady ? 'ring-1 ring-[#38BDF8]/60' : ''
                              }`}
                              disabled={
                                dataMode !== 'live' ||
                                dataSource !== 'mqtt' ||
                                !mqttClientConnected ||
                                isPending ||
                                cooldownSec > 0 ||
                                buttonBlocked
                              }
                              onClick={() => {
                                if (
                                  isPending ||
                                  Date.now() < readCooldownUntilMs() ||
                                  buttonBlocked
                                ) {
                                  return;
                                }
                                setCmdFeedback(null);
                                setCmdError(null);
                                setPendingCmd(cmd);
                              }}
                            >
                              {isThisPending
                                ? sendingCmd === cmd
                                  ? 'Mengirim...'
                                  : 'Menunggu...'
                                : cooldownSec > 0
                                  ? `${label} (${String(cooldownSec)}s)`
                                  : label}
                            </Button>
                          );
                        })}
                      </div>

                      {pendingCmd !== null ? (
                        <div
                          role="alertdialog"
                          aria-label="Konfirmasi perintah siklus"
                          className="flex flex-col gap-2 rounded-[8px] border border-info/40 bg-info/10 p-3 text-11"
                        >
                          <span className="font-medium text-on-surface">
                            Konfirmasi kirim perintah{' '}
                            <strong className="uppercase">{pendingCmd}</strong> ke perangkat?
                          </span>
                          <div className="flex items-center gap-2">
                            <Button
                              variant="primary"
                              className="min-h-[36px] px-3 py-1 text-11"
                              disabled={isPending}
                              onClick={() => {
                                const cmdToSend = pendingCmd;
                                setPendingCmd(null);
                                if (isPending || Date.now() < readCooldownUntilMs()) {
                                  return;
                                }
                                const expectedPhases = getExpectedPhasesForCommand(
                                  cmdToSend,
                                  activeDetail,
                                );
                                setSendingCmd(cmdToSend);
                                if (expectedPhases.length > 0 && !(cmdToSend === 'reset' && isIdleMode)) {
                                  setPendingPhaseLock({ cmd: cmdToSend, expectedPhases });
                                }
                                void publishMqttCommand(cmdToSend)
                                  .then(() => {
                                    if (CYCLE_COOLDOWN_MS > 0) {
                                      const nextUntil = Date.now() + CYCLE_COOLDOWN_MS;
                                      writeCooldownUntilMs(nextUntil);
                                      setCooldownUntilMs(nextUntil);
                                      setCmdFeedback(
                                        `Perintah "${cmdToSend}" terkirim. Cooldown ${String(Math.ceil(CYCLE_COOLDOWN_MS / 1000))} detik aktif.`,
                                      );
                                    } else {
                                      setCmdFeedback(
                                        `Perintah "${cmdToSend}" terkirim, menyinkronkan fase...`,
                                      );
                                    }
                                  })
                                  .catch((err: unknown) => {
                                    setPendingPhaseLock(null);
                                    setCmdError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Gagal mengirim perintah.',
                                    );
                                  })
                                  .finally(() => {
                                    setSendingCmd(null);
                                  });
                              }}
                            >
                              Ya, Kirim
                            </Button>
                            <Button
                              variant="secondary"
                              className="min-h-[36px] px-3 py-1 text-11"
                              onClick={() => {
                                setPendingCmd(null);
                              }}
                            >
                              Batal
                            </Button>
                          </div>
                        </div>
                      ) : null}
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
              </ScrollReveal>

              <LiquidGlassLedSlider
                value={ledBrightness}
                animation={ledAnimation}
                disabled={dataMode !== 'live' || dataSource !== 'mqtt' || !mqttClientConnected}
                statusHint={
                  dataMode !== 'live'
                    ? 'Kontrol perangkat nonaktif pada mode simulasi / offline.'
                    : dataSource !== 'mqtt' || !mqttClientConnected
                      ? 'Menunggu koneksi MQTT ke perangkat.'
                      : undefined
                }
                onDragStart={() => {
                  isDraggingLedRef.current = true;
                }}
                onChange={(nextVal) => {
                  setLedBrightness(nextVal);
                  scheduleLedPublish(nextVal, false);
                }}
                onChangeEnd={(finalVal) => {
                  isDraggingLedRef.current = false;
                  ledBrightnessHoldUntilRef.current = Date.now() + 2000;
                  setLedBrightness(finalVal);
                  scheduleLedPublish(finalVal, true);
                }}
                onAnimationChange={(mode) => {
                  ledAnimationHoldUntilRef.current = Date.now() + 2000;
                  setLedAnimation(mode);
                  void publishLedAnimationCommand(mode).catch((err: unknown) => {
                    ledAnimationHoldUntilRef.current = 0;
                    setCmdError(err instanceof Error ? err.message : 'Gagal mengatur mode animasi LED.');
                  });
                }}
              />
            </div>
          </div>
    </div>
  );
}

export default LivePage;
