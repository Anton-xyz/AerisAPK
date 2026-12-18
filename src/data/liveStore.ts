import { create } from 'zustand';
import { DEFAULT_DEVICE_ID, normalizeDeviceId } from '@/data/deviceIdValidation';
import {
  parseCellData,
  parseConnectionData,
  parseDiagnosticsData,
  parseEnvironmentData,
  parseLastUpdate,
  parseMlData,
  parsePressureData,
  parseSystemData,
  type CellData,
  type ConnectionData,
  type DiagnosticsData,
  type EnvironmentData,
  type MlData,
  type Phase,
  type PressureData,
  type SystemData,
} from '@/data/schema';
import type { DataSourceKind } from '@/data/sources/types';
import {
  appendToRingBuffer,
  createRingBuffer,
  MAX_RING_BUFFER_POINTS,
  type SeriesRingBuffer,
} from '@/data/ringBuffer';
import {
  CELL_TEMP_SMOOTHING_CONFIG,
  CO2_SMOOTHING_CONFIG,
  ENV_TEMP_SMOOTHING_CONFIG,
  HUMIDITY_SMOOTHING_CONFIG,
  isDs18b20Outlier,
  smoothTelemetryValue,
} from '@/data/telemetrySmoothing';

export type DataMode = 'demo_no_device' | 'demo_grace' | 'offline_empty' | 'live';
export const ENABLE_DEMO_SIMULATOR: boolean =
  import.meta.env.VITE_ENABLE_DEMO_SIMULATOR === 'true';
export const OFFLINE_GRACE_PERIOD_MS = 30_000;

export type NodeKey =
  | 'connection'
  | 'environment'
  | 'cell_01'
  | 'cell_02'
  | 'pressure'
  | 'system'
  | 'diagnostics'
  | 'ml';

export interface NodeSlot<T> {
  data: T | null;
  invalid: boolean;
  error: string | null;
  receivedAtMs: number | null;
}

export interface PhaseChangeEntry {
  phase: Phase;
  ts: string;
}

export interface LastValidTsMap {
  co2: string | null;
  dht: string | null;
  cell_01: string | null;
  cell_02: string | null;
  pressure: string | null;
}

function emptySlot<T>(): NodeSlot<T> {
  return { data: null, invalid: false, error: null, receivedAtMs: null };
}

function emptyLastValid(): LastValidTsMap {
  return { co2: null, dht: null, cell_01: null, cell_02: null, pressure: null };
}

export interface RingBuffersState {
  co2: SeriesRingBuffer;
  envTemp: SeriesRingBuffer;
  humidity: SeriesRingBuffer;
  cell01Temp: SeriesRingBuffer;
  cell02Temp: SeriesRingBuffer;
  cell01Phases: Phase[];
  cell02Phases: Phase[];
  pressure: SeriesRingBuffer;
  anomalyScore: SeriesRingBuffer;
}

function createInitialSeries(): RingBuffersState {
  return {
    co2: createRingBuffer(),
    envTemp: createRingBuffer(),
    humidity: createRingBuffer(),
    cell01Temp: createRingBuffer(),
    cell02Temp: createRingBuffer(),
    cell01Phases: [],
    cell02Phases: [],
    pressure: createRingBuffer(),
    anomalyScore: createRingBuffer(),
  };
}

export interface LiveStoreState {
  deviceId: string;
  deviceIdConfirmed: boolean;
  isGuestSession: boolean;
  pendingGuestDevice: { id: string; label?: string } | null;
  dataSource: DataSourceKind;
  demoMode: boolean;
  dataMode: DataMode;
  offlineGraceStartedAt: number | null;
  realDeviceOnline: boolean | null;
  realLastUpdate: string | null;

  internetOnline: boolean;
  firebaseConnected: boolean;
  mqttClientConnected: boolean;
  deviceOnline: boolean | null;

  connection: NodeSlot<ConnectionData>;
  environment: NodeSlot<EnvironmentData>;
  cell_01: NodeSlot<CellData>;
  cell_02: NodeSlot<CellData>;
  pressure: NodeSlot<PressureData>;
  system: NodeSlot<SystemData>;
  diagnostics: NodeSlot<DiagnosticsData>;
  ml: NodeSlot<MlData>;
  lastUpdate: string | null;
  lastUpdateError: string | null;
  listenerError: string | null;
  retryNonce: number;

  lastValidTs: LastValidTsMap;
  phaseHistory: {
    cell_01: PhaseChangeEntry[];
    cell_02: PhaseChangeEntry[];
  };
  series: RingBuffersState;

  setDeviceId: (id: string) => void;
  confirmDeviceId: (id: string) => void;
  setGuestSession: (enabled: boolean) => void;
  setPendingGuestDevice: (device: { id: string; label?: string } | null) => void;
  setDataSource: (source: DataSourceKind) => void;
  setDemoMode: (enabled: boolean) => void;
  setDataMode: (mode: DataMode, graceStartedAt?: number | null) => void;
  setRealDeviceOnline: (online: boolean | null) => void;
  setRealLastUpdate: (ts: string | null) => void;
  promoteToLiveMode: () => void;
  setInternetOnline: (online: boolean) => void;
  setFirebaseConnected: (connected: boolean) => void;
  setMqttClientConnected: (connected: boolean) => void;
  setDeviceOnline: (online: boolean | null) => void;
  setListenerError: (err: string | null) => void;
  applyRawNode: (node: NodeKey, raw: unknown, options?: { isDemo?: boolean }) => void;
  applyRawLastUpdate: (raw: unknown, options?: { isDemo?: boolean }) => void;
  retryConnection: () => void;
  resetTelemetry: () => void;
}

const RESOLVED_DEFAULT_DEVICE_ID = normalizeDeviceId(
  import.meta.env.VITE_DEVICE_ID?.trim() || DEFAULT_DEVICE_ID,
);

const INITIAL_DATA_SOURCE: DataSourceKind = 'mqtt';

export const useLiveStore = create<LiveStoreState>((set) => ({
  deviceId: RESOLVED_DEFAULT_DEVICE_ID,
  deviceIdConfirmed: false,
  isGuestSession: false,
  pendingGuestDevice: null,
  dataSource: INITIAL_DATA_SOURCE,
  demoMode: false,
  dataMode: ENABLE_DEMO_SIMULATOR ? 'demo_no_device' : 'offline_empty',
  offlineGraceStartedAt: null,
  realDeviceOnline: null,
  realLastUpdate: null,

  internetOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  firebaseConnected: false,
  mqttClientConnected: false,
  deviceOnline: null,

  connection: emptySlot(),
  environment: emptySlot(),
  cell_01: emptySlot(),
  cell_02: emptySlot(),
  pressure: emptySlot(),
  system: emptySlot(),
  diagnostics: emptySlot(),
  ml: emptySlot(),
  lastUpdate: null,
  lastUpdateError: null,
  listenerError: null,
  retryNonce: 0,

  lastValidTs: emptyLastValid(),
  phaseHistory: { cell_01: [], cell_02: [] },
  series: createInitialSeries(),

  setDeviceId: (id) => {
    set((state) => ({
      deviceId: normalizeDeviceId(id),
      dataMode: !ENABLE_DEMO_SIMULATOR
        ? 'offline_empty'
        : state.deviceIdConfirmed
          ? 'demo_grace'
          : 'demo_no_device',
      offlineGraceStartedAt:
        ENABLE_DEMO_SIMULATOR && state.deviceIdConfirmed ? Date.now() : null,
      realDeviceOnline: null,
      realLastUpdate: null,
      connection: emptySlot(),
      environment: emptySlot(),
      cell_01: emptySlot(),
      cell_02: emptySlot(),
      pressure: emptySlot(),
      system: emptySlot(),
      diagnostics: emptySlot(),
      ml: emptySlot(),
      lastUpdate: null,
      lastUpdateError: null,
      deviceOnline: null,
      lastValidTs: emptyLastValid(),
      phaseHistory: { cell_01: [], cell_02: [] },
      series: createInitialSeries(),
    }));
  },

  confirmDeviceId: (id) => {
    const raw = id.trim();
    if (!raw) return;
    const cleaned = normalizeDeviceId(raw);
    set({
      deviceId: cleaned,
      deviceIdConfirmed: true,
      dataMode: ENABLE_DEMO_SIMULATOR ? 'demo_grace' : 'offline_empty',
      offlineGraceStartedAt: ENABLE_DEMO_SIMULATOR ? Date.now() : null,
      realDeviceOnline: null,
      realLastUpdate: null,
      connection: emptySlot(),
      environment: emptySlot(),
      cell_01: emptySlot(),
      cell_02: emptySlot(),
      pressure: emptySlot(),
      system: emptySlot(),
      diagnostics: emptySlot(),
      ml: emptySlot(),
      lastUpdate: null,
      lastUpdateError: null,
      listenerError: null,
      deviceOnline: null,
      lastValidTs: emptyLastValid(),
      phaseHistory: { cell_01: [], cell_02: [] },
      series: createInitialSeries(),
    });
  },

  setGuestSession: (enabled) => {
    set({ isGuestSession: enabled });
  },

  setPendingGuestDevice: (device) => {
    set({ pendingGuestDevice: device });
  },

  setDataSource: () => {
    set({
      dataSource: 'mqtt',
      demoMode: false,
      connection: emptySlot(),
      environment: emptySlot(),
      cell_01: emptySlot(),
      cell_02: emptySlot(),
      pressure: emptySlot(),
      system: emptySlot(),
      diagnostics: emptySlot(),
      ml: emptySlot(),
      lastUpdate: null,
      lastUpdateError: null,
      listenerError: null,
      firebaseConnected: false,
      mqttClientConnected: false,
      deviceOnline: null,
      lastValidTs: emptyLastValid(),
      phaseHistory: { cell_01: [], cell_02: [] },
      series: createInitialSeries(),
    });
  },

  setDemoMode: () => {
    set({
      dataSource: 'mqtt',
      demoMode: false,
      connection: emptySlot(),
      environment: emptySlot(),
      cell_01: emptySlot(),
      cell_02: emptySlot(),
      pressure: emptySlot(),
      system: emptySlot(),
      diagnostics: emptySlot(),
      ml: emptySlot(),
      lastUpdate: null,
      lastUpdateError: null,
      listenerError: null,
      firebaseConnected: false,
      mqttClientConnected: false,
      deviceOnline: null,
      lastValidTs: emptyLastValid(),
      phaseHistory: { cell_01: [], cell_02: [] },
      series: createInitialSeries(),
    });
  },

  setDataMode: (mode, graceStartedAt) => {
    set((state) => ({
      dataMode: mode,
      ...(graceStartedAt !== undefined ? { offlineGraceStartedAt: graceStartedAt } : {}),
      ...(mode === 'live' ? { offlineGraceStartedAt: null } : {}),
      ...(mode === 'demo_no_device' ? { offlineGraceStartedAt: null } : {}),
      ...(mode === 'offline_empty' && state.dataMode !== 'offline_empty'
        ? {
            connection: emptySlot(),
            environment: emptySlot(),
            cell_01: emptySlot(),
            cell_02: emptySlot(),
            pressure: emptySlot(),
            system: emptySlot(),
            diagnostics: emptySlot(),
            ml: emptySlot(),
            lastUpdate: null,
            lastUpdateError: null,
            deviceOnline: false,
            lastValidTs: emptyLastValid(),
            phaseHistory: { cell_01: [], cell_02: [] },
            series: createInitialSeries(),
          }
        : (mode === 'demo_no_device' || mode === 'demo_grace') &&
            (state.dataMode === 'live' || state.dataMode === 'offline_empty')
          ? {
              connection: emptySlot(),
              environment: emptySlot(),
              cell_01: emptySlot(),
              cell_02: emptySlot(),
              pressure: emptySlot(),
              system: emptySlot(),
              diagnostics: emptySlot(),
              ml: emptySlot(),
              lastUpdate: null,
              lastUpdateError: null,
              deviceOnline: null,
              lastValidTs: emptyLastValid(),
              phaseHistory: { cell_01: [], cell_02: [] },
              series: createInitialSeries(),
            }
          : {}),
    }));
  },

  setRealDeviceOnline: (online) => {
    set({ realDeviceOnline: online });
  },

  setRealLastUpdate: (ts) => {
    set({ realLastUpdate: ts });
  },

  promoteToLiveMode: () => {
    set((state) => {
      if (state.dataMode === 'live') {
        return {};
      }
      return {
        dataMode: 'live',
        offlineGraceStartedAt: null,
        connection: emptySlot(),
        environment: emptySlot(),
        cell_01: emptySlot(),
        cell_02: emptySlot(),
        pressure: emptySlot(),
        system: emptySlot(),
        diagnostics: emptySlot(),
        ml: emptySlot(),
        lastUpdate: null,
        lastUpdateError: null,
        deviceOnline: null,
        lastValidTs: emptyLastValid(),
        phaseHistory: { cell_01: [], cell_02: [] },
        series: createInitialSeries(),
      };
    });
  },

  setInternetOnline: (online) => {
    set({ internetOnline: online });
  },

  setFirebaseConnected: (connected) => {
    set({ firebaseConnected: connected });
  },

  setMqttClientConnected: (connected) => {
    set({ mqttClientConnected: connected });
  },

  setDeviceOnline: (online) => {
    set({ deviceOnline: online });
  },

  setListenerError: (err) => {
    set({ listenerError: err });
  },

  applyRawNode: (node, raw, options) => {
    const isDemo = options?.isDemo === true;
    if (isDemo) {
      if (!ENABLE_DEMO_SIMULATOR) {
        return;
      }
      const currentMode = useLiveStore.getState().dataMode;
      if (currentMode === 'live' || currentMode === 'offline_empty') {
        return;
      }
    }
    const now = Date.now();
    if (raw === null || raw === undefined) {
      set((state) => ({
        ...state,
        [node]: emptySlot(),
        deviceOnline: node === 'connection' ? null : state.deviceOnline,
        ...(node === 'connection' && !isDemo ? { realDeviceOnline: null } : {}),
      }));
      return;
    }

    switch (node) {
      case 'connection': {
        const res = parseConnectionData(raw);
        if (!res.ok) {
          set({
            connection: { data: null, invalid: true, error: res.error, receivedAtMs: now },
            deviceOnline: null,
            ...(!isDemo ? { realDeviceOnline: null } : {}),
          });
          return;
        }
        set({
          connection: { data: res.data, invalid: false, error: null, receivedAtMs: now },
          deviceOnline: res.data.online,
          ...(!isDemo ? { realDeviceOnline: res.data.online } : {}),
        });
        return;
      }

      case 'environment': {
        const res = parseEnvironmentData(raw);
        if (!res.ok) {
          set({
            environment: { data: null, invalid: true, error: res.error, receivedAtMs: now },
          });
          return;
        }
        set((state) => {
          const d = res.data;
          const prevSlot = state.environment;
          const isDuplicateSeq = prevSlot.data?.seq === d.seq;
          const dtMs = prevSlot.receivedAtMs !== null ? now - prevSlot.receivedAtMs : 2000;

          const co2Val = d.co2_valid
            ? isDemo
              ? d.co2_ppm
              : isDuplicateSeq
                ? (prevSlot.data?.co2_ppm ?? d.co2_ppm)
                : smoothTelemetryValue(
                    prevSlot.data?.co2_valid ? prevSlot.data.co2_ppm : null,
                    d.co2_ppm,
                    dtMs,
                    CO2_SMOOTHING_CONFIG,
                  )
            : null;

          const tempVal = d.dht_valid
            ? isDemo
              ? d.temperature_c
              : isDuplicateSeq
                ? (prevSlot.data?.temperature_c ?? d.temperature_c)
                : smoothTelemetryValue(
                    prevSlot.data?.dht_valid ? prevSlot.data.temperature_c : null,
                    d.temperature_c,
                    dtMs,
                    ENV_TEMP_SMOOTHING_CONFIG,
                  )
            : null;

          const rhVal = d.dht_valid
            ? isDemo
              ? d.humidity_rh
              : isDuplicateSeq
                ? (prevSlot.data?.humidity_rh ?? d.humidity_rh)
                : smoothTelemetryValue(
                    prevSlot.data?.dht_valid ? prevSlot.data.humidity_rh : null,
                    d.humidity_rh,
                    dtMs,
                    HUMIDITY_SMOOTHING_CONFIG,
                  )
            : null;

          const smoothedData: EnvironmentData = {
            ...d,
            co2_ppm: d.co2_valid ? co2Val : d.co2_ppm,
            temperature_c: d.dht_valid ? tempVal : d.temperature_c,
            humidity_rh: d.dht_valid ? rhVal : d.humidity_rh,
          };

          return {
            environment: { data: smoothedData, invalid: false, error: null, receivedAtMs: now },
            lastValidTs: {
              ...state.lastValidTs,
              co2: d.co2_valid && co2Val !== null ? d.ts : state.lastValidTs.co2,
              dht: d.dht_valid ? d.ts : state.lastValidTs.dht,
            },
            series: {
              ...state.series,
              co2: appendToRingBuffer(state.series.co2, d.ts, co2Val, d.seq),
              envTemp: appendToRingBuffer(state.series.envTemp, d.ts, tempVal, d.seq),
              humidity: appendToRingBuffer(state.series.humidity, d.ts, rhVal, d.seq),
            },
          };
        });
        return;
      }

      case 'cell_01':
      case 'cell_02': {
        const res = parseCellData(raw);
        if (!res.ok) {
          set({
            [node]: { data: null, invalid: true, error: res.error, receivedAtMs: now },
          });
          return;
        }
        set((state) => {
          const d = res.data;
          const prevSlot = state[node];
          const isDuplicateSeq = prevSlot.data?.seq === d.seq;
          const dtMs = prevSlot.receivedAtMs !== null ? now - prevSlot.receivedAtMs : 2000;

          const prevTemp =
            prevSlot.data?.sensor_status === 'valid' ? prevSlot.data.temperature_c : null;
          const isOutlier =
            !isDemo &&
            d.sensor_status === 'valid' &&
            isDs18b20Outlier(d.temperature_c, prevTemp);
          const tempVal =
            d.sensor_status === 'valid'
              ? isDemo
                ? d.temperature_c
                : isDuplicateSeq || isOutlier
                  ? prevTemp
                  : smoothTelemetryValue(
                      prevTemp,
                      d.temperature_c,
                      dtMs,
                      CELL_TEMP_SMOOTHING_CONFIG,
                    )
              : null;

          const smoothedData: CellData = {
            ...d,
            temperature_c: d.sensor_status === 'valid' ? tempVal : d.temperature_c,
          };

          const seriesKey = node === 'cell_01' ? 'cell01Temp' : 'cell02Temp';
          const phasesKey = node === 'cell_01' ? 'cell01Phases' : 'cell02Phases';
          const prevBuf = state.series[seriesKey];
          const nextBuf = appendToRingBuffer(prevBuf, d.ts, tempVal, d.seq);
          const appended = nextBuf !== prevBuf;

          let nextPhases = state.series[phasesKey];
          if (appended) {
            nextPhases = [...nextPhases, d.phase];
            if (nextPhases.length > MAX_RING_BUFFER_POINTS) {
              nextPhases.splice(0, nextPhases.length - MAX_RING_BUFFER_POINTS);
            }
          }

          const prevHist = state.phaseHistory[node];
          const lastEntry = prevHist[0];
          const nextHist =
            !lastEntry || lastEntry.phase !== d.phase
              ? [{ phase: d.phase, ts: d.ts }, ...prevHist].slice(0, 30)
              : prevHist;

          return {
            [node]: { data: smoothedData, invalid: false, error: null, receivedAtMs: now },
            lastValidTs: {
              ...state.lastValidTs,
              [node]: d.sensor_status === 'valid' ? d.ts : state.lastValidTs[node],
            },
            phaseHistory: {
              ...state.phaseHistory,
              [node]: nextHist,
            },
            series: {
              ...state.series,
              [seriesKey]: nextBuf,
              [phasesKey]: nextPhases,
            },
          };
        });
        return;
      }

      case 'pressure': {
        const res = parsePressureData(raw);
        if (!res.ok) {
          set({
            pressure: { data: null, invalid: true, error: res.error, receivedAtMs: now },
          });
          return;
        }
        set((state) => {
          const d = res.data;
          const pVal = d.sensor_status === 'valid' ? d.pressure_kpa : null;
          return {
            pressure: { data: d, invalid: false, error: null, receivedAtMs: now },
            lastValidTs: {
              ...state.lastValidTs,
              pressure: d.sensor_status === 'valid' ? d.ts : state.lastValidTs.pressure,
            },
            series: {
              ...state.series,
              pressure: appendToRingBuffer(state.series.pressure, d.ts, pVal),
            },
          };
        });
        return;
      }

      case 'system': {
        const res = parseSystemData(raw);
        if (!res.ok) {
          set({
            system: { data: null, invalid: true, error: res.error, receivedAtMs: now },
          });
          return;
        }
        set({
          system: { data: res.data, invalid: false, error: null, receivedAtMs: now },
        });
        return;
      }

      case 'diagnostics': {
        const res = parseDiagnosticsData(raw);
        if (!res.ok) {
          set({
            diagnostics: { data: null, invalid: true, error: res.error, receivedAtMs: now },
          });
          return;
        }
        set({
          diagnostics: { data: res.data, invalid: false, error: null, receivedAtMs: now },
        });
        return;
      }

      case 'ml': {
        const res = parseMlData(raw);
        if (!res.ok) {
          set({
            ml: { data: null, invalid: true, error: res.error, receivedAtMs: now },
          });
          return;
        }
        set((state) => ({
          ml: { data: res.data, invalid: false, error: null, receivedAtMs: now },
          series: {
            ...state.series,
            anomalyScore: appendToRingBuffer(
              state.series.anomalyScore,
              res.data.ts,
              res.data.anomaly_score,
            ),
          },
        }));
        return;
      }
    }
  },

  applyRawLastUpdate: (raw, options) => {
    const isDemo = options?.isDemo === true;
    if (isDemo) {
      if (!ENABLE_DEMO_SIMULATOR) {
        return;
      }
      const currentMode = useLiveStore.getState().dataMode;
      if (currentMode === 'live' || currentMode === 'offline_empty') {
        return;
      }
    }
    if (raw === null || raw === undefined) {
      set({
        lastUpdate: null,
        lastUpdateError: null,
        ...(!isDemo ? { realLastUpdate: null } : {}),
      });
      return;
    }
    const res = parseLastUpdate(raw);
    if (!res.ok) {
      set({ lastUpdate: null, lastUpdateError: res.error });
      return;
    }
    set({
      lastUpdate: res.data,
      lastUpdateError: null,
      ...(!isDemo ? { realLastUpdate: res.data } : {}),
    });
  },

  retryConnection: () => {
    set((state) => ({
      retryNonce: state.retryNonce + 1,
      listenerError: null,
    }));
  },

  resetTelemetry: () => {
    set({
      connection: emptySlot(),
      environment: emptySlot(),
      cell_01: emptySlot(),
      cell_02: emptySlot(),
      pressure: emptySlot(),
      system: emptySlot(),
      diagnostics: emptySlot(),
      ml: emptySlot(),
      lastUpdate: null,
      lastUpdateError: null,
      listenerError: null,
      deviceOnline: null,
      realDeviceOnline: null,
      realLastUpdate: null,
      lastValidTs: emptyLastValid(),
      phaseHistory: { cell_01: [], cell_02: [] },
      series: createInitialSeries(),
    });
  },
}));
