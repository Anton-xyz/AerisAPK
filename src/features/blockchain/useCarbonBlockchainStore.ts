import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { useAuthStore } from '@/data/authStore';
import { getLazyFirestore } from '@/data/firebase';
import { evaluateDeviceStatus } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';

export const GENESIS_HASH = '0'.repeat(64);
const HEX_64_PATTERN = /^[0-9a-f]{64}$/;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function sha256Hex(message: string): string {
  const data = new TextEncoder().encode(message);
  const len = data.length;
  const bitLenHi = Math.floor((len * 8) / 0x100000000);
  const bitLenLo = (len * 8) >>> 0;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[len] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const w15 = w[i - 15] ?? 0;
      const w2 = w[i - 2] ?? 0;
      const s0 = rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3);
      const s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10);
      w[i] = ((w[i - 16] ?? 0) + s0 + (w[i - 7] ?? 0) + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + (SHA256_K[i] ?? 0) + (w[i] ?? 0)) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const words = [h0, h1, h2, h3, h4, h5, h6, h7];
  return words.map((word) => word.toString(16).padStart(8, '0')).join('');
}

export interface BlockchainBlock {
  blockNumber: number;
  ts: string;
  co2Ppm: number;
  tempC: number | null;
  gramsCo2: number;
  actEarned: number;
  previousHash: string;
  hash: string;
}

export interface StoredBlockchainState {
  blocks: BlockchainBlock[];
  lastProcessedTs: string | null;
}

export interface BlockchainIntegrityResult {
  readonly isValid: boolean;
  readonly verifiedCount: number;
  readonly corruptedBlockNumber: number | null;
  readonly reason?: string;
}

const STORAGE_PREFIX = 'aeris-carbon-blockchain-v3:';
export const MAX_BLOCKS = 50;
export const AUTO_RECORD_INTERVAL_MS = 60_000;

export function safeNumber(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

export function estimateGramsFromPpm(co2Ppm: number): number {
  const safePpm = Math.max(0, Math.min(safeNumber(co2Ppm, 0), 5000));
  return Number(((safePpm / 400) * 1.42).toFixed(2));
}

export function gramsToAct(grams: number): number {
  return Number((safeNumber(grams, 0) / 1000).toFixed(4));
}

export function buildBlockCanonicalInput(
  deviceId: string,
  block: Omit<BlockchainBlock, 'hash'>,
): string {
  const cleanId = deviceId.trim() || 'default';
  const tempStr =
    block.tempC !== null && Number.isFinite(block.tempC) ? block.tempC.toFixed(2) : 'null';
  return `${cleanId}|${String(block.blockNumber)}|${block.ts}|${block.co2Ppm.toFixed(2)}|${tempStr}|${block.gramsCo2.toFixed(2)}|${block.actEarned.toFixed(4)}|${block.previousHash}`;
}

export function computeBlockHash(
  deviceId: string,
  block: Omit<BlockchainBlock, 'hash'>,
): string {
  return sha256Hex(buildBlockCanonicalInput(deviceId, block));
}

export function createNextBlock(params: {
  deviceId: string;
  previousBlock: BlockchainBlock | undefined;
  ts: string;
  co2Ppm: number;
  tempC: number | null;
  gramsCo2: number;
  actEarned: number;
}): BlockchainBlock {
  const blockNumber = params.previousBlock ? params.previousBlock.blockNumber + 1 : 1;
  const previousHash = params.previousBlock ? params.previousBlock.hash : GENESIS_HASH;
  const baseBlock: Omit<BlockchainBlock, 'hash'> = {
    blockNumber,
    ts: params.ts,
    co2Ppm: params.co2Ppm,
    tempC: params.tempC,
    gramsCo2: params.gramsCo2,
    actEarned: params.actEarned,
    previousHash,
  };
  return {
    ...baseBlock,
    hash: computeBlockHash(params.deviceId, baseBlock),
  };
}

export function verifyBlockchainIntegrity(
  deviceId: string,
  blocks: readonly BlockchainBlock[],
): BlockchainIntegrityResult {
  if (blocks.length === 0) {
    return {
      isValid: true,
      verifiedCount: 0,
      corruptedBlockNumber: null,
    };
  }

  const ordered = [...blocks].sort((a, b) => a.blockNumber - b.blockNumber);

  for (let i = 0; i < ordered.length; i++) {
    const block = ordered[i];
    if (!block) continue;

    if (i > 0) {
      const prev = ordered[i - 1];
      if (!prev) continue;

      if (block.blockNumber <= prev.blockNumber) {
        return {
          isValid: false,
          verifiedCount: i,
          corruptedBlockNumber: block.blockNumber,
          reason: `Urutan nomor blok tidak monotonik pada Blok #${String(block.blockNumber)}.`,
        };
      }

      const prevMs = Date.parse(prev.ts);
      const curMs = Date.parse(block.ts);
      if (Number.isNaN(curMs) || (!Number.isNaN(prevMs) && curMs < prevMs)) {
        return {
          isValid: false,
          verifiedCount: i,
          corruptedBlockNumber: block.blockNumber,
          reason: `Stempel waktu tidak valid atau mundur pada Blok #${String(block.blockNumber)}.`,
        };
      }

      if (block.previousHash !== prev.hash) {
        return {
          isValid: false,
          verifiedCount: i,
          corruptedBlockNumber: block.blockNumber,
          reason: `Rantai previousHash terputus pada Blok #${String(block.blockNumber)}.`,
        };
      }
    } else if (block.blockNumber === 1) {
      if (block.previousHash !== GENESIS_HASH) {
        return {
          isValid: false,
          verifiedCount: 0,
          corruptedBlockNumber: block.blockNumber,
          reason: 'Hash genesis pada Blok #1 tidak sesuai.',
        };
      }
    } else if (!HEX_64_PATTERN.test(block.previousHash)) {
      return {
        isValid: false,
        verifiedCount: 0,
        corruptedBlockNumber: block.blockNumber,
        reason: `Format previousHash tidak valid pada Blok #${String(block.blockNumber)}.`,
      };
    }

    const expectedHash = computeBlockHash(deviceId, block);
    if (block.hash !== expectedHash) {
      return {
        isValid: false,
        verifiedCount: i,
        corruptedBlockNumber: block.blockNumber,
        reason: `Hash SHA-256 tidak cocok pada Blok #${String(block.blockNumber)}.`,
      };
    }
  }

  return {
    isValid: true,
    verifiedCount: ordered.length,
    corruptedBlockNumber: null,
  };
}

function buildStorageKey(deviceId: string): string {
  return `${STORAGE_PREFIX}${deviceId}`;
}

export function sanitizeBlocks(raw: unknown, deviceId = ''): BlockchainBlock[] {
  if (!Array.isArray(raw)) return [];

  const validRaw = (raw as Partial<BlockchainBlock>[]).filter(
    (b) =>
      typeof b.blockNumber === 'number' &&
      Number.isFinite(b.blockNumber) &&
      typeof b.ts === 'string' &&
      typeof b.co2Ppm === 'number' &&
      Number.isFinite(b.co2Ppm) &&
      b.co2Ppm > 0,
  );

  const ascending = [...validRaw].sort(
    (a, b) => (a.blockNumber as number) - (b.blockNumber as number),
  );

  const migrated: BlockchainBlock[] = [];
  for (let i = 0; i < ascending.length; i++) {
    const b = ascending[i];
    if (!b) continue;
    const blockNumber = b.blockNumber as number;
    const ts = b.ts as string;
    const co2Ppm = b.co2Ppm as number;
    const tempC = typeof b.tempC === 'number' && Number.isFinite(b.tempC) ? b.tempC : null;
    const gramsCo2 =
      typeof b.gramsCo2 === 'number' && Number.isFinite(b.gramsCo2)
        ? b.gramsCo2
        : estimateGramsFromPpm(co2Ppm);
    const actEarned =
      typeof b.actEarned === 'number' && Number.isFinite(b.actEarned)
        ? b.actEarned
        : gramsToAct(gramsCo2);

    const rawPrev = typeof b.previousHash === 'string' ? b.previousHash.toLowerCase() : '';
    const rawHash = typeof b.hash === 'string' ? b.hash.toLowerCase() : '';
    const hasStoredChain = HEX_64_PATTERN.test(rawPrev) && HEX_64_PATTERN.test(rawHash);

    if (hasStoredChain) {
      migrated.push({
        blockNumber,
        ts,
        co2Ppm,
        tempC,
        gramsCo2,
        actEarned,
        previousHash: rawPrev,
        hash: rawHash,
      });
    } else {
      const prevMigrated = migrated[i - 1];
      const previousHash = prevMigrated ? prevMigrated.hash : GENESIS_HASH;
      const base: Omit<BlockchainBlock, 'hash'> = {
        blockNumber,
        ts,
        co2Ppm,
        tempC,
        gramsCo2,
        actEarned,
        previousHash,
      };
      migrated.push({
        ...base,
        hash: computeBlockHash(deviceId, base),
      });
    }
  }

  return migrated.reverse().slice(0, MAX_BLOCKS);
}

function saveLocalState(deviceId: string, state: StoredBlockchainState, uid: string | null): void {
  if (typeof window === 'undefined' || !deviceId || !uid) return;
  try {
    window.localStorage.setItem(buildStorageKey(deviceId), JSON.stringify(state));
  } catch {
    // Abaikan jika storage penuh atau diblokir mode privat
  }
}

function loadLocalState(deviceId: string, uid: string | null): StoredBlockchainState {
  const empty: StoredBlockchainState = { blocks: [], lastProcessedTs: null };
  if (typeof window === 'undefined' || !deviceId || !uid) return empty;
  try {
    const raw = window.localStorage.getItem(buildStorageKey(deviceId));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<StoredBlockchainState>;
    return {
      blocks: sanitizeBlocks(parsed.blocks, deviceId),
      lastProcessedTs: typeof parsed.lastProcessedTs === 'string' ? parsed.lastProcessedTs : null,
    };
  } catch {
    return empty;
  }
}

async function recordBlockInFirestoreTransaction(params: {
  deviceId: string;
  packetTs: string;
  packetMs: number;
  co2Ppm: number;
  snapTemp: number | null;
  grams: number;
  act: number;
}): Promise<StoredBlockchainState | null> {
  const { deviceId, packetTs, packetMs, co2Ppm, snapTemp, grams, act } = params;
  const db = await getLazyFirestore();
  if (!db) return null;

  const { doc, runTransaction } = await import('firebase/firestore');
  const docRef = doc(db, 'devices', deviceId, 'shared', 'blockchain');

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(docRef);
    const data = snap.exists()
      ? (snap.data() as { blocks?: unknown; lastProcessedTs?: unknown })
      : {};
    const cloudBlocks = sanitizeBlocks(data.blocks, deviceId);
    const cloudLastTs = typeof data.lastProcessedTs === 'string' ? data.lastProcessedTs : null;

    if (cloudLastTs === packetTs) {
      return null;
    }

    const newest = cloudBlocks[0];
    if (newest) {
      const newestMs = Date.parse(newest.ts);
      if (!Number.isNaN(newestMs) && packetMs - newestMs < AUTO_RECORD_INTERVAL_MS) {
        return null;
      }
    }

    const entry = createNextBlock({
      deviceId,
      previousBlock: newest,
      ts: packetTs,
      co2Ppm,
      tempC: snapTemp,
      gramsCo2: grams,
      actEarned: act,
    });

    const nextState: StoredBlockchainState = {
      blocks: [entry, ...cloudBlocks].slice(0, MAX_BLOCKS),
      lastProcessedTs: packetTs,
    };

    tx.set(
      docRef,
      {
        blocks: nextState.blocks,
        lastProcessedTs: nextState.lastProcessedTs,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );

    return nextState;
  });
}

async function clearFirestoreHistory(
  deviceId: string,
  cleared: StoredBlockchainState,
): Promise<void> {
  try {
    const db = await getLazyFirestore();
    if (!db) return;
    const { doc, setDoc } = await import('firebase/firestore');
    await setDoc(
      doc(db, 'devices', deviceId, 'shared', 'blockchain'),
      {
        blocks: [],
        lastProcessedTs: cleared.lastProcessedTs,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
  } catch {
    // Non-blocking fallback ke localStorage saat offline
  }
}

export interface CarbonBlockchainStoreState {
  uid: string | null;
  deviceId: string;
  blocks: BlockchainBlock[];
  lastProcessedTs: string | null;
  setContext: (uid: string | null, deviceId: string) => void;
  applyCloudState: (uid: string | null, deviceId: string, nextState: StoredBlockchainState) => void;
  resetHistory: (packetTs: string | null) => void;
  resetInMemoryState: () => void;
}

export const useCarbonBlockchainStore = create<CarbonBlockchainStoreState>((set, get) => ({
  uid: null,
  deviceId: '',
  blocks: [],
  lastProcessedTs: null,

  setContext: (uid, deviceId) => {
    const local = loadLocalState(deviceId, uid);
    set({
      uid,
      deviceId,
      blocks: local.blocks,
      lastProcessedTs: local.lastProcessedTs,
    });
  },

  applyCloudState: (uid, deviceId, nextState) => {
    const cur = get();
    if (cur.uid !== uid || cur.deviceId !== deviceId) return;
    saveLocalState(deviceId, nextState, uid);
    set({
      blocks: nextState.blocks,
      lastProcessedTs: nextState.lastProcessedTs,
    });
  },

  resetHistory: (packetTs) => {
    const { uid, deviceId } = get();
    const cleared: StoredBlockchainState = {
      blocks: [],
      lastProcessedTs: packetTs,
    };
    saveLocalState(deviceId, cleared, uid);
    set({
      blocks: [],
      lastProcessedTs: packetTs,
    });
    if (uid && deviceId) {
      void clearFirestoreHistory(deviceId, cleared);
    }
  },

  resetInMemoryState: () => {
    set({
      uid: null,
      deviceId: '',
      blocks: [],
      lastProcessedTs: null,
    });
  },
}));

/**
 * Runner global untuk menyinkronkan dan mencatat blok Carbon Blockchain setiap 60 detik
 * selama dashboard aktif, di halaman mana pun pengguna berada.
 */
export function useCarbonBlockchainRunner(): void {
  const uid = useAuthStore((s) => s.user?.uid ?? null);
  const deviceId = useLiveStore((s) => s.deviceId);
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const dataMode = useLiveStore((s) => s.dataMode);
  const mqttClientConnected = useLiveStore((s) => s.mqttClientConnected);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const env = useLiveStore((s) => s.environment);
  const cell01 = useLiveStore((s) => s.cell_01);

  const blocks = useCarbonBlockchainStore((s) => s.blocks);
  const lastProcessedTs = useCarbonBlockchainStore((s) => s.lastProcessedTs);
  const setContext = useCarbonBlockchainStore((s) => s.setContext);
  const applyCloudState = useCarbonBlockchainStore((s) => s.applyCloudState);

  const recordingRef = useRef(false);

  // Sinkronkan cache lokal dan listener Firestore setiap kali akun atau perangkat berubah
  useEffect(() => {
    const cleanDeviceId = deviceIdConfirmed ? deviceId.trim() : '';
    setContext(uid, cleanDeviceId);

    if (!uid || !cleanDeviceId) return;

    const controller = new AbortController();
    const isAborted = (): boolean => controller.signal.aborted;
    let unsubscribe: (() => void) | null = null;

    void (async () => {
      try {
        const db = await getLazyFirestore();
        if (!db || isAborted()) return;
        const { doc, onSnapshot } = await import('firebase/firestore');
        if (isAborted()) return;

        const docRef = doc(db, 'devices', cleanDeviceId, 'shared', 'blockchain');
        const unsub = onSnapshot(
          docRef,
          (snap) => {
            if (isAborted() || !snap.exists()) return;
            const data = snap.data() as {
              blocks?: unknown;
              lastProcessedTs?: unknown;
            };
            const cloudState: StoredBlockchainState = {
              blocks: sanitizeBlocks(data.blocks, cleanDeviceId),
              lastProcessedTs:
                typeof data.lastProcessedTs === 'string' ? data.lastProcessedTs : null,
            };
            applyCloudState(uid, cleanDeviceId, cloudState);
          },
          () => {
            // Abaikan error listener Firestore agar cache lokal tetap aktif
          },
        );

        if (isAborted()) {
          unsub();
          return;
        }
        unsubscribe = unsub;
      } catch {
        // Fallback aman ke localStorage
      }
    })();

    return () => {
      controller.abort();
      unsubscribe?.();
    };
  }, [uid, deviceId, deviceIdConfirmed, setContext, applyCloudState]);

  const devStatus = evaluateDeviceStatus({
    connectionOnline: deviceOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: env.data?.ts ?? null,
    nowMs: Date.now(),
  });

  const isSynced = dataMode === 'live' && deviceIdConfirmed && mqttClientConnected && devStatus.online;
  const rawCo2 = env.data?.co2_ppm ?? null;
  const co2Ppm = rawCo2 !== null && Number.isFinite(rawCo2) && rawCo2 > 0 ? rawCo2 : null;
  const co2Valid = Boolean(env.data?.co2_valid && co2Ppm !== null && !env.invalid);
  const rawTemp = cell01.data?.temperature_c ?? env.data?.temperature_c ?? null;
  const snapTemp = rawTemp !== null && Number.isFinite(rawTemp) ? rawTemp : null;
  const packetTs = env.data?.ts ?? null;

  // Sinkronisasi lintas tab untuk mode tanpa login (!uid) agar tidak terjadi double-minting
  useEffect(() => {
    if (uid || !deviceId.trim() || typeof window === 'undefined') return;
    const cleanDeviceId = deviceId.trim();
    const onStorage = (e: StorageEvent) => {
      if (e.key === buildStorageKey(cleanDeviceId)) {
        const local = loadLocalState(cleanDeviceId, uid);
        useCarbonBlockchainStore.setState({
          blocks: local.blocks,
          lastProcessedTs: local.lastProcessedTs,
        });
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
    };
  }, [uid, deviceId]);

  // Catat blok baru setiap 60 detik dengan transaksi Firestore anti-konflik multi-perangkat
  useEffect(() => {
    if (!isSynced) {
      return;
    }
    if (!co2Valid || co2Ppm === null || !packetTs || !deviceId.trim()) return;
    if (lastProcessedTs === packetTs || recordingRef.current) return;

    const packetMs = Date.parse(packetTs);
    if (Number.isNaN(packetMs)) return;

    const newest = blocks[0];
    if (newest) {
      const newestMs = Date.parse(newest.ts);
      if (!Number.isNaN(newestMs) && packetMs - newestMs < AUTO_RECORD_INTERVAL_MS) {
        return;
      }
    }

    const cleanDeviceId = deviceId.trim();
    const grams = estimateGramsFromPpm(co2Ppm);
    const act = gramsToAct(grams);

    if (!uid) {
      const entry = createNextBlock({
        deviceId: cleanDeviceId,
        previousBlock: newest,
        ts: packetTs,
        co2Ppm,
        tempC: snapTemp,
        gramsCo2: grams,
        actEarned: act,
      });
      const nextState: StoredBlockchainState = {
        blocks: [entry, ...blocks].slice(0, MAX_BLOCKS),
        lastProcessedTs: packetTs,
      };
      applyCloudState(null, cleanDeviceId, nextState);
      return;
    }

    recordingRef.current = true;
    void recordBlockInFirestoreTransaction({
      deviceId: cleanDeviceId,
      packetTs,
      packetMs,
      co2Ppm,
      snapTemp,
      grams,
      act,
    })
      .then((committed) => {
        if (committed) {
          applyCloudState(uid, cleanDeviceId, committed);
        }
      })
      .catch(() => {
        // Jangan minting lokal secara sepihak saat transaksi Firestore gagal agar tidak terjadi blok divergen/duplikat
      })
      .finally(() => {
        recordingRef.current = false;
      });
  }, [
    isSynced,
    co2Valid,
    co2Ppm,
    snapTemp,
    packetTs,
    uid,
    deviceId,
    blocks,
    lastProcessedTs,
    applyCloudState,
  ]);
}
