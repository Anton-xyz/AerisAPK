import { useEffect, useRef } from 'react';
import uPlot from 'uplot';
import { COLORS } from '@/design/tokens';

export interface SparklineProps {
  timestamps: number[];
  values: Array<number | null>;
  color?: string;
  height?: number;
  className?: string;
}

export function Sparkline({
  timestamps,
  values,
  color = COLORS.violet300,
  height = 44,
  className = '',
}: SparklineProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (timestamps.length < 2) {
      plotRef.current?.destroy();
      plotRef.current = null;
      return;
    }

    const width = Math.max(host.clientWidth, 120);
    const opts: uPlot.Options = {
      width,
      height,
      cursor: { show: false },
      legend: { show: false },
      scales: {
        x: { time: false },
      },
      axes: [{ show: false }, { show: false }],
      series: [
        {},
        {
          stroke: color,
          width: 1.5,
          spanGaps: false,
          points: { show: false },
        },
      ],
    };

    const data: uPlot.AlignedData = [timestamps, values];
    plotRef.current?.destroy();
    const plot = new uPlot(opts, data, host);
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
  }, [timestamps, values, color, height]);

  if (timestamps.length < 2) {
    return (
      <div
        style={{ height: `${String(height)}px` }}
        className={`flex items-center justify-center rounded-sm border border-line bg-ink-950 font-mono text-11 text-text-lo ${className}`}
      >
        —
      </div>
    );
  }

  return <div ref={hostRef} className={`w-full overflow-hidden ${className}`} />;
}
