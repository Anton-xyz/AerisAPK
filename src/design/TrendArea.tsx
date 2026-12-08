import { memo, useEffect, useRef } from 'react';
import uPlot from 'uplot';
import { COLORS } from '@/design/tokens';

export interface TrendAreaProps {
  timestamps: number[];
  values: Array<number | null>;
  label: string;
  unit?: string;
  strokeColor?: string;
  height?: number;
  compact?: boolean;
  emptyText?: string;
  className?: string;
}

export const TrendArea = memo(function TrendArea({
  timestamps,
  values,
  label,
  unit,
  strokeColor = COLORS.brandPurple,
  height = 140,
  compact = false,
  emptyText = 'Belum ada data tren',
  className = '',
}: TrendAreaProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);

  const hasValidPoint =
    timestamps.length >= 2 && values.some((v) => typeof v === 'number' && Number.isFinite(v));

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    if (!hasValidPoint) {
      plotRef.current?.destroy();
      plotRef.current = null;
      return;
    }

    const width = Math.max(host.clientWidth, 180);

    const areaFill: uPlot.Series.Fill = (u) => {
      const top = u.bbox?.top;
      const bboxH = u.bbox?.height;
      if (!Number.isFinite(top) || !Number.isFinite(bboxH) || bboxH <= 0) {
        return 'rgba(99, 91, 255, 0.22)';
      }
      const ctx = u.ctx;
      const grad = ctx.createLinearGradient(0, top, 0, top + bboxH);
      grad.addColorStop(0, 'rgba(99, 91, 255, 0.24)');
      grad.addColorStop(0.65, 'rgba(79, 110, 247, 0.10)');
      grad.addColorStop(1, 'rgba(10, 11, 14, 0.0)');
      return grad;
    };

    const opts: uPlot.Options = {
      width,
      height,
      padding: compact ? [6, 4, 4, 4] : [8, 8, 4, 0],
      legend: { show: !compact },
      cursor: {
        show: !compact,
        drag: { x: false, y: false },
      },
      scales: {
        x: { time: true },
        y: { auto: true },
      },
      axes: [
        {
          show: !compact,
          stroke: COLORS.textLo,
          grid: { stroke: COLORS.line, width: 1 },
          ticks: { stroke: COLORS.line, width: 1 },
          font: '10px "Poppins", sans-serif',
        },
        {
          show: !compact,
          stroke: COLORS.textLo,
          size: 46,
          grid: { stroke: COLORS.line, width: 1 },
          ticks: { stroke: COLORS.line, width: 1 },
          font: '10px "Poppins", sans-serif',
        },
      ],
      series: [
        { label: 'Waktu' },
        {
          label: unit ? `${label} (${unit})` : label,
          stroke: strokeColor,
          fill: areaFill,
          width: 1.75,
          spanGaps: false,
          points: { show: false },
        },
      ],
    };

    const data: uPlot.AlignedData = [timestamps, values];

    if (plotRef.current) {
      plotRef.current.setData(data);
    } else {
      host.innerHTML = '';
      plotRef.current = new uPlot(opts, data, host);
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || !plotRef.current) return;
      const nextWidth = Math.max(Math.floor(entry.contentRect.width), 180);
      plotRef.current.setSize({ width: nextWidth, height });
    });
    observer.observe(host);

    return () => {
      observer.disconnect();
    };
  }, [compact, hasValidPoint, height, label, strokeColor, timestamps, unit, values]);

  useEffect(() => {
    return () => {
      plotRef.current?.destroy();
      plotRef.current = null;
    };
  }, []);

  if (!hasValidPoint) {
    return (
      <div
        className={`min-w-0 w-full flex items-center justify-center rounded-[8px] border border-outline-nav bg-bg text-11 text-on-surface-muted ${className}`}
        style={{ height }}
      >
        {emptyText}
      </div>
    );
  }

  return (
    <div
      ref={hostRef}
      className={`min-w-0 w-full overflow-hidden aeris-uplot ${className}`}
      style={{ minHeight: height }}
    />
  );
});

export default TrendArea;
