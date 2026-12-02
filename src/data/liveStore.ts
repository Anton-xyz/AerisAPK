import { create } from 'zustand';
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
  dataSource: DataSourceKind;
  demoMode: boolean;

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
  setDataSource: (source: DataSourceKind) => void;
  setDemoMode: (enabled: boolean) => void;
  setInternetOnline: (online: boolean) => void;
  setFirebaseConnected: (connected: boolean) => void;
  setMqttClientConnected: (connected: boolean) => void;
  setDeviceOnline: (online: boolean | null) => void;
  setListenerError: (err: string | null) => void;
  applyRawNode: (node: NodeKey, raw: unknown) => void;
  applyRawLastUpdate: (raw: unknown) => void;
  retryConnection: () => void;
  resetTelemetry: () => void;
}

const DEFAULT_DEVICE_ID = import.meta.env.VITE_DEVICE_ID?.trim() || 'B5ED20';

function readDefaultDataSource(): DataSourceKind {
  const raw = import.meta.env.VITE_DATA_SOURCE?.trim().toLowerCase();
  if (raw === 'firebase' || raw === 'demo' || raw === 'mqtt') return raw;
  return 'mqtt';
}

const INITIAL_DATA_SOURCE = readDefaultDataSource();

export const useLiveStore = create<LiveStoreState>((set) => ({
  deviceId: DEFAULT_DEVICE_ID,
  deviceIdConfirmed: false,
  dataSource: INITIAL_DATA_SOURCE,
  demoMode: INITIAL_DATA_SOURCE === 'demo',

  internetOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  firebaseConnected: false,
  mqttClientConnected: false,
  deviceOnline: INITIAL_DATA_SOURCE === 'demo' ? true : null,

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
    set({
      deviceId: id.trim() || DEFAULT_DEVICE_ID,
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
    });
  },

  confirmDeviceId: (id) => {
    const cleaned = id.trim();
    if (!cleaned) return;
    set({
      deviceId: cleaned,
      deviceIdConfirmed: true,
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

  setDataSource: (source) => {
    set({
      dataSource: source,
      demoMode: source === 'demo',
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
      deviceOnline: source === 'demo' ? true : null,
      lastValidTs: emptyLastValid(),
      phaseHistory: { cell_01: [], cell_02: [] },
      series: createInitialSeries(),
    });
  },

  setDemoMode: (enabled) => {
    const nextSource: DataSourceKind = enabled
      ? 'demo'
      : INITIAL_DATA_SOURCE === 'demo'
        ? 'mqtt'
        : INITIAL_DATA_SOURCE;
    set({
      dataSource: nextSource,
      demoMode: enabled,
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
      deviceOnline: enabled ? true : null,
      lastValidTs: emptyLastValid(),
      phaseHistory: { cell_01: [], cell_02: [] },
      series: createInitialSeries(),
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

  applyRawNode: (node, raw) => {
    const now = Date.now();
    if (raw === null || raw === undefined) {
      set((state) => ({
        ...state,
        [node]: emptySlot(),
        deviceOnline: node === 'connection' ? null : state.deviceOnline,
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
          });
          return;
        }
        set({
          connection: { data: res.data, invalid: false, error: null, receivedAtMs: now },
          deviceOnline: res.data.online,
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
          const co2Val = d.co2_valid ? d.co2_ppm : null;
          const tempVal = d.dht_valid ? d.temperature_c : null;
          const rhVal = d.dht_valid ? d.humidity_rh : null;
          return {
            environment: { data: d, invalid: false, error: null, receivedAtMs: now },
            lastValidTs: {
              ...state.lastValidTs,
              co2: d.co2_valid && d.co2_ppm !== null ? d.ts : state.lastValidTs.co2,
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
          const tempVal = d.sensor_status === 'valid' ? d.temperature_c : null;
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
            [node]: { data: d, invalid: false, error: null, receivedAtMs: now },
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

  applyRawLastUpdate: (raw) => {
    if (raw === null || raw === undefined) {
      set({ lastUpdate: null, lastUpdateError: null });
      return;
    }
    const res = parseLastUpdate(raw);
    if (!res.ok) {
      set({ lastUpdate: null, lastUpdateError: res.error });
      return;
    }
    set({ lastUpdate: res.data, lastUpdateError: null });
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
      lastValidTs: emptyLastValid(),
      phaseHistory: { cell_01: [], cell_02: [] },
      series: createInitialSeries(),
    });
  },
}));
