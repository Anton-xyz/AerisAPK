import { useEffect, useState } from 'react';
import { useLiveStore } from '@/data/liveStore';
import type { Phase, SensorStatus } from '@/data/schema';
import { Button, Panel } from '@/design';
import { LazyCellViewer } from '@/three/LazyCellViewer';
import { LazyTowerViewer } from '@/three/LazyTowerViewer';

const PHASES: ReadonlyArray<Phase> = [
  'idle',
  'capture',
  'isolation',
  'regeneration',
  'harvest',
  'fault',
  'unknown',
];

const SENSOR_STATUSES: ReadonlyArray<SensorStatus> = ['valid', 'invalid', 'disconnected'];

export default function DevThreePage() {
  const [c1Phase, setC1Phase] = useState<Phase>('capture');
  const [c1Temp, setC1Temp] = useState<number>(34.5);
  const [c1Status, setC1Status] = useState<SensorStatus>('valid');

  const [c2Phase, setC2Phase] = useState<Phase>('regeneration');
  const [c2Temp, setC2Temp] = useState<number>(82.0);
  const [c2Status, setC2Status] = useState<SensorStatus>('valid');

  const [blowerMeasured, setBlowerMeasured] = useState<'on' | 'off' | 'unknown'>('on');
  const [blowerCommanded, setBlowerCommanded] = useState<'on' | 'off'>('on');
  const [co2Valid, setCo2Valid] = useState<boolean>(true);
  const [ageMode, setAgeMode] = useState<'fresh' | 'stale' | 'offline'>('fresh');
  const [cellTab, setCellTab] = useState<'cell_01' | 'cell_02'>('cell_01');
  const [seq, setSeq] = useState<number>(100);

  useEffect(() => {
    const store = useLiveStore.getState();
    const offsetMs = ageMode === 'fresh' ? 1500 : ageMode === 'stale' ? 25000 : 75000;
    const tsIso = new Date(Date.now() - offsetMs).toISOString();

    store.applyRawNode('connection', {
      online: ageMode !== 'offline',
      wifi_rssi_dbm: -55,
      mqtt_connected: ageMode !== 'offline',
      uptime_s: 4200,
      fw_version: 't2-dev-3d',
    });

    store.applyRawNode('environment', {
      co2_ppm: co2Valid ? 612 : null,
      temperature_c: 28.1,
      humidity_rh: 59.4,
      co2_valid: co2Valid,
      dht_valid: true,
      ts: tsIso,
      seq,
    });

    store.applyRawNode('cell_01', {
      temperature_c: c1Status === 'valid' ? c1Temp : null,
      phase: c1Phase,
      sensor_status: c1Status,
      ts: tsIso,
      seq,
    });

    store.applyRawNode('cell_02', {
      temperature_c: c2Status === 'valid' ? c2Temp : null,
      phase: c2Phase,
      sensor_status: c2Status,
      ts: tsIso,
      seq,
    });

    store.applyRawNode('system', {
      phase_summary: c1Phase,
      blower_commanded: blowerCommanded,
      blower_measured: blowerMeasured,
    });

    store.applyRawLastUpdate(tsIso);
  }, [
    c1Phase,
    c1Temp,
    c1Status,
    c2Phase,
    c2Temp,
    c2Status,
    blowerMeasured,
    blowerCommanded,
    co2Valid,
    ageMode,
    seq,
  ]);

  return (
    <div className="min-h-screen bg-ink-950 text-text-hi flex flex-col">
      <header className="border-b border-line bg-ink-900 px-4 py-3">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono text-11 uppercase tracking-[0.08em] text-violet-300">
              DEV / 3D VIEWER SANDBOX
            </span>
            <h1 className="text-20 font-medium">TowerViewer &amp; CellViewer</h1>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setSeq((s) => s + 1);
            }}
          >
            Refresh Timestamp
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 p-4 flex flex-col gap-4">
        <Panel title="Kontrol Manual State Simulasi">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-13">
            {/* Cell 01 */}
            <div className="rounded-sm border border-line bg-ink-950 p-3 flex flex-col gap-2">
              <span className="font-mono text-11 uppercase tracking-[0.08em] text-violet-300">
                Cell_01
              </span>
              <label className="flex items-center justify-between gap-2">
                <span className="text-text-mid">Fase</span>
                <select
                  value={c1Phase}
                  onChange={(e) => {
                    setC1Phase(e.target.value as Phase);
                    setSeq((s) => s + 1);
                  }}
                  className="rounded-sm border border-line bg-ink-900 px-2 py-1 text-text-hi"
                >
                  {PHASES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="text-text-mid">Suhu ({c1Temp.toFixed(1)} °C)</span>
                <input
                  type="range"
                  min={25}
                  max={95}
                  step={0.5}
                  value={c1Temp}
                  onChange={(e) => {
                    setC1Temp(Number(e.target.value));
                    setSeq((s) => s + 1);
                  }}
                  className="accent-violet-500"
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="text-text-mid">Sensor</span>
                <select
                  value={c1Status}
                  onChange={(e) => {
                    setC1Status(e.target.value as SensorStatus);
                    setSeq((s) => s + 1);
                  }}
                  className="rounded-sm border border-line bg-ink-900 px-2 py-1 text-text-hi"
                >
                  {SENSOR_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Cell 02 */}
            <div className="rounded-sm border border-line bg-ink-950 p-3 flex flex-col gap-2">
              <span className="font-mono text-11 uppercase tracking-[0.08em] text-violet-300">
                Cell_02
              </span>
              <label className="flex items-center justify-between gap-2">
                <span className="text-text-mid">Fase</span>
                <select
                  value={c2Phase}
                  onChange={(e) => {
                    setC2Phase(e.target.value as Phase);
                    setSeq((s) => s + 1);
                  }}
                  className="rounded-sm border border-line bg-ink-900 px-2 py-1 text-text-hi"
                >
                  {PHASES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="text-text-mid">Suhu ({c2Temp.toFixed(1)} °C)</span>
                <input
                  type="range"
                  min={25}
                  max={95}
                  step={0.5}
                  value={c2Temp}
                  onChange={(e) => {
                    setC2Temp(Number(e.target.value));
                    setSeq((s) => s + 1);
                  }}
                  className="accent-violet-500"
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="text-text-mid">Sensor</span>
                <select
                  value={c2Status}
                  onChange={(e) => {
                    setC2Status(e.target.value as SensorStatus);
                    setSeq((s) => s + 1);
                  }}
                  className="rounded-sm border border-line bg-ink-900 px-2 py-1 text-text-hi"
                >
                  {SENSOR_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Blower, CO2, Freshness */}
            <div className="rounded-sm border border-line bg-ink-950 p-3 flex flex-col gap-2">
              <span className="font-mono text-11 uppercase tracking-[0.08em] text-violet-300">
                Sistem &amp; Kesegaran
              </span>
              <label className="flex items-center justify-between gap-2">
                <span className="text-text-mid">Blower Measured</span>
                <select
                  value={blowerMeasured}
                  onChange={(e) => {
                    setBlowerMeasured(e.target.value as 'on' | 'off' | 'unknown');
                  }}
                  className="rounded-sm border border-line bg-ink-900 px-2 py-1 text-text-hi"
                >
                  <option value="on">on (kipas berputar)</option>
                  <option value="off">off</option>
                  <option value="unknown">unknown</option>
                </select>
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="text-text-mid">Blower Commanded</span>
                <select
                  value={blowerCommanded}
                  onChange={(e) => {
                    setBlowerCommanded(e.target.value as 'on' | 'off');
                  }}
                  className="rounded-sm border border-line bg-ink-900 px-2 py-1 text-text-hi"
                >
                  <option value="on">on</option>
                  <option value="off">off</option>
                </select>
              </label>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-mid">Kesegaran Data</span>
                <select
                  value={ageMode}
                  onChange={(e) => {
                    setAgeMode(e.target.value as 'fresh' | 'stale' | 'offline');
                    setSeq((s) => s + 1);
                  }}
                  className="rounded-sm border border-line bg-ink-900 px-2 py-1 text-text-hi"
                >
                  <option value="fresh">Fresh (&lt; 10 dtk)</option>
                  <option value="stale">Stale (25 dtk)</option>
                  <option value="offline">Offline (&gt; 60 dtk)</option>
                </select>
              </div>
              <label className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  checked={co2Valid}
                  onChange={(e) => {
                    setCo2Valid(e.target.checked);
                    setSeq((s) => s + 1);
                  }}
                  className="accent-violet-500"
                />
                <span className="text-text-mid">CO₂ Valid (LED hijau menyala jika fresh)</span>
              </label>
            </div>
          </div>
        </Panel>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel title="TowerViewer (aeris_m1.glb)">
            <LazyTowerViewer heightClassName="h-[440px]" />
          </Panel>

          <Panel
            title="CellViewer (aeris_c1.glb)"
            rightSlot={
              <div className="flex gap-1">
                {(['cell_01', 'cell_02'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setCellTab(k);
                    }}
                    className={`rounded-sm border px-2 py-0.5 font-mono text-11 ${
                      cellTab === k
                        ? 'border-violet-500 bg-ink-800 text-text-hi'
                        : 'border-line bg-ink-950 text-text-mid'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            }
          >
            <LazyCellViewer cellKey={cellTab} heightClassName="h-[440px]" />
          </Panel>
        </div>
      </main>
    </div>
  );
}
