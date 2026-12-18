import { useBackfillStore } from '@/data/backfillStore';
import { ENABLE_DEMO_SIMULATOR, useLiveStore } from '@/data/liveStore';
import { useCarbonBlockchainStore } from '@/features/blockchain/useCarbonBlockchainStore';
import { useWeb3ExchangeStore } from '@/features/blockchain/useWeb3ExchangeStore';

/**
 * Membersihkan seluruh data sesi tamu (telemetri, grafik ring buffer, backfill,
 * dan state Carbon Blockchain sementara) ke kondisi 0 tanpa menyentuh data akun.
 */
export function resetGuestSessionData(): void {
  useLiveStore.getState().resetTelemetry();
  useLiveStore.setState({
    deviceIdConfirmed: false,
    deviceOnline: null,
    isGuestSession: false,
    dataMode: ENABLE_DEMO_SIMULATOR ? 'demo_no_device' : 'offline_empty',
    offlineGraceStartedAt: null,
  });
  useBackfillStore.getState().resetSession();
  useCarbonBlockchainStore.getState().resetInMemoryState();
  useWeb3ExchangeStore.getState().resetInMemoryState();
}
