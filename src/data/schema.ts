export type Phase =
  'unknown' | 'idle' | 'capture' | 'isolation' | 'regeneration' | 'harvest' | 'fault';

export type SensorStatus = 'valid' | 'invalid' | 'disconnected' | 'not_installed';

export interface ConnectionData {
  online: boolean;
  esp2_online?: boolean;
  wifi_rssi_dbm: number;
  mqtt_connected: boolean;
  uptime_s: number;
  fw_version: string;
  wifi_ssid?: string;
}

export interface EnvironmentData {
  co2_ppm: number | null;
  temperature_c: number | null;
  humidity_rh: number | null;
  co2_valid: boolean;
  dht_valid: boolean;
  cycle_count?: number;
  ts: string;
  ts_source?: string;
  seq: number;
}

export interface CellData {
  temperature_c: number | null;
  phase: Phase;
  sensor_status: SensorStatus;
  heater_on?: boolean;
  servo_open?: boolean;
  remaining_sec?: number;
  ts: string;
  ts_source?: string;
  seq: number;
}

export interface PressureData {
  pressure_kpa: number | null;
  pressure_mbar?: number | null;
  measurement_type: 'absolute' | 'gauge';
  sensor_status: SensorStatus;
  pump_on?: boolean;
  valve_open?: boolean;
  ts: string;
  ts_source?: string;
}

export type PtcMode = 'auto' | 'manual_on' | 'manual_off';
export type LedAnimationMode = 'meteor' | 'breathing' | 'solid' | 'scanner' | 'rainbow' | 'off';

export type PhaseDetail = 'absorb' | 'regen' | 'cooling' | 'harvest' | 'idle' | 'standby';

export interface SystemData {
  phase_summary: Phase;
  phase_detail?: PhaseDetail;
  phase_remaining_s?: number;
  completed_cycles?: number;
  recipe_id?: string;
  absorb_min?: number;
  ptc_enabled?: boolean;
  regen_temp_c?: number;
  ptc_on?: boolean;
  ptc_mode?: PtcMode;
  ptc_pin?: number;
  ptc_target_c?: number;
  ptc_limit_c?: number;
  pump_on?: boolean;
  pump_mode?: string;
  servo_open?: boolean;
  servo_angle?: number;
  servo_mode?: string;
  solenoid_on?: boolean;
  solenoid_mode?: string;
  vacuum_on?: boolean;
  vacuum_mode?: string;
  sorbent_temp_c?: number;
  wifi_ssid?: string;
  led_brightness?: number;
  led_animation?: LedAnimationMode;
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
  device_id?: string;
  stream?: TelemetryStream;
  ts?: string;
  expireAt?: unknown;
  samples?: TSample[];
  co2_ppm?: number | null;
  temperature_c?: number | null;
  humidity_rh?: number | null;
  co2_valid?: boolean;
  dht_valid?: boolean;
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

export interface BackfillData {
  ts: string | null;
  device_id: string;
  uptime_s: number;
  seq: number;
  co2_ppm: number | null;
  temperature_c: number | null;
  humidity_rh: number | null;
  co2_valid: boolean;
  dht_valid: boolean;
  cell_temp_c: number | null;
  cell_valid: boolean;
  heater_on: boolean;
  pump_on: boolean;
  servo_open: boolean;
  backfill: true;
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

function normalizePhase(v: unknown): Phase | null {
  if (typeof v !== 'string') return null;
  const lower = v.trim().toLowerCase();
  if (PHASES.has(lower)) return lower as Phase;
  switch (lower) {
    case 'heating':
    case 'desorb':
    case 'desorption':
    case 'regen':
      return 'regeneration';
    case 'adsorb':
    case 'adsorption':
      return 'capture';
    case 'cool':
    case 'cooling':
      return 'isolation';
    case 'purge':
      return 'harvest';
    case 'error':
      return 'fault';
    default:
      return null;
  }
}

function isSensorStatus(v: unknown): v is SensorStatus {
  return typeof v === 'string' && SENSOR_STATUSES.has(v);
}

export function parseConnectionData(raw: unknown): ValidationResult<ConnectionData> {
  if (!isRecord(raw)) return { ok: false, error: 'connection bukan objek' };

  // Terima payload LWT minimal {"online": false} dari broker MQTT
  if (raw['online'] === false && Object.keys(raw).length === 1) {
    return {
      ok: true,
      data: {
        online: false,
        wifi_rssi_dbm: Number.NaN,
        mqtt_connected: false,
        uptime_s: Number.NaN,
        fw_version: '—',
      },
    };
  }

  if (
    !isBool(raw['online']) ||
    !isFiniteNum(raw['wifi_rssi_dbm']) ||
    !isBool(raw['mqtt_connected']) ||
    !isFiniteNum(raw['uptime_s']) ||
    typeof raw['fw_version'] !== 'string'
  ) {
    return { ok: false, error: 'field connection tidak valid' };
  }
  const wifiSsid =
    typeof raw['wifi_ssid'] === 'string' && raw['wifi_ssid'].trim().length > 0
      ? raw['wifi_ssid']
      : typeof raw['ssid'] === 'string' && raw['ssid'].trim().length > 0
        ? raw['ssid']
        : undefined;

  const esp2Online = isBool(raw['esp2_online']) ? raw['esp2_online'] : undefined;

  return {
    ok: true,
    data: {
      online: raw['online'],
      ...(esp2Online !== undefined ? { esp2_online: esp2Online } : {}),
      wifi_rssi_dbm: raw['wifi_rssi_dbm'],
      mqtt_connected: raw['mqtt_connected'],
      uptime_s: raw['uptime_s'],
      fw_version: raw['fw_version'],
      ...(wifiSsid !== undefined ? { wifi_ssid: wifiSsid } : {}),
    },
  };
}

export function parseEnvironmentData(raw: unknown): ValidationResult<EnvironmentData> {
  if (!isRecord(raw)) return { ok: false, error: 'environment bukan objek' };
  const co2 = raw['co2_ppm'] ?? null;
  const temp = raw['temperature_c'] ?? null;
  const rh = raw['humidity_rh'] ?? null;
  const ts = raw['ts'];

  if (
    !isNullableFiniteNum(co2) ||
    !isNullableFiniteNum(temp) ||
    !isNullableFiniteNum(rh) ||
    !isIsoString(ts)
  ) {
    return { ok: false, error: 'field environment tidak valid' };
  }

  const co2Valid = isBool(raw['co2_valid']) ? raw['co2_valid'] : isFiniteNum(co2);
  const dhtValid = isBool(raw['dht_valid'])
    ? raw['dht_valid']
    : isFiniteNum(temp) || isFiniteNum(rh);
  const seq = isFiniteNum(raw['seq']) ? raw['seq'] : Date.parse(ts);

  const cycleCount = isFiniteNum(raw['cycle_count']) ? raw['cycle_count'] : undefined;
  const tsSource = typeof raw['ts_source'] === 'string' ? raw['ts_source'] : undefined;

  return {
    ok: true,
    data: {
      co2_ppm: co2,
      temperature_c: temp,
      humidity_rh: rh,
      co2_valid: co2Valid,
      dht_valid: dhtValid,
      ...(cycleCount !== undefined ? { cycle_count: cycleCount } : {}),
      ts,
      ...(tsSource !== undefined ? { ts_source: tsSource } : {}),
      seq,
    },
  };
}

export function parseCellData(raw: unknown): ValidationResult<CellData> {
  if (!isRecord(raw)) return { ok: false, error: 'cell bukan objek' };
  const rawTemp = 'temperature_c' in raw ? raw['temperature_c'] : (raw['temp_c'] ?? null);
  const phase = normalizePhase(raw['phase']);
  const ts = raw['ts'];

  if (!isNullableFiniteNum(rawTemp) || !phase || !isIsoString(ts)) {
    return { ok: false, error: 'field cell tidak valid' };
  }

  const sensorStatus = isSensorStatus(raw['sensor_status'])
    ? raw['sensor_status']
    : isFiniteNum(rawTemp)
      ? 'valid'
      : 'invalid';
  const seq = isFiniteNum(raw['seq']) ? raw['seq'] : Date.parse(ts);
  const heaterOn = isBool(raw['heater_on']) ? raw['heater_on'] : undefined;
  const servoOpen = isBool(raw['servo_open']) ? raw['servo_open'] : undefined;
  const remainingSec = isFiniteNum(raw['remaining_sec']) ? raw['remaining_sec'] : undefined;
  const tsSource = typeof raw['ts_source'] === 'string' ? raw['ts_source'] : undefined;

  return {
    ok: true,
    data: {
      temperature_c: rawTemp,
      phase,
      sensor_status: sensorStatus,
      ...(heaterOn !== undefined ? { heater_on: heaterOn } : {}),
      ...(servoOpen !== undefined ? { servo_open: servoOpen } : {}),
      ...(remainingSec !== undefined ? { remaining_sec: remainingSec } : {}),
      ts,
      ...(tsSource !== undefined ? { ts_source: tsSource } : {}),
      seq,
    },
  };
}

export function parsePressureData(raw: unknown): ValidationResult<PressureData> {
  if (!isRecord(raw)) return { ok: false, error: 'pressure bukan objek' };

  let pressureKpa: number | null = null;
  let pressureMbar: number | null | undefined = undefined;
  if ('pressure_kpa' in raw) {
    if (!isNullableFiniteNum(raw['pressure_kpa'])) {
      return { ok: false, error: 'field pressure tidak valid' };
    }
    pressureKpa = raw['pressure_kpa'];
  } else if ('pressure_mbar' in raw) {
    const mbar = raw['pressure_mbar'];
    if (!isNullableFiniteNum(mbar)) {
      return { ok: false, error: 'field pressure tidak valid' };
    }
    pressureMbar = mbar;
    pressureKpa = mbar !== null ? Number((mbar * 0.1).toFixed(3)) : null;
  } else {
    return { ok: false, error: 'field pressure tidak valid' };
  }

  const rawType = raw['measurement_type'];
  const mType: 'absolute' | 'gauge' =
    rawType === 'absolute' || rawType === 'gauge' ? rawType : 'gauge';
  const ts = raw['ts'];
  if (!isIsoString(ts)) {
    return { ok: false, error: 'field pressure tidak valid' };
  }

  const sensorStatus = isSensorStatus(raw['sensor_status'])
    ? raw['sensor_status']
    : isFiniteNum(pressureKpa)
      ? 'valid'
      : 'not_installed';
  const pumpOn = isBool(raw['pump_on']) ? raw['pump_on'] : undefined;
  const valveOpen = isBool(raw['valve_open']) ? raw['valve_open'] : undefined;

  return {
    ok: true,
    data: {
      pressure_kpa: pressureKpa,
      ...(pressureMbar !== undefined ? { pressure_mbar: pressureMbar } : {}),
      measurement_type: mType,
      sensor_status: sensorStatus,
      ...(pumpOn !== undefined ? { pump_on: pumpOn } : {}),
      ...(valveOpen !== undefined ? { valve_open: valveOpen } : {}),
      ts,
    },
  };
}

const PTC_MODES: ReadonlySet<string> = new Set<PtcMode>(['auto', 'manual_on', 'manual_off']);

function isPtcMode(v: unknown): v is PtcMode {
  return typeof v === 'string' && PTC_MODES.has(v);
}

const VALID_PHASE_DETAILS = new Set<PhaseDetail>([
  'absorb',
  'regen',
  'cooling',
  'harvest',
  'idle',
  'standby',
]);

function normalizePhaseDetail(raw: unknown): PhaseDetail | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'rest') return 'idle';
  return VALID_PHASE_DETAILS.has(cleaned as PhaseDetail) ? (cleaned as PhaseDetail) : undefined;
}

function readOptionalStr(raw: Record<string, unknown>, key: string): string | undefined {
  const val = raw[key];
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
}

function normalizeLedAnimation(val: unknown): LedAnimationMode | undefined {
  if (typeof val !== 'string') return undefined;
  const s = val.trim().toLowerCase();
  if (
    s === 'meteor' ||
    s === 'breathing' ||
    s === 'solid' ||
    s === 'scanner' ||
    s === 'rainbow' ||
    s === 'off'
  ) {
    return s;
  }
  return undefined;
}

export function parseSystemData(raw: unknown): ValidationResult<SystemData> {
  if (!isRecord(raw)) return { ok: false, error: 'system bukan objek' };
  const phaseSummary = normalizePhase(raw['phase_summary']);
  if (!phaseSummary) {
    return { ok: false, error: 'field system tidak valid' };
  }
  const phaseDetail = normalizePhaseDetail(raw['phase_detail']);
  const phaseRemainingS =
    isFiniteNum(raw['phase_remaining_s']) && raw['phase_remaining_s'] >= 0
      ? Math.round(raw['phase_remaining_s'])
      : undefined;
  const completedCycles =
    isFiniteNum(raw['completed_cycles']) && raw['completed_cycles'] >= 0
      ? Math.round(raw['completed_cycles'])
      : undefined;
  const recipeId = readOptionalStr(raw, 'recipe_id');
  const absorbMin =
    isFiniteNum(raw['absorb_min']) && raw['absorb_min'] > 0
      ? Math.round(raw['absorb_min'])
      : undefined;
  const ptcEnabled = isBool(raw['ptc_enabled']) ? raw['ptc_enabled'] : undefined;
  const regenTempC =
    isFiniteNum(raw['regen_temp_c']) && raw['regen_temp_c'] >= 0
      ? Number(raw['regen_temp_c'].toFixed(1))
      : undefined;
  const ptcOn = isBool(raw['ptc_on']) ? raw['ptc_on'] : undefined;
  const ptcMode = isPtcMode(raw['ptc_mode']) ? raw['ptc_mode'] : undefined;
  const ptcPin = isFiniteNum(raw['ptc_pin']) ? raw['ptc_pin'] : undefined;
  const ptcTargetC = isFiniteNum(raw['ptc_target_c']) ? raw['ptc_target_c'] : undefined;
  const ptcLimitC = isFiniteNum(raw['ptc_limit_c']) ? raw['ptc_limit_c'] : undefined;
  const pumpOn = isBool(raw['pump_on']) ? raw['pump_on'] : undefined;
  const pumpMode = readOptionalStr(raw, 'pump_mode');
  const servoOpen = isBool(raw['servo_open']) ? raw['servo_open'] : undefined;
  const servoAngle = isFiniteNum(raw['servo_angle']) ? raw['servo_angle'] : undefined;
  const servoMode = readOptionalStr(raw, 'servo_mode');
  const solenoidOn = isBool(raw['solenoid_on']) ? raw['solenoid_on'] : undefined;
  const solenoidMode = readOptionalStr(raw, 'solenoid_mode');
  const vacuumOn = isBool(raw['vacuum_on']) ? raw['vacuum_on'] : undefined;
  const vacuumMode = readOptionalStr(raw, 'vacuum_mode');
  const sorbentTempC = isFiniteNum(raw['sorbent_temp_c']) ? raw['sorbent_temp_c'] : undefined;
  const wifiSsid = readOptionalStr(raw, 'wifi_ssid') ?? readOptionalStr(raw, 'ssid');
  const ledBrightness =
    isFiniteNum(raw['led_brightness']) &&
    raw['led_brightness'] >= 0 &&
    raw['led_brightness'] <= 255
      ? Math.round(raw['led_brightness'])
      : undefined;
  const ledAnimation = normalizeLedAnimation(raw['led_animation']);

  return {
    ok: true,
    data: {
      phase_summary: phaseSummary,
      ...(phaseDetail !== undefined ? { phase_detail: phaseDetail } : {}),
      ...(phaseRemainingS !== undefined ? { phase_remaining_s: phaseRemainingS } : {}),
      ...(completedCycles !== undefined ? { completed_cycles: completedCycles } : {}),
      ...(recipeId !== undefined ? { recipe_id: recipeId } : {}),
      ...(absorbMin !== undefined ? { absorb_min: absorbMin } : {}),
      ...(ptcEnabled !== undefined ? { ptc_enabled: ptcEnabled } : {}),
      ...(regenTempC !== undefined ? { regen_temp_c: regenTempC } : {}),
      ...(ptcOn !== undefined ? { ptc_on: ptcOn } : {}),
      ...(ptcMode !== undefined ? { ptc_mode: ptcMode } : {}),
      ...(ptcPin !== undefined ? { ptc_pin: ptcPin } : {}),
      ...(ptcTargetC !== undefined ? { ptc_target_c: ptcTargetC } : {}),
      ...(ptcLimitC !== undefined ? { ptc_limit_c: ptcLimitC } : {}),
      ...(pumpOn !== undefined ? { pump_on: pumpOn } : {}),
      ...(pumpMode !== undefined ? { pump_mode: pumpMode } : {}),
      ...(servoOpen !== undefined ? { servo_open: servoOpen } : {}),
      ...(servoAngle !== undefined ? { servo_angle: servoAngle } : {}),
      ...(servoMode !== undefined ? { servo_mode: servoMode } : {}),
      ...(solenoidOn !== undefined ? { solenoid_on: solenoidOn } : {}),
      ...(solenoidMode !== undefined ? { solenoid_mode: solenoidMode } : {}),
      ...(vacuumOn !== undefined ? { vacuum_on: vacuumOn } : {}),
      ...(vacuumMode !== undefined ? { vacuum_mode: vacuumMode } : {}),
      ...(sorbentTempC !== undefined ? { sorbent_temp_c: sorbentTempC } : {}),
      ...(wifiSsid !== undefined ? { wifi_ssid: wifiSsid } : {}),
      ...(ledBrightness !== undefined ? { led_brightness: ledBrightness } : {}),
      ...(ledAnimation !== undefined ? { led_animation: ledAnimation } : {}),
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

export function parseBackfillData(raw: unknown): ValidationResult<BackfillData> {
  if (!isRecord(raw)) return { ok: false, error: 'backfill bukan objek' };
  const cellTempRaw = raw['cell_temp_c'] !== undefined ? raw['cell_temp_c'] : raw['ds1_temp_c'];
  const cellValid = isBool(raw['cell_valid'])
    ? raw['cell_valid']
    : isBool(raw['ds1_valid'])
      ? raw['ds1_valid']
      : true;
  const pumpOn = isBool(raw['pump_on']) ? raw['pump_on'] : false;
  const servoOpen = isBool(raw['servo_open']) ? raw['servo_open'] : false;

  if (
    raw['backfill'] !== true ||
    !isNullableIsoString(raw['ts']) ||
    typeof raw['device_id'] !== 'string' ||
    raw['device_id'].trim().length === 0 ||
    !isFiniteNum(raw['uptime_s']) ||
    !isFiniteNum(raw['seq']) ||
    !isNullableFiniteNum(raw['co2_ppm']) ||
    !isNullableFiniteNum(raw['temperature_c']) ||
    !isNullableFiniteNum(raw['humidity_rh']) ||
    !isBool(raw['co2_valid']) ||
    !isBool(raw['dht_valid']) ||
    !isNullableFiniteNum(cellTempRaw) ||
    !isBool(raw['heater_on'])
  ) {
    return { ok: false, error: 'field backfill tidak valid' };
  }

  return {
    ok: true,
    data: {
      ts: raw['ts'],
      device_id: raw['device_id'],
      uptime_s: raw['uptime_s'],
      seq: raw['seq'],
      co2_ppm: raw['co2_ppm'],
      temperature_c: raw['temperature_c'],
      humidity_rh: raw['humidity_rh'],
      co2_valid: raw['co2_valid'],
      dht_valid: raw['dht_valid'],
      cell_temp_c: cellTempRaw,
      cell_valid: cellValid,
      heater_on: raw['heater_on'],
      pump_on: pumpOn,
      servo_open: servoOpen,
      backfill: true,
    },
  };
}

export function isCellInstalled(cell: CellData | null | undefined): boolean {
  return Boolean(cell && cell.sensor_status !== 'not_installed');
}

export function formatDiagnosticError(code: string): string {
  switch (code) {
    case 'mhz19_read_invalid':
      return 'Sensor CO₂ tidak terbaca dengan benar';
    case 'dht22_read_invalid':
      return 'Sensor suhu & kelembapan udara gagal membaca';
    case 'ds18b20_disconnected':
    case 'ds18b20_1_disconnected':
      return 'Sensor suhu Unit 1 terputus';
    case 'ds18b20_2_disconnected':
      return 'Sensor suhu Unit 2 terputus';
    case 'ptc_max_110c_limit_reached':
      return 'Suhu pemanas mencapai batas aman 110 °C';
    default:
      return code;
  }
}
