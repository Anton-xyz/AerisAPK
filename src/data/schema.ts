export type Phase =
  'unknown' | 'idle' | 'capture' | 'isolation' | 'regeneration' | 'harvest' | 'fault';

export type SensorStatus = 'valid' | 'invalid' | 'disconnected' | 'not_installed';

export interface ConnectionData {
  online: boolean;
  wifi_rssi_dbm: number;
  mqtt_connected: boolean;
  uptime_s: number;
  fw_version: string;
}

export interface EnvironmentData {
  co2_ppm: number | null;
  temperature_c: number | null;
  humidity_rh: number | null;
  co2_valid: boolean;
  dht_valid: boolean;
  ts: string;
  seq: number;
}

export interface CellData {
  temperature_c: number | null;
  phase: Phase;
  sensor_status: SensorStatus;
  ts: string;
  seq: number;
}

export interface PressureData {
  pressure_kpa: number | null;
  measurement_type: 'absolute' | 'gauge';
  sensor_status: SensorStatus;
  ts: string;
}

export interface SystemData {
  phase_summary: Phase;
  blower_commanded: 'on' | 'off' | null;
  blower_measured: 'on' | 'off' | 'unknown';
}

export interface DiagnosticsData {
  errors: string[];
  last_error_ts: string | null;
}

export interface MlData {
  model_name: string;
  model_version: string;
  anomaly_score: number | null;
  prediction_label: string | null;
  confidence: number | null;
  data_quality: string;
  ts: string;
}

export interface LiveDevicePayload {
  connection: ConnectionData;
  environment: EnvironmentData;
  cell_01: CellData;
  cell_02: CellData;
  pressure: PressureData;
  system: SystemData;
  diagnostics: DiagnosticsData;
  ml: MlData;
  last_update: string;
}

export type TelemetryStream = 'environment' | 'cell_01' | 'cell_02' | 'pressure';

export interface TelemetryMinuteDoc<TSample = Record<string, unknown>> {
  stream: TelemetryStream;
  samples: TSample[];
}

export interface DeviceEventDoc {
  id: string;
  ts: string;
  type: string;
  message: string;
}

export interface DeviceMlResultDoc extends MlData {
  id: string;
}

export type ValidationResult<T> = { ok: true; data: T } | { ok: false; error: string };

const PHASES: ReadonlySet<string> = new Set<Phase>([
  'unknown',
  'idle',
  'capture',
  'isolation',
  'regeneration',
  'harvest',
  'fault',
]);

const SENSOR_STATUSES: ReadonlySet<string> = new Set<SensorStatus>([
  'valid',
  'invalid',
  'disconnected',
  'not_installed',
]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isNullableFiniteNum(v: unknown): v is number | null {
  return v === null || isFiniteNum(v);
}

function isBool(v: unknown): v is boolean {
  return typeof v === 'boolean';
}

function isIsoString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && !Number.isNaN(Date.parse(v));
}

function isNullableIsoString(v: unknown): v is string | null {
  return v === null || isIsoString(v);
}

function isPhase(v: unknown): v is Phase {
  return typeof v === 'string' && PHASES.has(v);
}

function isSensorStatus(v: unknown): v is SensorStatus {
  return typeof v === 'string' && SENSOR_STATUSES.has(v);
}

export function parseConnectionData(raw: unknown): ValidationResult<ConnectionData> {
  if (!isRecord(raw)) return { ok: false, error: 'connection bukan objek' };
  if (
    !isBool(raw['online']) ||
    !isFiniteNum(raw['wifi_rssi_dbm']) ||
    !isBool(raw['mqtt_connected']) ||
    !isFiniteNum(raw['uptime_s']) ||
    typeof raw['fw_version'] !== 'string'
  ) {
    return { ok: false, error: 'field connection tidak valid' };
  }
  return {
    ok: true,
    data: {
      online: raw['online'],
      wifi_rssi_dbm: raw['wifi_rssi_dbm'],
      mqtt_connected: raw['mqtt_connected'],
      uptime_s: raw['uptime_s'],
      fw_version: raw['fw_version'],
    },
  };
}

export function parseEnvironmentData(raw: unknown): ValidationResult<EnvironmentData> {
  if (!isRecord(raw)) return { ok: false, error: 'environment bukan objek' };
  if (
    !isNullableFiniteNum(raw['co2_ppm']) ||
    !isNullableFiniteNum(raw['temperature_c']) ||
    !isNullableFiniteNum(raw['humidity_rh']) ||
    !isBool(raw['co2_valid']) ||
    !isBool(raw['dht_valid']) ||
    !isIsoString(raw['ts']) ||
    !isFiniteNum(raw['seq'])
  ) {
    return { ok: false, error: 'field environment tidak valid' };
  }
  return {
    ok: true,
    data: {
      co2_ppm: raw['co2_ppm'],
      temperature_c: raw['temperature_c'],
      humidity_rh: raw['humidity_rh'],
      co2_valid: raw['co2_valid'],
      dht_valid: raw['dht_valid'],
      ts: raw['ts'],
      seq: raw['seq'],
    },
  };
}

export function parseCellData(raw: unknown): ValidationResult<CellData> {
  if (!isRecord(raw)) return { ok: false, error: 'cell bukan objek' };
  if (
    !isNullableFiniteNum(raw['temperature_c']) ||
    !isPhase(raw['phase']) ||
    !isSensorStatus(raw['sensor_status']) ||
    !isIsoString(raw['ts']) ||
    !isFiniteNum(raw['seq'])
  ) {
    return { ok: false, error: 'field cell tidak valid' };
  }
  return {
    ok: true,
    data: {
      temperature_c: raw['temperature_c'],
      phase: raw['phase'],
      sensor_status: raw['sensor_status'],
      ts: raw['ts'],
      seq: raw['seq'],
    },
  };
}

export function parsePressureData(raw: unknown): ValidationResult<PressureData> {
  if (!isRecord(raw)) return { ok: false, error: 'pressure bukan objek' };
  const mType = raw['measurement_type'];
  if (
    !isNullableFiniteNum(raw['pressure_kpa']) ||
    (mType !== 'absolute' && mType !== 'gauge') ||
    !isSensorStatus(raw['sensor_status']) ||
    !isIsoString(raw['ts'])
  ) {
    return { ok: false, error: 'field pressure tidak valid' };
  }
  return {
    ok: true,
    data: {
      pressure_kpa: raw['pressure_kpa'],
      measurement_type: mType,
      sensor_status: raw['sensor_status'],
      ts: raw['ts'],
    },
  };
}

export function parseSystemData(raw: unknown): ValidationResult<SystemData> {
  if (!isRecord(raw)) return { ok: false, error: 'system bukan objek' };
  const cmd = raw['blower_commanded'];
  const meas = raw['blower_measured'];
  if (
    !isPhase(raw['phase_summary']) ||
    (cmd !== 'on' && cmd !== 'off' && cmd !== null) ||
    (meas !== 'on' && meas !== 'off' && meas !== 'unknown')
  ) {
    return { ok: false, error: 'field system tidak valid' };
  }
  return {
    ok: true,
    data: {
      phase_summary: raw['phase_summary'],
      blower_commanded: cmd,
      blower_measured: meas,
    },
  };
}

export function parseDiagnosticsData(raw: unknown): ValidationResult<DiagnosticsData> {
  if (!isRecord(raw)) return { ok: false, error: 'diagnostics bukan objek' };
  const errorsRaw = raw['errors'];
  if (
    !Array.isArray(errorsRaw) ||
    !errorsRaw.every((item): item is string => typeof item === 'string') ||
    !isNullableIsoString(raw['last_error_ts'])
  ) {
    return { ok: false, error: 'field diagnostics tidak valid' };
  }
  return {
    ok: true,
    data: {
      errors: errorsRaw,
      last_error_ts: raw['last_error_ts'],
    },
  };
}

export function parseMlData(raw: unknown): ValidationResult<MlData> {
  if (!isRecord(raw)) return { ok: false, error: 'ml bukan objek' };
  if (
    typeof raw['model_name'] !== 'string' ||
    typeof raw['model_version'] !== 'string' ||
    !isNullableFiniteNum(raw['anomaly_score']) ||
    (raw['prediction_label'] !== null && typeof raw['prediction_label'] !== 'string') ||
    !isNullableFiniteNum(raw['confidence']) ||
    typeof raw['data_quality'] !== 'string' ||
    !isIsoString(raw['ts'])
  ) {
    return { ok: false, error: 'field ml tidak valid' };
  }
  return {
    ok: true,
    data: {
      model_name: raw['model_name'],
      model_version: raw['model_version'],
      anomaly_score: raw['anomaly_score'],
      prediction_label: raw['prediction_label'],
      confidence: raw['confidence'],
      data_quality: raw['data_quality'],
      ts: raw['ts'],
    },
  };
}

export function parseLastUpdate(raw: unknown): ValidationResult<string> {
  if (!isIsoString(raw)) return { ok: false, error: 'last_update bukan ISO string valid' };
  return { ok: true, data: raw };
}
