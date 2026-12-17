import { useSyncExternalStore } from 'react';
import { FRESHNESS_THRESHOLDS_MS } from '@/design/tokens';
import type { FreshnessState } from '@/design';
import type { SensorStatus } from '@/data/schema';

// External 1-second clock so only components subscribing to useNowMs() re-render
let currentNowMs = Date.now();
let timerId: number | null = null;
let clockPaused = false;
const listeners = new Set<() => void>();

function notify(): void {
  currentNowMs = Date.now();
  for (const listener of listeners) {
    listener();
  }
}

function ensureTimer(): void {
  if (clockPaused || timerId !== null || listeners.size === 0) {
    return;
  }
  timerId = window.setInterval(notify, 1000);
}

function stopTimer(): void {
  if (timerId !== null) {
    window.clearInterval(timerId);
    timerId = null;
  }
}

export function setFreshnessClockPaused(paused: boolean): void {
  clockPaused = paused;
  if (paused) {
    stopTimer();
  } else {
    currentNowMs = Date.now();
    for (const listener of listeners) {
      listener();
    }
    ensureTimer();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  ensureTimer();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopTimer();
    }
  };
}

function getSnapshot(): number {
  return currentNowMs;
}

export function useNowMs(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export interface FreshnessEvaluation {
  state: FreshnessState;
  ageMs: number | null;
  ageLabel: string | undefined;
}

export function formatAgeLabel(ageMs: number): string {
  const sec = Math.max(0, Math.floor(ageMs / 1000));
  if (sec < 60) {
    return `${String(sec)} dtk lalu`;
  }
  const min = Math.floor(sec / 60);
  if (min < 60) {
    return `${String(min)} mnt lalu`;
  }
  const hrs = Math.floor(min / 60);
  return `${String(hrs)} jam lalu`;
}

export function evaluateFreshness(params: {
  tsIso: string | null;
  receivedAtMs?: number | null;
  nowMs: number;
  deviceOnline: boolean | null;
  sensorStatus?: SensorStatus;
  invalidPayload?: boolean;
}): FreshnessEvaluation {
  const { tsIso, receivedAtMs = null, nowMs, deviceOnline, sensorStatus, invalidPayload } = params;

  if (sensorStatus === 'not_installed') {
    return { state: 'not_installed', ageMs: null, ageLabel: undefined };
  }

  if (invalidPayload || sensorStatus === 'invalid' || sensorStatus === 'disconnected') {
    return { state: 'offline', ageMs: null, ageLabel: undefined };
  }

  // Hitung umur data menggunakan waktu terima lokal (receivedAtMs) terlebih dahulu
  // agar clock skew NTP antara ESP32-S3 dan perangkat user tidak membuat data live terbaca offline.
  let ageMs: number | null = null;
  if (typeof receivedAtMs === 'number' && Number.isFinite(receivedAtMs)) {
    ageMs = Math.max(0, nowMs - receivedAtMs);
  } else if (tsIso) {
    const parsedMs = Date.parse(tsIso);
    if (!Number.isNaN(parsedMs)) {
      ageMs = Math.max(0, nowMs - parsedMs);
    }
  }

  if (ageMs === null) {
    return { state: 'offline', ageMs: null, ageLabel: undefined };
  }

  // Jika status koneksi eksplisit false dan tidak ada paket baru dalam batas stale, anggap offline
  if (deviceOnline === false && ageMs > FRESHNESS_THRESHOLDS_MS.staleMaxMs) {
    return { state: 'offline', ageMs: null, ageLabel: undefined };
  }

  const ageLabel = formatAgeLabel(ageMs);

  if (ageMs < FRESHNESS_THRESHOLDS_MS.freshMaxMs) {
    return { state: 'fresh', ageMs, ageLabel };
  }
  if (ageMs <= FRESHNESS_THRESHOLDS_MS.staleMaxMs) {
    return { state: 'stale', ageMs, ageLabel };
  }
  return { state: 'offline', ageMs, ageLabel };
}

export interface DeviceStatusEvaluation {
  online: boolean;
  freshness: 'fresh' | 'stale' | 'offline';
  ageLabel: string | undefined;
}

export function evaluateDeviceStatus(params: {
  connectionOnline: boolean | null;
  lastUpdateIso: string | null;
  fallbackTsIso?: string | null;
  receivedAtMs?: number | null;
  nowMs: number;
}): DeviceStatusEvaluation {
  const {
    connectionOnline,
    lastUpdateIso,
    fallbackTsIso = null,
    receivedAtMs = null,
    nowMs,
  } = params;

  // Prioritaskan waktu terima lokal (receivedAtMs) agar clock skew NTP tidak menandai online sebagai offline
  let ageMs: number | null = null;
  if (typeof receivedAtMs === 'number' && Number.isFinite(receivedAtMs)) {
    ageMs = Math.max(0, nowMs - receivedAtMs);
  } else {
    const tsIso = lastUpdateIso ?? fallbackTsIso;
    if (tsIso) {
      const parsedMs = Date.parse(tsIso);
      if (!Number.isNaN(parsedMs)) {
        ageMs = Math.max(0, nowMs - parsedMs);
      }
    }
  }

  if (ageMs === null) {
    if (connectionOnline === true) {
      return { online: true, freshness: 'stale', ageLabel: undefined };
    }
    return { online: false, freshness: 'offline', ageLabel: undefined };
  }

  const ageLabel = formatAgeLabel(ageMs);

  // Perangkat dianggap Online jika ada pesan telemetri/status live baru dalam jendela staleMaxMs
  if (ageMs < FRESHNESS_THRESHOLDS_MS.freshMaxMs) {
    return { online: true, freshness: 'fresh', ageLabel };
  }
  if (ageMs <= FRESHNESS_THRESHOLDS_MS.staleMaxMs) {
    return { online: true, freshness: 'stale', ageLabel };
  }
  return { online: false, freshness: 'offline', ageLabel };
}
