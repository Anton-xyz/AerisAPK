import { sha256Hex } from '@/features/blockchain/cryptoHash';

export type TestnetNetworkKey = 'base-sepolia' | 'polygon-amoy';
export type Web3WalletMode = 'sandbox' | 'eip1193';

export interface TestnetNetworkConfig {
  readonly key: TestnetNetworkKey;
  readonly name: string;
  readonly shortName: string;
  readonly chainId: number;
  readonly chainIdHex: string;
  readonly nativeSymbol: string;
  readonly rpcUrl: string;
  readonly explorerBaseUrl: string;
}

export const TESTNET_NETWORKS: Record<TestnetNetworkKey, TestnetNetworkConfig> = {
  'base-sepolia': {
    key: 'base-sepolia',
    name: 'Base Sepolia Testnet',
    shortName: 'Base Sepolia',
    chainId: 84532,
    chainIdHex: '0x14a34',
    nativeSymbol: 'ETH',
    rpcUrl: 'https://sepolia.base.org',
    explorerBaseUrl: 'https://sepolia.basescan.org',
  },
  'polygon-amoy': {
    key: 'polygon-amoy',
    name: 'Polygon Amoy Testnet',
    shortName: 'Polygon Amoy',
    chainId: 80002,
    chainIdHex: '0x13882',
    nativeSymbol: 'POL',
    rpcUrl: 'https://rpc-amoy.polygon.technology',
    explorerBaseUrl: 'https://amoy.polygonscan.com',
  },
};

interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

function getEthereumProvider(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { ethereum?: Eip1193Provider };
  return win.ethereum && typeof win.ethereum.request === 'function' ? win.ethereum : null;
}

export function deriveSandboxAddress(deviceId: string, uid: string | null): string {
  const seed = `aeris-sandbox-wallet:${deviceId.trim() || 'AERIS-TS5A-BSAK'}:${uid ?? 'guest'}`;
  return `0x${sha256Hex(seed).slice(0, 40)}`;
}

export function generateEvmTxHash(canonicalPayload: string): string {
  return `0x${sha256Hex(canonicalPayload)}`;
}

export async function switchOrAddTestnetNetwork(networkKey: TestnetNetworkKey): Promise<boolean> {
  const provider = getEthereumProvider();
  if (!provider) return false;
  const net = TESTNET_NETWORKS[networkKey];

  try {
    await provider.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: net.chainIdHex }],
    });
    return true;
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? (err as { code?: unknown }).code
        : undefined;
    if (code === 4902) {
      await provider.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: net.chainIdHex,
            chainName: net.name,
            nativeCurrency: {
              name: net.nativeSymbol,
              symbol: net.nativeSymbol,
              decimals: 18,
            },
            rpcUrls: [net.rpcUrl],
            blockExplorerUrls: [net.explorerBaseUrl],
          },
        ],
      });
      return true;
    }
    throw err;
  }
}

export async function fetchEip1193NativeBalance(
  address: string,
  networkKey: TestnetNetworkKey,
): Promise<string> {
  const provider = getEthereumProvider();
  const net = TESTNET_NETWORKS[networkKey];
  if (!provider) return `0.2500 ${net.nativeSymbol}`;

  try {
    const rawHex = await provider.request({
      method: 'eth_getBalance',
      params: [address, 'latest'],
    });
    if (typeof rawHex !== 'string') {
      return `0.0000 ${net.nativeSymbol}`;
    }
    const wei = BigInt(rawHex);
    const whole = Number(wei / 10n ** 14n) / 10_000;
    return `${whole.toFixed(4)} ${net.nativeSymbol}`;
  } catch {
    return `0.0000 ${net.nativeSymbol}`;
  }
}

export async function connectEip1193Wallet(
  preferredNetwork: TestnetNetworkKey,
): Promise<{
  address: string;
  nativeBalance: string;
  network: TestnetNetworkKey;
}> {
  const provider = getEthereumProvider();
  if (!provider) {
    throw new Error(
      'Dompet Web3 (MetaMask / EIP-1193) tidak terdeteksi di browser. Berjalan pada MRV Node lokal.',
    );
  }

  const accounts = await provider.request({ method: 'eth_requestAccounts' });
  const firstAccount =
    Array.isArray(accounts) && typeof accounts[0] === 'string' ? accounts[0] : null;
  if (!firstAccount) {
    throw new Error('Tidak ada akun dompet yang dipilih.');
  }

  try {
    await switchOrAddTestnetNetwork(preferredNetwork);
  } catch {
    // Tetap lanjutkan dalam mode Connected Wallet
  }

  const nativeBalance = await fetchEip1193NativeBalance(firstAccount, preferredNetwork);
  return {
    address: firstAccount,
    nativeBalance,
    network: preferredNetwork,
  };
}
