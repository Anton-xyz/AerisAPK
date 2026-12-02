export const MAX_RING_BUFFER_POINTS = 600;

export interface SeriesRingBuffer {
  timestamps: number[];
  values: Array<number | null>;
  lastSeq: number | null;
  lastTsMs: number | null;
}

export function createRingBuffer(): SeriesRingBuffer {
  return {
    timestamps: [],
    values: [],
    lastSeq: null,
    lastTsMs: null,
  };
}

export function appendToRingBuffer(
  buf: SeriesRingBuffer,
  tsIso: string,
  value: number | null,
  seq?: number,
  maxPoints = MAX_RING_BUFFER_POINTS,
): SeriesRingBuffer {
  const tsMs = Date.parse(tsIso);
  if (Number.isNaN(tsMs)) {
    return buf;
  }

  // Abaikan sampel duplikat; tetap terima jika perangkat restart (tsMs lebih baru walau seq reset)
  if (seq !== undefined && buf.lastSeq !== null) {
    const isNewerTime = buf.lastTsMs !== null && tsMs > buf.lastTsMs;
    if (seq === buf.lastSeq && !isNewerTime) {
      return buf;
    }
    if (seq < buf.lastSeq && !isNewerTime) {
      return buf;
    }
  } else if (buf.lastTsMs !== null && tsMs <= buf.lastTsMs) {
    return buf;
  }

  const tsSec = Math.floor(tsMs / 1000);
  const nextTimestamps = [...buf.timestamps, tsSec];
  const nextValues = [...buf.values, value];

  if (nextTimestamps.length > maxPoints) {
    nextTimestamps.splice(0, nextTimestamps.length - maxPoints);
    nextValues.splice(0, nextValues.length - maxPoints);
  }

  return {
    timestamps: nextTimestamps,
    values: nextValues,
    lastSeq: seq ?? buf.lastSeq,
    lastTsMs: tsMs,
  };
}
