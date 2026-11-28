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
  nowMs: number;
  deviceOnline: boolean | null;
  sensorStatus?: SensorStatus;
  invalidPayload?: boolean;
}): FreshnessEvaluation {
  const { tsIso, nowMs, deviceOnline, sensorStatus, invalidPayload } = params;

  if (sensorStatus === 'not_installed') {
    return { state: 'not_installed', ageMs: null, ageLabel: undefined };
  }

  if (invalidPayload || sensorStatus === 'invalid' || sensorStatus === 'disconnected') {
    return { state: 'offline', ageMs: null, ageLabel: undefined };
  }

  if (deviceOnline === false) {
    return { state: 'offline', ageMs: null, ageLabel: undefined };
  }

  if (!tsIso) {
    return { state: 'offline', ageMs: null, ageLabel: undefined };
  }

  const parsedMs = Date.parse(tsIso);
  if (Number.isNaN(parsedMs)) {
    return { state: 'offline', ageMs: null, ageLabel: undefined };
  }

  const ageMs = Math.max(0, nowMs - parsedMs);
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
  nowMs: number;
}): DeviceStatusEvaluation {
  const { connectionOnline, lastUpdateIso, fallbackTsIso = null, nowMs } = params;
  if (connectionOnline !== true) {
    return { online: false, freshness: 'offline', ageLabel: undefined };
  }

  const tsIso = lastUpdateIso ?? fallbackTsIso;
  if (!tsIso) {
    return { online: false, freshness: 'offline', ageLabel: undefined };
  }

  const parsedMs = Date.parse(tsIso);
  if (Number.isNaN(parsedMs)) {
    return { online: false, freshness: 'offline', ageLabel: undefined };
  }

  const ageMs = Math.max(0, nowMs - parsedMs);
  const ageLabel = formatAgeLabel(ageMs);

  if (ageMs < FRESHNESS_THRESHOLDS_MS.freshMaxMs) {
    return { online: true, freshness: 'fresh', ageLabel };
  }
  if (ageMs <= FRESHNESS_THRESHOLDS_MS.staleMaxMs) {
    return { online: true, freshness: 'stale', ageLabel };
  }
  return { online: false, freshness: 'offline', ageLabel };
}
