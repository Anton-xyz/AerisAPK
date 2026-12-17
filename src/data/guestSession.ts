import { useBackfillStore } from '@/data/backfillStore';
import { useLiveStore } from '@/data/liveStore';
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
  });
  useBackfillStore.getState().resetSession();
  useCarbonBlockchainStore.getState().resetInMemoryState();
  useWeb3ExchangeStore.getState().resetInMemoryState();
}
