import { Info } from 'lucide-react';
import { evaluateDeviceStatus, evaluateFreshness, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { useThrottledValue } from '@/data/useThrottledValue';
import {
  EmptyState,
  LiveChart,
  Panel,
  RingGauge,
  StatusPill,
  WidgetCard,
} from '@/design';
import { AddDevicePrompt } from '@/features/devices/AddDevicePrompt';

export function MlPage() {
  const nowMs = useNowMs();
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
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

  if (!deviceIdConfirmed) {
    return <AddDevicePrompt pageTitle="Analitik ML" />;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-20 font-semibold text-on-surface">Analitik ML</h1>
        <StatusPill status="offline" label="Opsional" />
      </div>

      <div className="aeris-card flex items-start gap-2.5 px-4 py-3 text-12 text-on-surface">
        <Info
          className="mt-0.5 h-4 w-4 shrink-0 text-info"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span>
          Model ML bersifat analitik dan penasihat saja — tidak mengendalikan aktuator perangkat.
        </span>
      </div>

      {!ml.data ? (
        <EmptyState
          title="Opsional — Belum ada output ML"
          description="Hasil inferensi anomaly score, confidence, dan label prediksi akan tampil saat tersedia."
        />
      ) : (
        <>
          {/* Hero: Anomaly Score */}
          <WidgetCard
            label="Anomaly Score (Hero)"
            value={ml.data.anomaly_score}
            decimals={3}
            size="hero"
            status={ml.invalid ? 'invalid' : mlFreshness.state}
            ageLabel={mlFreshness.ageLabel}
            subtitle={`${ml.data.model_name} v${ml.data.model_version}`}
          >
            {ml.data.confidence !== null ? (
              <div className="flex items-center justify-between gap-4 pt-1">
                <RingGauge
                  value={ml.data.confidence * 100}
                  centerText={`${(ml.data.confidence * 100).toFixed(0)}%`}
                  sublabel={ml.data.prediction_label ?? '—'}
                  label="Confidence"
                  status={ml.data.prediction_label === 'normal' ? 'ok' : 'warn'}
                  size={112}
                />
                <div className="flex flex-col gap-2 text-12 flex-1 min-w-0">
                  <div className="flex items-center justify-between rounded-card bg-bg px-3 py-2">
                    <span className="text-on-surface-muted">Label</span>
                    <StatusPill
                      status={ml.data.prediction_label === 'normal' ? 'ok' : 'warn'}
                      label={ml.data.prediction_label ?? '—'}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-card bg-bg px-3 py-2">
                    <span className="text-on-surface-muted">Data quality</span>
                    <span className="text-12 font-semibold text-on-surface">{ml.data.data_quality}</span>
                  </div>
                </div>
              </div>
            ) : null}
          </WidgetCard>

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
