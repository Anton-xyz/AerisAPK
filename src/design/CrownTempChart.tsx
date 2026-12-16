import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { COLORS } from '@/design/tokens';

export interface CrownTempChartProps {
  timestamps: number[];
  values: Array<number | null>;
  height?: number;
  className?: string;
}

interface ChartPoint {
  x: number;
  y: number;
  ts: number;
  value: number;
}

const PAD_LEFT = 36;
const PAD_RIGHT = 18;
const PAD_TOP = 34;
const PAD_BOTTOM = 24;

function buildSmoothPath(
  points: ChartPoint[],
  baselineY: number,
): { line: string; area: string } {
  if (points.length === 0) return { line: '', area: '' };
  const first = points[0];
  if (!first) return { line: '', area: '' };
  if (points.length === 1) {
    return {
      line: `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`,
      area: '',
    };
  }

  let line = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  const tension = 0.25;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    if (!p0 || !p1 || !p2 || !p3) continue;

    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = p1.y + (p2.y - p0.y) * tension;
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = p2.y - (p3.y - p1.y) * tension;

    line += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }

  const last = points[points.length - 1];
  if (!last) return { line, area: '' };
  const area = `${line} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;

  return { line, area };
}

function pickSpacedMilestones(points: ChartPoint[], minPxGap = 62): number[] {
  if (points.length === 0) return [];
  if (points.length === 1) return [0];

  const chosen: number[] = [points.length - 1];
  const lastPt = points[points.length - 1];
  if (!lastPt) return [];
  let lastX = lastPt.x;

  for (let i = points.length - 2; i >= 0; i--) {
    const pt = points[i];
    if (pt && lastX - pt.x >= minPxGap) {
      chosen.push(i);
      lastX = pt.x;
    }
  }

  return chosen.sort((a, b) => a - b);
}

function formatTimeShort(tsSec: number): string {
  const d = new Date(tsSec * 1000);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export const CrownTempChart = memo(function CrownTempChart({
  timestamps,
  values,
  height = 230,
  className = '',
}: CrownTempChartProps) {
  const gradId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState<number>(340);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const next = Math.max(260, Math.floor(el.clientWidth));
      setWidth(next);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, []);

  const validRaw = useMemo(() => {
    const out: Array<{ ts: number; value: number }> = [];
    const len = Math.min(timestamps.length, values.length);
    for (let i = 0; i < len; i++) {
      const ts = timestamps[i];
      const val = values[i];
      if (typeof ts === 'number' && typeof val === 'number' && Number.isFinite(val)) {
        out.push({ ts, value: val });
      }
    }
    return out;
  }, [timestamps, values]);

  const svgH = Math.max(180, height);
  const baselineY = svgH - PAD_BOTTOM;

  const { points, linePath, areaPath, milestones, yTicks } = useMemo(() => {
    if (validRaw.length === 0) {
      return {
        points: [] as ChartPoint[],
        linePath: '',
        areaPath: '',
        milestones: [] as number[],
        yTicks: [] as Array<{ y: number; label: string }>,
      };
    }

    const vals = validRaw.map((p) => p.value);
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const rawSpan = maxVal - minVal;
    const pad = Math.max(1.2, rawSpan * 0.3);
    const lo = minVal - pad;
    const hi = maxVal + pad;
    const span = hi - lo || 1;

    const plotW = Math.max(100, width - PAD_LEFT - PAD_RIGHT);
    const plotH = Math.max(60, svgH - PAD_TOP - PAD_BOTTOM);

    const mapped: ChartPoint[] = validRaw.map((p, idx) => {
      const x =
        validRaw.length === 1
          ? PAD_LEFT + plotW / 2
          : PAD_LEFT + (idx / (validRaw.length - 1)) * plotW;
      const y = PAD_TOP + (1 - (p.value - lo) / span) * plotH;
      return { x, y, ts: p.ts, value: p.value };
    });

    const { line, area } = buildSmoothPath(mapped, baselineY);
    const minGap = width < 440 ? 68 : 76;
    const picked = pickSpacedMilestones(mapped, minGap);

    const mid = (lo + hi) / 2;
    const ticks = [
      { y: PAD_TOP, label: `${hi.toFixed(1)}°` },
      { y: PAD_TOP + plotH / 2, label: `${mid.toFixed(1)}°` },
      { y: baselineY, label: `${lo.toFixed(1)}°` },
    ];

    return { points: mapped, linePath: line, areaPath: area, milestones: picked, yTicks: ticks };
  }, [validRaw, width, svgH, baselineY]);

  const inspected =
    activeIndex !== null && points[activeIndex]
      ? points[activeIndex]
      : points[points.length - 1];

  const handlePointer = (clientX: number, rect: DOMRect) => {
    if (points.length === 0) return;
    const relX = ((clientX - rect.left) / rect.width) * width;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      if (!pt) continue;
      const dist = Math.abs(pt.x - relX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    setActiveIndex(bestIdx);
  };

  return (
    <div ref={containerRef} className={`flex flex-col gap-2 w-full min-w-0 ${className}`}>
      {points.length === 0 || !inspected ? (
        <div
          style={{ height: svgH }}
          className="flex items-center justify-center rounded-card bg-bg px-4 text-center text-12 text-on-surface-muted"
        >
          Menunggu data suhu udara sekitar dari alat...
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between text-11 text-on-surface-muted tabular-nums">
            <span>
              {activeIndex !== null ? 'Titik dipilih' : 'Terbaru'}:{' '}
              <strong className="font-semibold text-on-surface">
                {inspected.value.toFixed(1)} °C
              </strong>
            </span>
            <span>{formatTimeShort(inspected.ts)}</span>
          </div>

          <svg
            viewBox={`0 0 ${String(width)} ${String(svgH)}`}
            style={{ width: '100%', height: svgH, fontFamily: 'var(--font-family)' }}
            className="block touch-pan-y select-none overflow-visible"
            role="img"
            aria-label="Grafik realtime suhu DHT22 di crown"
            onPointerMove={(e) => {
              handlePointer(e.clientX, e.currentTarget.getBoundingClientRect());
            }}
            onPointerDown={(e) => {
              handlePointer(e.clientX, e.currentTarget.getBoundingClientRect());
            }}
            onPointerLeave={() => {
              setActiveIndex(null);
            }}
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={COLORS.brandPurple} stopOpacity="0.24" />
                <stop offset="65%" stopColor={COLORS.brandBlue} stopOpacity="0.08" />
                <stop offset="100%" stopColor={COLORS.background} stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Horizontal reference grid & Y labels */}
            {yTicks.map((t, idx) => (
              <g key={idx}>
                <line
                  x1={PAD_LEFT}
                  y1={t.y}
                  x2={width - PAD_RIGHT}
                  y2={t.y}
                  stroke={idx === yTicks.length - 1 ? COLORS.outlineNav : '#1E202B'}
                  strokeWidth="1"
                  strokeDasharray={idx === yTicks.length - 1 ? undefined : '3 3'}
                />
                <text
                  x={PAD_LEFT - 6}
                  y={t.y + 3}
                  textAnchor="end"
                  fill={COLORS.onSurfaceMuted}
                  fontSize="10"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {t.label}
                </text>
              </g>
            ))}

            {areaPath ? <path d={areaPath} fill={`url(#${gradId})`} /> : null}

            {points.length >= 2 ? (
              <path
                d={linePath}
                fill="none"
                stroke={COLORS.brandPurple}
                strokeWidth="2.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}

            {milestones.map((idx) => {
              const pt = points[idx];
              if (!pt) return null;
              const badgeW = 46;
              const badgeH = 20;
              const badgeX = Math.max(
                PAD_LEFT,
                Math.min(width - PAD_RIGHT - badgeW, pt.x - badgeW / 2),
              );
              const badgeY = Math.max(2, pt.y - badgeH - 10);
              const pointerX = Math.max(badgeX + 8, Math.min(badgeX + badgeW - 8, pt.x));

              return (
                <g key={`${String(pt.ts)}-${String(idx)}`}>
                  <line
                    x1={pt.x}
                    y1={pt.y + 4}
                    x2={pt.x}
                    y2={baselineY}
                    stroke="rgba(255, 255, 255, 0.20)"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="3.5"
                    fill={COLORS.surfaceNav}
                    stroke={COLORS.brandPurple}
                    strokeWidth="2"
                  />
                  <rect
                    x={badgeX}
                    y={badgeY}
                    width={badgeW}
                    height={badgeH}
                    rx="10"
                    fill={COLORS.surfaceNav}
                    stroke={COLORS.outlineNav}
                    strokeWidth="1"
                  />
                  <polygon
                    points={`${String(pointerX - 3)},${String(badgeY + badgeH)} ${String(pointerX + 3)},${String(badgeY + badgeH)} ${String(pointerX)},${String(badgeY + badgeH + 4)}`}
                    fill={COLORS.surfaceNav}
                  />
                  <text
                    x={badgeX + badgeW / 2}
                    y={badgeY + 13.5}
                    textAnchor="middle"
                    fill={COLORS.onSurface}
                    fontSize="10"
                    fontWeight="600"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {pt.value.toFixed(1)}°
                  </text>
                </g>
              );
            })}

            {(() => {
              const activePt = activeIndex !== null ? points[activeIndex] : undefined;
              return activePt ? (
                <circle
                  cx={activePt.x}
                  cy={activePt.y}
                  r="5"
                  fill={COLORS.info}
                  stroke={COLORS.onSurface}
                  strokeWidth="1.5"
                />
              ) : null;
            })()}

            <text
              x={PAD_LEFT}
              y={svgH - 5}
              textAnchor="start"
              fill={COLORS.onSurfaceMuted}
              fontSize="10"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {points[0] ? formatTimeShort(points[0].ts) : ''}
            </text>
            {(() => {
              const lastPt = points.length > 1 ? points[points.length - 1] : undefined;
              return lastPt ? (
                <text
                  x={width - PAD_RIGHT}
                  y={svgH - 5}
                  textAnchor="end"
                  fill={COLORS.onSurfaceMuted}
                  fontSize="10"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {formatTimeShort(lastPt.ts)}
                </text>
              ) : null;
            })()}
          </svg>
        </>
      )}
    </div>
  );
});
