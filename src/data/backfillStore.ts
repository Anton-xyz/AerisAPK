import { create } from 'zustand';
import { parseBackfillData } from '@/data/schema';

export const BACKFILL_SYNC_TIMEOUT_MS = 15_000;
export const BACKFILL_COMPLETED_DISPLAY_MS = 10_000;
export const BACKFILL_RECONNECT_WAIT_MS = 20_000;

export type BackfillStatus = 'idle' | 'syncing';

export interface BackfillStoreState {
  receivedCount: number;
  syncCount: number;
  unknownTsCount: number;
  lastReceivedAt: number | null;
  oldestTs: string | null;
  newestTs: string | null;
  lastSeq: number | null;
  status: BackfillStatus;
  completedAt: number | null;
  awaitingBackfillUntil: number | null;

  ingestBackfill: (raw: unknown, nowMs?: number) => boolean;
  notifyDeviceReconnected: (nowMs?: number) => void;
  evaluateTimers: (nowMs?: number) => void;
  resetSession: () => void;
}

let syncTimer: ReturnType<typeof setTimeout> | null = null;
let completedTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

function clearAllTimers(): void {
  if (syncTimer !== null) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (completedTimer !== null) {
    clearTimeout(completedTimer);
    completedTimer = null;
  }
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function scheduleSyncTimeout(): void {
  if (syncTimer !== null) {
    clearTimeout(syncTimer);
  }
  syncTimer = setTimeout(() => {
    syncTimer = null;
    useBackfillStore.getState().evaluateTimers(Date.now());
  }, BACKFILL_SYNC_TIMEOUT_MS);
}

function scheduleCompletedTimeout(): void {
  if (completedTimer !== null) {
    clearTimeout(completedTimer);
  }
  completedTimer = setTimeout(() => {
    completedTimer = null;
    useBackfillStore.getState().evaluateTimers(Date.now());
  }, BACKFILL_COMPLETED_DISPLAY_MS);
}

function scheduleReconnectTimeout(): void {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
  }
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    useBackfillStore.getState().evaluateTimers(Date.now());
  }, BACKFILL_RECONNECT_WAIT_MS);
}

function pickOlderIso(current: string | null, candidate: string): string {
  if (!current) return candidate;
  return Date.parse(candidate) < Date.parse(current) ? candidate : current;
}

function pickNewerIso(current: string | null, candidate: string): string {
  if (!current) return candidate;
  return Date.parse(candidate) > Date.parse(current) ? candidate : current;
}

export const useBackfillStore = create<BackfillStoreState>((set, get) => ({
  receivedCount: 0,
  syncCount: 0,
  unknownTsCount: 0,
  lastReceivedAt: null,
  oldestTs: null,
  newestTs: null,
  lastSeq: null,
  status: 'idle',
  completedAt: null,
  awaitingBackfillUntil: null,

  ingestBackfill: (raw, nowMs = Date.now()) => {
    const parsed = parseBackfillData(raw);
    if (!parsed.ok) {
      return false;
    }

    const data = parsed.data;
    const prev = get();
    const startingNewBurst = prev.status !== 'syncing';

    const nextOldest =
      data.ts !== null
        ? pickOlderIso(startingNewBurst ? null : prev.oldestTs, data.ts)
        : startingNewBurst
          ? null
          : prev.oldestTs;
    const nextNewest =
      data.ts !== null
        ? pickNewerIso(startingNewBurst ? null : prev.newestTs, data.ts)
        : startingNewBurst
          ? null
          : prev.newestTs;

    set({
      receivedCount: prev.receivedCount + 1,
      syncCount: startingNewBurst ? 1 : prev.syncCount + 1,
      unknownTsCount:
        (startingNewBurst ? 0 : prev.unknownTsCount) + (data.ts === null ? 1 : 0),
      lastReceivedAt: nowMs,
      oldestTs: nextOldest,
      newestTs: nextNewest,
      lastSeq: data.seq,
      status: 'syncing',
      completedAt: null,
      awaitingBackfillUntil: null,
    });

    if (completedTimer !== null) {
      clearTimeout(completedTimer);
      completedTimer = null;
    }
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    scheduleSyncTimeout();
    return true;
  },

  notifyDeviceReconnected: (nowMs = Date.now()) => {
    const prev = get();
    if (prev.status === 'syncing') {
      return;
    }
    set({
      awaitingBackfillUntil: nowMs + BACKFILL_RECONNECT_WAIT_MS,
    });
    scheduleReconnectTimeout();
  },

  evaluateTimers: (nowMs = Date.now()) => {
    const state = get();
    let changed = false;
    const patch: Partial<BackfillStoreState> = {};

    if (
      state.status === 'syncing' &&
      state.lastReceivedAt !== null &&
      nowMs - state.lastReceivedAt >= BACKFILL_SYNC_TIMEOUT_MS
    ) {
      patch.status = 'idle';
      patch.completedAt = nowMs;
      changed = true;
      scheduleCompletedTimeout();
    }

    const effectiveCompletedAt = patch.completedAt ?? state.completedAt;
    if (
      effectiveCompletedAt !== null &&
      nowMs - effectiveCompletedAt >= BACKFILL_COMPLETED_DISPLAY_MS
    ) {
      patch.completedAt = null;
      changed = true;
    }

    if (
      state.awaitingBackfillUntil !== null &&
      nowMs >= state.awaitingBackfillUntil
    ) {
      patch.awaitingBackfillUntil = null;
      changed = true;
    }

    if (changed) {
      set(patch);
    }
  },

  resetSession: () => {
    clearAllTimers();
    set({
      receivedCount: 0,
      syncCount: 0,
      unknownTsCount: 0,
      lastReceivedAt: null,
      oldestTs: null,
      newestTs: null,
      lastSeq: null,
      status: 'idle',
      completedAt: null,
      awaitingBackfillUntil: null,
    });
  },
}));
