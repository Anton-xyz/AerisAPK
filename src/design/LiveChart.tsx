import { useEffect, useRef } from 'react';
import uPlot from 'uplot';
import type { Phase } from '@/data/schema';
import { COLORS } from '@/design/tokens';

export interface LiveChartSeries {
  label: string;
  unit?: string;
  values: Array<number | null>;
  color?: string;
}

export interface LiveChartProps {
  timestamps: number[];
  series: [LiveChartSeries] | [LiveChartSeries, LiveChartSeries];
  phases?: Phase[];
  height?: number;
  className?: string;
}

const PHASE_BAND_FILLS: Partial<Record<Phase, string>> = {
  capture: 'rgba(91, 95, 230, 0.12)',
  regeneration: 'rgba(242, 181, 68, 0.12)',
  harvest: 'rgba(169, 171, 255, 0.12)',
  fault: 'rgba(255, 92, 106, 0.16)',
};

export function LiveChart({
  timestamps,
  series,
  phases,
  height = 200,
  className = '',
}: LiveChartProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);
  const phasesRef = useRef<Phase[] | undefined>(phases);
  phasesRef.current = phases;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (timestamps.length < 2) {
      plotRef.current?.destroy();
      plotRef.current = null;
      return;
    }

    const width = Math.max(host.clientWidth, 240);
    const primary = series[0];
    const secondary = series[1];

    const uSeries: uPlot.Series[] = [
      { label: 'Waktu' },
      {
        label: primary.unit ? `${primary.label} (${primary.unit})` : primary.label,
        stroke: primary.color ?? COLORS.violet300,
        width: 1.75,
        spanGaps: false,
        points: { show: false },
      },
    ];

    if (secondary) {
      uSeries.push({
        label: secondary.unit ? `${secondary.label} (${secondary.unit})` : secondary.label,
        stroke: secondary.color ?? COLORS.ok,
        width: 1.5,
        spanGaps: false,
        points: { show: false },
      });
    }

    const phaseBandsPlugin: uPlot.Plugin = {
      hooks: {
        drawClear: [
          (u) => {
            const pList = phasesRef.current;
            if (!pList || pList.length < 2) return;
            const xs = u.data[0];
            if (xs.length < 2) return;
            const ctx = u.ctx;
            const { top, height: plotH } = u.bbox;
            ctx.save();
            for (let i = 0; i < xs.length - 1; i++) {
              const ph = pList[i];
              const fill = ph ? PHASE_BAND_FILLS[ph] : undefined;
              const t0 = xs[i];
              const t1 = xs[i + 1];
              if (!fill || t0 === undefined || t1 === undefined) continue;
              const x0 = u.valToPos(t0, 'x', true);
              const x1 = u.valToPos(t1, 'x', true);
              if (x1 > x0) {
                ctx.fillStyle = fill;
                ctx.fillRect(x0, top, x1 - x0, plotH);
              }
            }
            ctx.restore();
          },
        ],
      },
    };

    const opts: uPlot.Options = {
      width,
      height,
      legend: { show: true },
      cursor: {
        show: true,
        points: { show: true, size: 6 },
        drag: { x: false, y: false },
      },
      scales: {
        x: { time: true },
      },
      axes: [
        {
          stroke: COLORS.textLo,
          grid: { stroke: COLORS.line, width: 1 },
          ticks: { stroke: COLORS.line, width: 1 },
          font: '11px "JetBrains Mono", monospace',
        },
        {
          stroke: COLORS.textLo,
          grid: { stroke: COLORS.line, width: 1 },
          ticks: { stroke: COLORS.line, width: 1 },
          font: '11px "JetBrains Mono", monospace',
          size: 48,
        },
      ],
      plugins: phases ? [phaseBandsPlugin] : undefined,
      series: uSeries,
    };

    const aligned: uPlot.AlignedData = secondary
      ? [timestamps, primary.values, secondary.values]
      : [timestamps, primary.values];

    if (plotRef.current && plotRef.current.series.length === uSeries.length) {
      plotRef.current.setData(aligned);
      return;
    }

    plotRef.current?.destroy();
    const plot = new uPlot(opts, aligned, host);
    plotRef.current = plot;

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nextW = Math.floor(entry.contentRect.width);
      if (nextW > 0) {
        plot.setSize({ width: nextW, height });
      }
    });
    ro.observe(host);

    return () => {
      ro.disconnect();
      plot.destroy();
      plotRef.current = null;
    };
  }, [timestamps, series, phases, height]);

  if (timestamps.length < 2) {
    return (
      <div
        style={{ height: `${String(height)}px` }}
        className={`flex items-center justify-center rounded border border-line bg-ink-950 font-mono text-13 text-text-lo ${className}`}
      >
        Belum ada titik data grafik
      </div>
    );
  }

  return <div ref={hostRef} className={`w-full overflow-hidden touch-pan-y ${className}`} />;
}
