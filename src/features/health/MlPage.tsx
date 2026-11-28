import { Info } from 'lucide-react';
import { evaluateDeviceStatus, evaluateFreshness, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { useThrottledValue } from '@/data/useThrottledValue';
import { EmptyState, LiveChart, Metric, Panel, StatusPill } from '@/design';

export function MlPage() {
  const nowMs = useNowMs();
  const ml = useLiveStore((s) => s.ml);
  const rawAnomalySeries = useLiveStore((s) => s.series.anomalyScore);
  const anomalySeries = useThrottledValue(rawAnomalySeries, 250);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const envTs = useLiveStore((s) => s.environment.data?.ts ?? null);

  const devStatus = evaluateDeviceStatus({
    connectionOnline: deviceOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: envTs,
    nowMs,
  });

  const mlFreshness = evaluateFreshness({
    tsIso: ml.data?.ts ?? null,
    nowMs,
    deviceOnline: devStatus.online,
    invalidPayload: ml.invalid,
  });

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-20 font-medium text-text-hi">Analitik ML</h1>

      <div className="flex items-start gap-2 rounded border border-line bg-ink-900 px-3 py-2.5 text-13 text-text-mid">
        <Info
          className="mt-0.5 h-4 w-4 shrink-0 text-violet-300"
          strokeWidth={1.5}
          aria-hidden="true"
        />
        <span>
          Model ML bersifat analitik dan penasihat saja — tidak mengendalikan aktuator perangkat.
        </span>
      </div>

      {!ml.data ? (
        <EmptyState
          title="Belum ada output ML"
          description="Hasil inferensi anomaly score dan label prediksi akan tampil saat tersedia."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Panel>
              <Metric
                label="Anomaly Score"
                value={ml.data.anomaly_score}
                decimals={3}
                freshness={mlFreshness.state}
                ageLabel={mlFreshness.ageLabel}
              />
            </Panel>

            <Panel title="Prediksi &amp; Kualitas Data">
              <div className="flex flex-col gap-2 text-13">
                <div className="flex items-center justify-between">
                  <span className="text-text-mid">Label</span>
                  <StatusPill
                    status={ml.data.prediction_label === 'normal' ? 'ok' : 'warn'}
                    label={ml.data.prediction_label ?? '—'}
                  />
                </div>
                {ml.data.confidence !== null ? (
                  <div className="flex items-center justify-between">
                    <span className="text-text-mid">Confidence</span>
                    <span className="font-mono text-text-hi tabular-nums">
                      {(ml.data.confidence * 100).toFixed(1)}%
                    </span>
                  </div>
                ) : null}
                <div className="flex items-center justify-between">
                  <span className="text-text-mid">Model</span>
                  <span className="font-mono text-11 text-text-hi">
                    {ml.data.model_name} v{ml.data.model_version}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-text-mid">Data quality</span>
                  <span className="font-mono text-11 text-text-hi">{ml.data.data_quality}</span>
                </div>
              </div>
            </Panel>
          </div>

          <Panel title="Anomaly Score vs Waktu">
            <LiveChart
              timestamps={anomalySeries.timestamps}
              series={[{ label: 'Anomaly Score', values: anomalySeries.values }]}
              height={200}
            />
          </Panel>
        </>
      )}
    </div>
  );
}

export default MlPage;
