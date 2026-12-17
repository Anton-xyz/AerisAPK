import { create } from 'zustand';
import {
  calculateAmmQuote,
  DEFAULT_POOL_ACT,
  DEFAULT_POOL_USDC,
  type SwapDirection,
} from '@/features/blockchain/ammEngine';
import { sha256Hex } from '@/features/blockchain/cryptoHash';
import {
  connectEip1193Wallet,
  deriveSandboxAddress,
  fetchEip1193NativeBalance,
  generateEvmTxHash,
  switchOrAddTestnetNetwork,
  TESTNET_NETWORKS,
  type TestnetNetworkKey,
  type Web3WalletMode,
} from '@/features/blockchain/web3Adapter';

export type Web3TxType = 'mint' | 'swap' | 'retire';

export interface Web3Transaction {
  readonly id: string;
  readonly type: Web3TxType;
  readonly txHash: string;
  readonly blockNumber: number;
  readonly previousBlockHash: string;
  readonly cyclePayloadHash: string;
  readonly timestamp: string;
  readonly gasUsed: number;
  readonly network: TestnetNetworkKey;
  readonly summary: string;
  readonly actDelta: number;
  readonly usdcDelta: number;
  readonly co2Grams?: number;
  readonly certId?: string;
}

export interface CarbonCertificate {
  readonly certId: string;
  readonly beneficiaryName: string;
  readonly purpose: string;
  readonly actAmount: number;
  readonly co2Grams: number;
  readonly deviceId: string;
  readonly issuedAtUtc: string;
  readonly txHash: string;
  readonly network: TestnetNetworkKey;
}

export interface MigratedBlockInput {
  readonly blockNumber: number;
  readonly ts: string;
  readonly co2Ppm: number;
  readonly gramsCo2: number;
  readonly actEarned: number;
  readonly previousHash: string;
  readonly hash: string;
}

interface PersistedExchangeState {
  selectedNetwork: TestnetNetworkKey;
  actBalance: number;
  usdcBalance: number;
  verifiedGramsTotal: number;
  retiredActTotal: number;
  retiredGramsTotal: number;
  poolReserveAct: number;
  poolReserveUsdc: number;
  latestBlockNumber: number;
  latestChainHash: string;
  lastCycleIndex: number;
  recordedCycleHashes: Record<string, boolean>;
  syncedBlockHashes: Record<string, boolean>;
  transactions: Web3Transaction[];
  certificates: CarbonCertificate[];
}

const EXCHANGE_STORAGE_PREFIX = 'aeris-web3-exchange-v1:';
const INITIAL_SANDBOX_USDC = 500;
const INITIAL_GENESIS_TX_HASH = `0x${'0'.repeat(64)}`;
const MAX_STORED_TXS = 120;

function buildStorageKey(deviceId: string): string {
  return `${EXCHANGE_STORAGE_PREFIX}${deviceId.trim() || 'default'}`;
}

function createDefaultPersistedState(): PersistedExchangeState {
  return {
    selectedNetwork: 'base-sepolia',
    actBalance: 0,
    usdcBalance: INITIAL_SANDBOX_USDC,
    verifiedGramsTotal: 0,
    retiredActTotal: 0,
    retiredGramsTotal: 0,
    poolReserveAct: DEFAULT_POOL_ACT,
    poolReserveUsdc: DEFAULT_POOL_USDC,
    latestBlockNumber: 1,
    latestChainHash: INITIAL_GENESIS_TX_HASH,
    lastCycleIndex: 0,
    recordedCycleHashes: {},
    syncedBlockHashes: {},
    transactions: [],
    certificates: [],
  };
}

function loadPersistedState(deviceId: string, uid: string | null): PersistedExchangeState {
  const fallback = createDefaultPersistedState();
  if (!deviceId.trim() || !uid || typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(buildStorageKey(deviceId));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedExchangeState>;
    return {
      selectedNetwork:
        parsed.selectedNetwork === 'polygon-amoy' ? 'polygon-amoy' : 'base-sepolia',
      actBalance:
        typeof parsed.actBalance === 'number' && Number.isFinite(parsed.actBalance)
          ? Math.max(0, parsed.actBalance)
          : 0,
      usdcBalance:
        typeof parsed.usdcBalance === 'number' && Number.isFinite(parsed.usdcBalance)
          ? Math.max(0, parsed.usdcBalance)
          : INITIAL_SANDBOX_USDC,
      verifiedGramsTotal:
        typeof parsed.verifiedGramsTotal === 'number' && Number.isFinite(parsed.verifiedGramsTotal)
          ? Math.max(0, parsed.verifiedGramsTotal)
          : 0,
      retiredActTotal:
        typeof parsed.retiredActTotal === 'number' && Number.isFinite(parsed.retiredActTotal)
          ? Math.max(0, parsed.retiredActTotal)
          : 0,
      retiredGramsTotal:
        typeof parsed.retiredGramsTotal === 'number' && Number.isFinite(parsed.retiredGramsTotal)
          ? Math.max(0, parsed.retiredGramsTotal)
          : 0,
      poolReserveAct:
        typeof parsed.poolReserveAct === 'number' && parsed.poolReserveAct > 0
          ? parsed.poolReserveAct
          : DEFAULT_POOL_ACT,
      poolReserveUsdc:
        typeof parsed.poolReserveUsdc === 'number' && parsed.poolReserveUsdc > 0
          ? parsed.poolReserveUsdc
          : DEFAULT_POOL_USDC,
      latestBlockNumber:
        typeof parsed.latestBlockNumber === 'number' && parsed.latestBlockNumber >= 1
          ? Math.floor(parsed.latestBlockNumber)
          : 1,
      latestChainHash:
        typeof parsed.latestChainHash === 'string' && parsed.latestChainHash.startsWith('0x')
          ? parsed.latestChainHash
          : INITIAL_GENESIS_TX_HASH,
      lastCycleIndex:
        typeof parsed.lastCycleIndex === 'number' && parsed.lastCycleIndex >= 0
          ? Math.floor(parsed.lastCycleIndex)
          : 0,
      recordedCycleHashes:
        parsed.recordedCycleHashes && typeof parsed.recordedCycleHashes === 'object'
          ? parsed.recordedCycleHashes
          : {},
      syncedBlockHashes:
        parsed.syncedBlockHashes && typeof parsed.syncedBlockHashes === 'object'
          ? parsed.syncedBlockHashes
          : {},
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions.slice(0, MAX_STORED_TXS) : [],
      certificates: Array.isArray(parsed.certificates) ? parsed.certificates : [],
    };
  } catch {
    return fallback;
  }
}

function savePersistedState(
  deviceId: string,
  state: PersistedExchangeState,
  uid: string | null,
): void {
  if (!deviceId.trim() || !uid || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(buildStorageKey(deviceId), JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

function extractPersisted(s: Web3ExchangeStoreState): PersistedExchangeState {
  return {
    selectedNetwork: s.selectedNetwork,
    actBalance: s.actBalance,
    usdcBalance: s.usdcBalance,
    verifiedGramsTotal: s.verifiedGramsTotal,
    retiredActTotal: s.retiredActTotal,
    retiredGramsTotal: s.retiredGramsTotal,
    poolReserveAct: s.poolReserveAct,
    poolReserveUsdc: s.poolReserveUsdc,
    latestBlockNumber: s.latestBlockNumber,
    latestChainHash: s.latestChainHash,
    lastCycleIndex: s.lastCycleIndex,
    recordedCycleHashes: s.recordedCycleHashes,
    syncedBlockHashes: s.syncedBlockHashes,
    transactions: s.transactions,
    certificates: s.certificates,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export interface Web3ExchangeStoreState extends PersistedExchangeState {
  deviceId: string;
  uid: string | null;
  mode: Web3WalletMode;
  walletAddress: string;
  nativeBalance: string;
  walletConnecting: boolean;
  walletError: string | null;
  pendingTx: boolean;
  lastActionMessage: string | null;

  syncContext: (
    deviceId: string,
    uid: string | null,
    existingBlocks?: readonly MigratedBlockInput[],
  ) => void;
  syncTelemetryBlocks: (blocks: readonly MigratedBlockInput[]) => void;
  mintFromCycle: (params: {
    deviceId: string;
    cycleIndex: number;
    co2Grams: number;
    actAmount: number;
    ts: string;
    cyclePayloadHash: string;
  }) => boolean;
  executeSwap: (params: {
    direction: SwapDirection;
    amountIn: number;
    slippagePct: number;
  }) => Promise<Web3Transaction>;
  retireCarbon: (params: {
    actAmount: number;
    beneficiaryName: string;
    purpose: string;
  }) => Promise<CarbonCertificate>;
  connectWallet: () => Promise<void>;
  disconnectWallet: () => void;
  switchNetwork: (network: TestnetNetworkKey) => Promise<void>;
  resetSandbox: () => void;
  resetInMemoryState: () => void;
  clearMessages: () => void;
}

function applyBlocksMigration(
  deviceId: string,
  base: PersistedExchangeState,
  blocks: readonly MigratedBlockInput[],
): { next: PersistedExchangeState; changed: boolean } {
  if (!blocks.length) return { next: base, changed: false };
  const ordered = [...blocks].reverse(); // oldest first
  let actDelta = 0;
  let gramsDelta = 0;
  let blockNum = base.latestBlockNumber;
  let prevHash = base.latestChainHash;
  const nextSynced = { ...base.syncedBlockHashes };
  const addedTxs: Web3Transaction[] = [];

  for (const b of ordered) {
    if (!b.hash || nextSynced[b.hash]) continue;
    nextSynced[b.hash] = true;
    const act = Number.isFinite(b.actEarned) ? Math.max(0, b.actEarned) : 0;
    const grams = Number.isFinite(b.gramsCo2) ? Math.max(0, b.gramsCo2) : 0;
    if (act <= 0 && grams <= 0) continue;

    blockNum += 1;
    const txHash = generateEvmTxHash(
      `mrv|${deviceId}|${String(blockNum)}|${b.hash}|${b.ts}|${prevHash}`,
    );
    addedTxs.push({
      id: `mrv-${b.hash.slice(0, 12)}`,
      type: 'mint',
      txHash,
      blockNumber: blockNum,
      previousBlockHash: prevHash,
      cyclePayloadHash: `0x${b.hash}`,
      timestamp: b.ts,
      gasUsed: 68_420,
      network: base.selectedNetwork,
      summary: `MRV Block #${String(b.blockNumber)} · +${act.toFixed(4)} ACT (${grams.toFixed(2)} g CO₂)`,
      actDelta: act,
      usdcDelta: 0,
      co2Grams: grams,
    });
    actDelta += act;
    gramsDelta += grams;
    prevHash = txHash;
  }

  if (addedTxs.length === 0) {
    return { next: base, changed: false };
  }

  const next: PersistedExchangeState = {
    ...base,
    actBalance: Number((base.actBalance + actDelta).toFixed(4)),
    verifiedGramsTotal: Number((base.verifiedGramsTotal + gramsDelta).toFixed(2)),
    latestBlockNumber: blockNum,
    latestChainHash: prevHash,
    syncedBlockHashes: nextSynced,
    transactions: [...addedTxs.reverse(), ...base.transactions].slice(0, MAX_STORED_TXS),
  };
  return { next, changed: true };
}

export const useWeb3ExchangeStore = create<Web3ExchangeStoreState>((set, get) => ({
  ...createDefaultPersistedState(),
  deviceId: '',
  uid: null,
  mode: 'sandbox',
  walletAddress: deriveSandboxAddress('', null),
  nativeBalance: `0.2500 ${TESTNET_NETWORKS['base-sepolia'].nativeSymbol}`,
  walletConnecting: false,
  walletError: null,
  pendingTx: false,
  lastActionMessage: null,

  syncContext: (deviceId, uid, existingBlocks = []) => {
    const cleanId = deviceId.trim();
    const cur = get();
    const loaded = loadPersistedState(cleanId, uid);
    const { next } = applyBlocksMigration(cleanId, loaded, existingBlocks);
    savePersistedState(cleanId, next, uid);

    const net = TESTNET_NETWORKS[next.selectedNetwork];
    const isEip = cur.mode === 'eip1193';
    set({
      ...next,
      deviceId: cleanId,
      uid,
      walletAddress: isEip ? cur.walletAddress : deriveSandboxAddress(cleanId, uid),
      nativeBalance: isEip ? cur.nativeBalance : `0.2500 ${net.nativeSymbol}`,
    });
  },

  syncTelemetryBlocks: (blocks) => {
    const cur = get();
    if (!cur.deviceId.trim()) return;
    const base = extractPersisted(cur);
    const { next, changed } = applyBlocksMigration(cur.deviceId, base, blocks);
    if (!changed) return;
    savePersistedState(cur.deviceId, next, cur.uid);
    set({ ...next });
  },

  mintFromCycle: ({ deviceId, cycleIndex, co2Grams, actAmount, ts, cyclePayloadHash }) => {
    const cur = get();
    const cleanId = deviceId.trim() || cur.deviceId;
    if (!cleanId || actAmount <= 0 || co2Grams <= 0) return false;
    if (cur.recordedCycleHashes[cyclePayloadHash] || cycleIndex <= cur.lastCycleIndex) {
      return false;
    }

    const nextBlockNum = cur.latestBlockNumber + 1;
    const txHash = generateEvmTxHash(
      `cycle-mint|${cleanId}|${String(cycleIndex)}|${cyclePayloadHash}|${ts}|${cur.latestChainHash}`,
    );

    const newTx: Web3Transaction = {
      id: `cycle-${String(cycleIndex)}-${txHash.slice(2, 10)}`,
      type: 'mint',
      txHash,
      blockNumber: nextBlockNum,
      previousBlockHash: cur.latestChainHash,
      cyclePayloadHash,
      timestamp: ts,
      gasUsed: 84_210,
      network: cur.selectedNetwork,
      summary: `Siklus #${String(cycleIndex)} Selesai · +${actAmount.toFixed(4)} ACT (${co2Grams.toFixed(2)} g CO₂)`,
      actDelta: actAmount,
      usdcDelta: 0,
      co2Grams,
    };

    const nextPersisted: PersistedExchangeState = {
      ...extractPersisted(cur),
      actBalance: Number((cur.actBalance + actAmount).toFixed(4)),
      verifiedGramsTotal: Number((cur.verifiedGramsTotal + co2Grams).toFixed(2)),
      latestBlockNumber: nextBlockNum,
      latestChainHash: txHash,
      lastCycleIndex: cycleIndex,
      recordedCycleHashes: {
        ...cur.recordedCycleHashes,
        [cyclePayloadHash]: true,
      },
      transactions: [newTx, ...cur.transactions].slice(0, MAX_STORED_TXS),
    };

    savePersistedState(cleanId, nextPersisted, cur.uid);
    set({
      ...nextPersisted,
      lastActionMessage: `Siklus #${String(cycleIndex)} terverifikasi: +${actAmount.toFixed(4)} ACT dicetak.`,
    });
    return true;
  },

  executeSwap: async ({ direction, amountIn, slippagePct }) => {
    const cur = get();
    if (cur.pendingTx) {
      throw new Error('Transaksi lain sedang diproses.');
    }
    const quote = calculateAmmQuote({
      direction,
      amountIn,
      reserveAct: cur.poolReserveAct,
      reserveUsdc: cur.poolReserveUsdc,
      slippagePct,
    });
    if (!quote.valid) {
      throw new Error('Jumlah tukar tidak valid atau melebihi likuiditas pool.');
    }
    if (direction === 'act_to_usdc' && amountIn > cur.actBalance) {
      throw new Error('Saldo ACT tidak mencukupi.');
    }
    if (direction === 'usdc_to_act' && amountIn > cur.usdcBalance) {
      throw new Error('Saldo USDC tidak mencukupi.');
    }

    set({ pendingTx: true, walletError: null, lastActionMessage: null });
    try {
      await sleep(600);
      const latest = get();
      const freshQuote = calculateAmmQuote({
        direction,
        amountIn,
        reserveAct: latest.poolReserveAct,
        reserveUsdc: latest.poolReserveUsdc,
        slippagePct,
      });
      if (!freshQuote.valid || freshQuote.amountOut < quote.minAmountOut) {
        throw new Error('Slippage melebihi batas toleransi yang dipilih.');
      }

      const nowIso = new Date().toISOString();
      const nextBlockNum = latest.latestBlockNumber + 1;
      const payloadHash = `0x${sha256Hex(`swap|${direction}|${String(amountIn)}|${nowIso}`)}`;
      const txHash = generateEvmTxHash(
        `${payloadHash}|${String(nextBlockNum)}|${latest.latestChainHash}`,
      );

      const actDelta =
        direction === 'act_to_usdc' ? -amountIn : freshQuote.amountOut;
      const usdcDelta =
        direction === 'act_to_usdc' ? freshQuote.amountOut : -amountIn;

      const nextPoolAct =
        direction === 'act_to_usdc'
          ? latest.poolReserveAct + amountIn
          : latest.poolReserveAct - freshQuote.amountOut;
      const nextPoolUsdc =
        direction === 'act_to_usdc'
          ? latest.poolReserveUsdc - freshQuote.amountOut
          : latest.poolReserveUsdc + amountIn;

      const summary =
        direction === 'act_to_usdc'
          ? `Settle ${amountIn.toFixed(4)} ACT → ${freshQuote.amountOut.toFixed(2)} USDC`
          : `Settle ${amountIn.toFixed(2)} USDC → ${freshQuote.amountOut.toFixed(4)} ACT`;

      const tx: Web3Transaction = {
        id: `swap-${txHash.slice(2, 12)}`,
        type: 'swap',
        txHash,
        blockNumber: nextBlockNum,
        previousBlockHash: latest.latestChainHash,
        cyclePayloadHash: payloadHash,
        timestamp: nowIso,
        gasUsed: 112_450,
        network: latest.selectedNetwork,
        summary,
        actDelta,
        usdcDelta,
      };

      const nextPersisted: PersistedExchangeState = {
        ...extractPersisted(latest),
        actBalance: Number(Math.max(0, latest.actBalance + actDelta).toFixed(4)),
        usdcBalance: Number(Math.max(0, latest.usdcBalance + usdcDelta).toFixed(2)),
        poolReserveAct: Number(nextPoolAct.toFixed(4)),
        poolReserveUsdc: Number(nextPoolUsdc.toFixed(2)),
        latestBlockNumber: nextBlockNum,
        latestChainHash: txHash,
        transactions: [tx, ...latest.transactions].slice(0, MAX_STORED_TXS),
      };

      savePersistedState(latest.deviceId, nextPersisted, latest.uid);
      set({
        ...nextPersisted,
        pendingTx: false,
        lastActionMessage: `${summary} berhasil dikonfirmasi.`,
      });
      return tx;
    } catch (err) {
      set({ pendingTx: false });
      throw err;
    }
  },

  retireCarbon: async ({ actAmount, beneficiaryName, purpose }) => {
    const cur = get();
    if (cur.pendingTx) {
      throw new Error('Transaksi lain sedang diproses.');
    }
    const cleanBeneficiary = beneficiaryName.trim();
    const cleanPurpose = purpose.trim() || 'Kompensasi Emisi Karbon Operasional';
    if (!Number.isFinite(actAmount) || actAmount <= 0) {
      throw new Error('Jumlah ACT yang di-retire harus lebih dari 0.');
    }
    if (actAmount > cur.actBalance) {
      throw new Error('Saldo ACT tidak mencukupi untuk retirement.');
    }
    if (!cleanBeneficiary) {
      throw new Error('Nama penerima manfaat (Beneficiary) wajib diisi.');
    }

    set({ pendingTx: true, walletError: null, lastActionMessage: null });
    try {
      await sleep(600);
      const latest = get();
      if (actAmount > latest.actBalance) {
        throw new Error('Saldo ACT tidak mencukupi untuk retirement.');
      }

      const nowIso = new Date().toISOString();
      const co2Grams = Number((actAmount * 1000).toFixed(2));
      const nextBlockNum = latest.latestBlockNumber + 1;
      const payloadHash = `0x${sha256Hex(`retire|${cleanBeneficiary}|${String(actAmount)}|${nowIso}`)}`;
      const txHash = generateEvmTxHash(
        `${payloadHash}|${String(nextBlockNum)}|${latest.latestChainHash}`,
      );
      const certIndex = latest.certificates.length + 1;
      const certId = `AERIS-CERT-${nowIso.slice(0, 10).replace(/-/g, '')}-${String(certIndex).padStart(4, '0')}`;

      const cert: CarbonCertificate = {
        certId,
        beneficiaryName: cleanBeneficiary,
        purpose: cleanPurpose,
        actAmount: Number(actAmount.toFixed(4)),
        co2Grams,
        deviceId: latest.deviceId || 'AERIS-TS5A-BSAK',
        issuedAtUtc: nowIso,
        txHash,
        network: latest.selectedNetwork,
      };

      const tx: Web3Transaction = {
        id: `retire-${txHash.slice(2, 12)}`,
        type: 'retire',
        txHash,
        blockNumber: nextBlockNum,
        previousBlockHash: latest.latestChainHash,
        cyclePayloadHash: payloadHash,
        timestamp: nowIso,
        gasUsed: 96_300,
        network: latest.selectedNetwork,
        summary: `Retire ${actAmount.toFixed(4)} ACT (${co2Grams.toFixed(2)} g CO₂) · ${cleanBeneficiary}`,
        actDelta: -actAmount,
        usdcDelta: 0,
        co2Grams,
        certId,
      };

      const nextPersisted: PersistedExchangeState = {
        ...extractPersisted(latest),
        actBalance: Number(Math.max(0, latest.actBalance - actAmount).toFixed(4)),
        retiredActTotal: Number((latest.retiredActTotal + actAmount).toFixed(4)),
        retiredGramsTotal: Number((latest.retiredGramsTotal + co2Grams).toFixed(2)),
        latestBlockNumber: nextBlockNum,
        latestChainHash: txHash,
        transactions: [tx, ...latest.transactions].slice(0, MAX_STORED_TXS),
        certificates: [cert, ...latest.certificates],
      };

      savePersistedState(latest.deviceId, nextPersisted, latest.uid);
      set({
        ...nextPersisted,
        pendingTx: false,
        lastActionMessage: `Sertifikat ${certId} diterbitkan (${co2Grams.toFixed(2)} g CO₂ retired).`,
      });
      return cert;
    } catch (err) {
      set({ pendingTx: false });
      throw err;
    }
  },

  connectWallet: async () => {
    const cur = get();
    set({ walletConnecting: true, walletError: null });
    try {
      const res = await connectEip1193Wallet(cur.selectedNetwork);
      set({
        mode: 'eip1193',
        walletAddress: res.address,
        nativeBalance: res.nativeBalance,
        selectedNetwork: res.network,
        walletConnecting: false,
        lastActionMessage: `Dompet Web3 terhubung (${TESTNET_NETWORKS[res.network].shortName}).`,
      });
    } catch (err) {
      set({
        walletConnecting: false,
        walletError: err instanceof Error ? err.message : 'Gagal menghubungkan dompet Web3.',
      });
    }
  },

  disconnectWallet: () => {
    const cur = get();
    const net = TESTNET_NETWORKS[cur.selectedNetwork];
    set({
      mode: 'sandbox',
      walletAddress: deriveSandboxAddress(cur.deviceId, cur.uid),
      nativeBalance: `0.2500 ${net.nativeSymbol}`,
      walletError: null,
      lastActionMessage: 'Kembali ke MRV Node lokal.',
    });
  },

  switchNetwork: async (network) => {
    const cur = get();
    const net = TESTNET_NETWORKS[network];
    if (cur.mode === 'eip1193') {
      try {
        await switchOrAddTestnetNetwork(network);
      } catch {
        // Tetap sinkronkan jaringan target di UI walaupun switch wallet ditolak
      }
      const nativeBalance = await fetchEip1193NativeBalance(cur.walletAddress, network);
      const nextPersisted: PersistedExchangeState = {
        ...extractPersisted(cur),
        selectedNetwork: network,
      };
      savePersistedState(cur.deviceId, nextPersisted, cur.uid);
      set({ selectedNetwork: network, nativeBalance, walletError: null });
      return;
    }

    const nextPersisted: PersistedExchangeState = {
      ...extractPersisted(cur),
      selectedNetwork: network,
    };
    savePersistedState(cur.deviceId, nextPersisted, cur.uid);
    set({
      selectedNetwork: network,
      nativeBalance: `0.2500 ${net.nativeSymbol}`,
      walletError: null,
    });
  },

  resetSandbox: () => {
    const cur = get();
    const fresh = createDefaultPersistedState();
    savePersistedState(cur.deviceId, fresh, cur.uid);
    const net = TESTNET_NETWORKS[fresh.selectedNetwork];
    set({
      ...fresh,
      nativeBalance:
        cur.mode === 'eip1193'
          ? cur.nativeBalance
          : `0.2500 ${net.nativeSymbol}`,
      walletError: null,
      lastActionMessage: 'Ledger settlement & riwayat transaksi MRV telah di-reset.',
    });
  },

  resetInMemoryState: () => {
    const fresh = createDefaultPersistedState();
    const net = TESTNET_NETWORKS[fresh.selectedNetwork];
    set({
      ...fresh,
      deviceId: '',
      uid: null,
      mode: 'sandbox',
      walletAddress: deriveSandboxAddress('', null),
      nativeBalance: `0.2500 ${net.nativeSymbol}`,
      walletConnecting: false,
      walletError: null,
      pendingTx: false,
      lastActionMessage: null,
    });
  },

  clearMessages: () => {
    set({ walletError: null, lastActionMessage: null });
  },
}));
