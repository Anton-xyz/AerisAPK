import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { COLORS } from '@/design/tokens';

export interface OverlappingSeriesInput {
  label: string;
  unit?: string;
  color: string;
  timestamps: number[];
  values: Array<number | null>;
  currentValue?: number | null;
}

export interface OverlappingAreaChartProps {
  primary: OverlappingSeriesInput;
  secondary: OverlappingSeriesInput;
  height?: number;
  emptyText?: string;
  className?: string;
}

interface ValidPoint {
  ts: number;
  value: number;
}

interface MappedPoint extends ValidPoint {
  x: number;
  y: number;
}

const PAD_LEFT = 36;
const PAD_RIGHT = 18;
const PAD_TOP = 34;
const PAD_BOTTOM = 24;

function extractValidPoints(
  timestamps: number[],
  values: Array<number | null>,
  fallbackValue?: number | null,
): ValidPoint[] {
  const out: ValidPoint[] = [];
  const len = Math.min(timestamps.length, values.length);
  for (let i = 0; i < len; i++) {
    const ts = timestamps[i];
    const val = values[i];
    if (typeof ts === 'number' && typeof val === 'number' && Number.isFinite(val)) {
      out.push({ ts, value: val });
    }
  }
  if (
    out.length === 0 &&
    typeof fallbackValue === 'number' &&
    Number.isFinite(fallbackValue)
  ) {
    out.push({ ts: Math.floor(Date.now() / 1000), value: fallbackValue });
  } else if (
    out.length > 0 &&
    typeof fallbackValue === 'number' &&
    Number.isFinite(fallbackValue) &&
    out[out.length - 1]?.value !== fallbackValue
  ) {
    out.push({ ts: Math.floor(Date.now() / 1000), value: fallbackValue });
  }
  return out.slice(-40);
}

function buildSmoothPath(
  points: MappedPoint[],
  baselineY: number,
): { line: string; area: string } {
  if (points.length === 0) return { line: '', area: '' };
  const first = points[0];
  if (!first) return { line: '', area: '' };
  if (points.length === 1) {
    return { line: `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`, area: '' };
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

function pickSpacedMilestones(points: MappedPoint[], minPxGap = 68): number[] {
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

export const OverlappingAreaChart = memo(function OverlappingAreaChart({
  primary,
  secondary,
  height = 220,
  emptyText = 'Menunggu data suhu realtime dari perangkat IoT...',
  className = '',
}: OverlappingAreaChartProps) {
  const gradPrimaryId = useId();
  const gradSecondaryId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState<number>(340);
  const [scrubRatio, setScrubRatio] = useState<number | null>(null);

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

  const primaryRaw = useMemo(
    () => extractValidPoints(primary.timestamps, primary.values, primary.currentValue),
    [primary.timestamps, primary.values, primary.currentValue],
  );
  const secondaryRaw = useMemo(
    () => extractValidPoints(secondary.timestamps, secondary.values, secondary.currentValue),
    [secondary.timestamps, secondary.values, secondary.currentValue],
  );

  const svgH = Math.max(180, height);
  const baselineY = svgH - PAD_BOTTOM;

  const { pMapped, sMapped, pPath, sPath, pMilestones, sMilestones, yTicks } = useMemo(() => {
    const allVals = [...primaryRaw.map((p) => p.value), ...secondaryRaw.map((p) => p.value)];
    if (allVals.length === 0) {
      return {
        pMapped: [] as MappedPoint[],
        sMapped: [] as MappedPoint[],
        pPath: { line: '', area: '' },
        sPath: { line: '', area: '' },
        pMilestones: [] as number[],
        sMilestones: [] as number[],
        yTicks: [] as Array<{ y: number; label: string }>,
      };
    }

    const minVal = Math.min(...allVals);
    const maxVal = Math.max(...allVals);
    const rawSpan = maxVal - minVal;
    const pad = Math.max(1.5, rawSpan * 0.28);
    const lo = minVal - pad;
    const hi = maxVal + pad;
    const span = hi - lo || 1;

    const plotW = Math.max(100, width - PAD_LEFT - PAD_RIGHT);
    const plotH = Math.max(60, svgH - PAD_TOP - PAD_BOTTOM);

    const mapSeries = (pts: ValidPoint[]): MappedPoint[] =>
      pts.map((p, idx) => ({
        ...p,
        x:
          pts.length === 1
            ? PAD_LEFT + plotW / 2
            : PAD_LEFT + (idx / (pts.length - 1)) * plotW,
        y: PAD_TOP + (1 - (p.value - lo) / span) * plotH,
      }));

    const pm = mapSeries(primaryRaw);
    const sm = mapSeries(secondaryRaw);
    const minGap = width < 440 ? 72 : 80;

    const mid = (lo + hi) / 2;
    const ticks = [
      { y: PAD_TOP, label: `${hi.toFixed(0)}°` },
      { y: PAD_TOP + plotH / 2, label: `${mid.toFixed(0)}°` },
      { y: baselineY, label: `${lo.toFixed(0)}°` },
    ];

    return {
      pMapped: pm,
      sMapped: sm,
      pPath: buildSmoothPath(pm, baselineY),
      sPath: buildSmoothPath(sm, baselineY),
      pMilestones: pickSpacedMilestones(pm, minGap),
      sMilestones: pickSpacedMilestones(sm, minGap),
      yTicks: ticks,
    };
  }, [primaryRaw, secondaryRaw, width, svgH, baselineY]);

  const hasAnyData = pMapped.length > 0 || sMapped.length > 0;

  const getNearest = (pts: MappedPoint[], ratio: number | null): MappedPoint | null => {
    if (pts.length === 0) return null;
    if (ratio === null) return pts[pts.length - 1] ?? null;
    const idx = Math.max(0, Math.min(pts.length - 1, Math.round(ratio * (pts.length - 1))));
    return pts[idx] ?? null;
  };

  const pActive = getNearest(pMapped, scrubRatio);
  const sActive = getNearest(sMapped, scrubRatio);
  const activeTs = pActive?.ts ?? sActive?.ts ?? null;

  const unitA = primary.unit ?? '°C';
  const unitB = secondary.unit ?? '°C';

  const handlePointer = (clientX: number, rect: DOMRect) => {
    const plotW = Math.max(100, width - PAD_LEFT - PAD_RIGHT);
    const svgX = ((clientX - rect.left) / rect.width) * width;
    const ratio = Math.max(0, Math.min(1, (svgX - PAD_LEFT) / plotW));
    setScrubRatio(ratio);
  };

  return (
    <div ref={containerRef} className={`flex flex-col gap-2.5 w-full min-w-0 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-11">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0"
              style={{ backgroundColor: primary.color }}
              aria-hidden="true"
            />
            <span className="text-on-surface-muted">{primary.label}</span>
            <span className="font-semibold text-on-surface tabular-nums">
              {pActive ? `${pActive.value.toFixed(1)}${unitA}` : '—'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0"
              style={{ backgroundColor: secondary.color }}
              aria-hidden="true"
            />
            <span className="text-on-surface-muted">{secondary.label}</span>
            <span className="font-semibold text-on-surface tabular-nums">
              {sActive ? `${sActive.value.toFixed(1)}${unitB}` : '—'}
            </span>
          </div>
        </div>

        <span className="text-on-surface-muted tabular-nums">
          {activeTs !== null ? formatTimeShort(activeTs) : '—'}
        </span>
      </div>

      {!hasAnyData ? (
        <div
          style={{ height: svgH }}
          className="flex items-center justify-center rounded-card bg-bg px-4 text-center text-12 text-on-surface-muted"
        >
          {emptyText}
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${String(width)} ${String(svgH)}`}
          style={{ width: '100%', height: svgH, fontFamily: 'var(--font-family)' }}
          className="block touch-pan-y select-none overflow-visible"
          role="img"
          aria-label={`Grafik tumpang tindih ${primary.label} dan ${secondary.label}`}
          onPointerMove={(e) => {
            handlePointer(e.clientX, e.currentTarget.getBoundingClientRect());
          }}
          onPointerDown={(e) => {
            handlePointer(e.clientX, e.currentTarget.getBoundingClientRect());
          }}
          onPointerLeave={() => {
            setScrubRatio(null);
          }}
        >
          <defs>
            <linearGradient id={gradPrimaryId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={primary.color} stopOpacity="0.32" />
              <stop offset="100%" stopColor={primary.color} stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id={gradSecondaryId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={secondary.color} stopOpacity="0.26" />
              <stop offset="100%" stopColor={secondary.color} stopOpacity="0.02" />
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
                stroke={idx === yTicks.length - 1 ? COLORS.outlineNav : 'rgba(255,255,255,0.06)'}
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

          {sPath.area ? <path d={sPath.area} fill={`url(#${gradSecondaryId})`} /> : null}
          {sMapped.length >= 2 ? (
            <path
              d={sPath.line}
              fill="none"
              stroke={secondary.color}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {pPath.area ? <path d={pPath.area} fill={`url(#${gradPrimaryId})`} /> : null}
          {pMapped.length >= 2 ? (
            <path
              d={pPath.line}
              fill="none"
              stroke={primary.color}
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {sMilestones.map((idx) => {
            const pt = sMapped[idx];
            if (!pt) return null;
            const badgeW = 42;
            const badgeH = 18;
            const badgeX = Math.max(
              PAD_LEFT,
              Math.min(width - PAD_RIGHT - badgeW, pt.x - badgeW / 2),
            );
            const badgeY = Math.max(2, pt.y - badgeH - 8);
            return (
              <g key={`s-${String(pt.ts)}-${String(idx)}`}>
                <line
                  x1={pt.x}
                  y1={pt.y + 4}
                  x2={pt.x}
                  y2={baselineY}
                  stroke="rgba(255, 255, 255, 0.12)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="3.2"
                  fill={COLORS.surfaceNav}
                  stroke={secondary.color}
                  strokeWidth="2"
                />
                {idx === sMilestones[sMilestones.length - 1] ? (
                  <>
                    <rect
                      x={badgeX}
                      y={badgeY}
                      width={badgeW}
                      height={badgeH}
                      rx="9"
                      fill={COLORS.surfaceNav}
                      stroke={secondary.color}
                      strokeWidth="1"
                    />
                    <text
                      x={badgeX + badgeW / 2}
                      y={badgeY + 12.5}
                      textAnchor="middle"
                      fill={COLORS.onSurface}
                      fontSize="10"
                      fontWeight="600"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      {pt.value.toFixed(1)}°
                    </text>
                  </>
                ) : null}
              </g>
            );
          })}

          {pMilestones.map((idx) => {
            const pt = pMapped[idx];
            if (!pt) return null;
            const badgeW = 44;
            const badgeH = 19;
            const badgeX = Math.max(
              PAD_LEFT,
              Math.min(width - PAD_RIGHT - badgeW, pt.x - badgeW / 2),
            );
            const badgeY = Math.max(2, pt.y - badgeH - 9);
            const pointerX = Math.max(badgeX + 8, Math.min(badgeX + badgeW - 8, pt.x));
            return (
              <g key={`p-${String(pt.ts)}-${String(idx)}`}>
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
                  stroke={primary.color}
                  strokeWidth="2"
                />
                <rect
                  x={badgeX}
                  y={badgeY}
                  width={badgeW}
                  height={badgeH}
                  rx="9.5"
                  fill={COLORS.surfaceNav}
                  stroke={COLORS.outlineNav}
                  strokeWidth="1"
                />
                <polygon
                  points={`${String(pointerX - 3)},${String(badgeY + badgeH)} ${String(pointerX + 3)},${String(badgeY + badgeH)} ${String(pointerX)},${String(badgeY + badgeH + 3.5)}`}
                  fill={COLORS.surfaceNav}
                />
                <text
                  x={badgeX + badgeW / 2}
                  y={badgeY + 13}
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

          {scrubRatio !== null && sActive ? (
            <circle
              cx={sActive.x}
              cy={sActive.y}
              r="4.5"
              fill={secondary.color}
              stroke={COLORS.onSurface}
              strokeWidth="1.5"
            />
          ) : null}
          {scrubRatio !== null && pActive ? (
            <circle
              cx={pActive.x}
              cy={pActive.y}
              r="4.5"
              fill={primary.color}
              stroke={COLORS.onSurface}
              strokeWidth="1.5"
            />
          ) : null}

          {(() => {
            const firstPt = pMapped[0] ?? sMapped[0];
            return firstPt ? (
              <text
                x={PAD_LEFT}
                y={svgH - 5}
                textAnchor="start"
                fill={COLORS.onSurfaceMuted}
                fontSize="10"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {formatTimeShort(firstPt.ts)}
              </text>
            ) : null;
          })()}
          {(() => {
            const lastPt =
              pMapped.length > 1 || sMapped.length > 1
                ? (pMapped[pMapped.length - 1] ?? sMapped[sMapped.length - 1])
                : undefined;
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
      )}
    </div>
  );
});
