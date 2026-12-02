import { memo, useEffect, useRef } from 'react';
import uPlot from 'uplot';
import { COLORS } from '@/design/tokens';

export interface MiniBarsProps {
  timestamps: number[];
  values: Array<number | null>;
  label: string;
  unit?: string;
  height?: number;
  emptyText?: string;
  className?: string;
}

export const MiniBars = memo(function MiniBars({
  timestamps,
  values,
  label,
  unit,
  height = 130,
  emptyText = 'Belum ada ringkasan per jam',
  className = '',
}: MiniBarsProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);

  const hasValidPoint =
    timestamps.length >= 1 && values.some((v) => typeof v === 'number' && Number.isFinite(v));

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    if (!hasValidPoint) {
      plotRef.current?.destroy();
      plotRef.current = null;
      return;
    }

    const width = Math.max(host.clientWidth, 180);
    const barsPath = uPlot.paths.bars?.({ size: [0.6, 24] });

    const opts: uPlot.Options = {
      width,
      height,
      padding: [8, 8, 4, 0],
      legend: { show: false },
      cursor: {
        show: true,
        drag: { x: false, y: false },
      },
      scales: {
        x: { time: true },
        y: { auto: true },
      },
      axes: [
        {
          stroke: COLORS.textLo,
          grid: { show: false },
          ticks: { stroke: COLORS.line, width: 1 },
          font: '11px "Poppins", sans-serif',
        },
        {
          stroke: COLORS.textLo,
          size: 46,
          grid: { stroke: 'rgba(34, 34, 46, 0.45)', width: 1 },
          ticks: { stroke: COLORS.line, width: 1 },
          font: '11px "Poppins", sans-serif',
        },
      ],
      series: [
        { label: 'Jam' },
        {
          label: unit ? `${label} (${unit})` : label,
          stroke: COLORS.violet300,
          fill: COLORS.violet500,
          width: 1,
          paths: barsPath,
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
  }, [hasValidPoint, height, label, timestamps, unit, values]);

  useEffect(() => {
    return () => {
      plotRef.current?.destroy();
      plotRef.current = null;
    };
  }, []);

  if (!hasValidPoint) {
    return (
      <div
        className={`flex items-center justify-center rounded border border-line bg-ink-950 text-11 font-mono text-text-lo ${className}`}
        style={{ height }}
      >
        {emptyText}
      </div>
    );
  }

  return (
    <div
      ref={hostRef}
      className={`w-full overflow-hidden aeris-uplot ${className}`}
      style={{ minHeight: height }}
    />
  );
});
