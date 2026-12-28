// Stubs for the wallet dashboard harness (tests/zkas-dashboard.spec.ts).
// Query knobs, read once at load:
//   wallet=<type>  mnemonic (default), privateKey, ledger or zkasSeed
//   zkas=1         settings select ZKas Mainnet (preview on, activeChain zkas)
//   testnet=1      settings and RPC on testnet-10
//   hidden=1       balances hidden
//   connected=1    the RPC client is connected
//   flag=0         the experimental flag is stored off
//   eur=1          the display currency is EUR (0.5 per USD)
// window.__zk (set by the spec before load) drives the popup client; every
// call is recorded on window.__calls. Every Kaspa data hook records the
// address it receives on window.__kaspaAddresses.
import { useSyncExternalStore } from "react";

const query = new URLSearchParams(location.search);

type Win = Record<string, unknown> & {
  __calls: string[];
  __kaspaAddresses: string[];
  __mounted: string[];
  __opened: string[];
  __zk?: {
    account?: Record<string, unknown> | null;
    accountError?: string;
    record?: Record<string, unknown> | null;
    state?: { balanceSompi: string; synced: boolean; missingHistory: boolean };
    // true: getZKasState waits for window.__releaseState().
    holdState?: boolean;
    // What getZKasHistory returns (already parsed); default: no rows.
    history?: Record<string, unknown>;
    // getZKasHistory throws this message instead.
    historyError?: string;
  };
};
const w = window as unknown as Win;
w.__calls = [];
w.__kaspaAddresses = [];
w.__mounted = [];
w.__opened = [];

// Extension storage: values are deep-cloned on every read and every watch
// callback, as browser.storage is, so a settings write never hands back the
// same object.
const walletType = query.get("wallet") ?? "mnemonic";
const SETTINGS = {
  networkId: query.has("testnet") ? "testnet-10" : "mainnet",
  currency: "USD",
  lockTimeout: 5,
  walletConnections: undefined,
  hideBalances: query.has("hidden"),
  preview: query.has("zkas"),
  activeChain: query.has("zkas") ? "zkas" : "kaspa",
  isLegacyEvmAddressEnabled: false,
  zkasDaemonUrls: { mainnet: "https://wallet.zkas.info/daemon" },
};
const store = new Map<string, unknown>([
  ["local:settings", SETTINGS],
  ["local:zkas-experimental-enabled", query.get("flag") !== "0"],
]);
const watchers = new Map<string, Set<(v: unknown) => void>>();
const clone = <T,>(v: T): T => (v === undefined ? v : structuredClone(v));
const write = (key: string, value: unknown) => {
  store.set(key, clone(value));
  for (const cb of watchers.get(key) ?? []) cb(clone(value));
};
export const storage = {
  getItem: async (key: string, opts?: { fallback?: unknown }) =>
    store.has(key) ? clone(store.get(key)) : (opts?.fallback ?? null),
  setItem: async (key: string, value: unknown) => write(key, value),
  watch: (key: string, cb: (v: unknown) => void) => {
    if (!watchers.has(key)) watchers.set(key, new Set());
    watchers.get(key)!.add(cb);
    return () => {
      watchers.get(key)!.delete(cb);
    };
  },
  defineItem: () => ({ getValue: async () => null, watch: () => () => {} }),
};
// The spec reads and writes storage from outside, as another window would.
w.__store = (key: string) => clone(store.get(key));
w.__write = write;

// browser.storage.local (hidden tokens, recent searches) in localStorage.
const LOCAL = "storage.local:";
export const browser = {
  runtime: { getURL: (p: string) => `chrome-extension://kastle${p}` },
  tabs: { create: ({ url }: { url: string }) => w.__opened.push(url) },
  action: { setPopup: () => {} },
  storage: {
    local: {
      get: async (key: string) => {
        const raw = localStorage.getItem(LOCAL + key);
        return raw === null ? {} : { [key]: JSON.parse(raw) };
      },
      set: async (items: Record<string, unknown>) => {
        for (const [k, v] of Object.entries(items))
          localStorage.setItem(LOCAL + k, JSON.stringify(v));
      },
    },
  },
};
w.browser = browser;
export const captureException = () => {};
export function Empty() {
  return null;
}
// lib/utils maps this enum at import time.
export const SighashType = {};

// The background boundary.
const ACCOUNT = {
  walletId: "w1",
  accountIndex: 0,
  network: "mainnet",
  address: "zkas:qshieldedaddress0000",
};
const zk = () => w.__zk ?? {};
let releaseState = () => {};
w.__releaseState = () => releaseState();
export async function getZKasPublicAccount() {
  w.__calls.push("account");
  const { account = ACCOUNT, accountError } = zk();
  if (accountError) throw new Error(accountError);
  return account;
}
export async function getSelectedZKasAddress() {
  w.__calls.push("selected");
  const { account = ACCOUNT } = zk();
  return account;
}
export async function getZKasPaymentRecord() {
  w.__calls.push("record");
  return zk().record ?? null;
}
export async function clearZKasPaymentRecord() {
  w.__calls.push("clear");
}
export async function getZKasState() {
  w.__calls.push("state");
  const {
    state = { balanceSompi: "1234500000", synced: true, missingHistory: false },
    holdState,
  } = zk();
  if (holdState) await new Promise<void>((r) => (releaseState = r));
  return { ...state, balanceSompi: BigInt(state.balanceSompi) };
}
export async function getZKasHistory() {
  w.__calls.push("history");
  const { historyError } = zk();
  if (historyError) throw new Error(historyError);
  return (
    zk().history ?? { rows: [], pendingOutgoing: [], recoverableHistory: true }
  );
}

// Wallet: window.__setWallet(type) switches it live, as the side menu does.
// window.__selectWallet(type) moves `walletSettings` only: the context
// `wallet` and `account` keep the old wallet until __setWallet, as they lag
// `walletSettings` by a commit in the real WalletManagerContext.
let current = { settings: walletType, context: walletType };
const walletListeners = new Set<() => void>();
const setCurrent = (next: typeof current) => {
  current = next;
  walletListeners.forEach((l) => l());
};
w.__setWallet = (type: string) => setCurrent({ settings: type, context: type });
w.__selectWallet = (type: string) => setCurrent({ ...current, settings: type });
const subscribeWallet = (l: () => void) => {
  walletListeners.add(l);
  return () => {
    walletListeners.delete(l);
  };
};
const accountFor = (type: string) =>
  type === "zkasSeed"
    ? { name: "Shielded", address: "zkas:qseedaccount0000", publicKeys: [] }
    : {
        name: "Account 1",
        address: query.has("testnet") ? "kaspatest:qowner" : "kaspa:qowner",
        publicKeys: [],
        // Any 65-byte key: the real useEvmAddress hashes it to the 0x address.
        evmPublicKey:
          type === "ledger" ? undefined : (`0x04${"11".repeat(64)}` as const),
      };
export function useWalletManager() {
  const { settings, context } = useSyncExternalStore(
    subscribeWallet,
    () => current,
  );
  return {
    wallet: { id: "w1", type: context },
    account: accountFor(context),
    walletSettings: {
      selectedWalletId: "w1",
      selectedAccountIndex: 0,
      wallets: [{ id: "w1", type: settings }],
    },
    isWalletSettingsLoading: false,
    kaspaBalances: {},
  };
}
export function useKeyring() {
  return { keyringLock: async () => {} };
}
export function useResumeZKasConnect() {}

export function useBackupWarning() {
  return { showWarning: false };
}
export function useRpcClientStateful() {
  return {
    rpcClient: {},
    networkId: query.has("testnet") ? "testnet-10" : "mainnet",
    isConnected: query.has("connected"),
  };
}
export function useFeatureFlags() {
  return {
    isSwapEnabled: true,
    isBridgeEnabled: true,
    isKcc20Enabled: true,
    isDotkEnabled: true,
  };
}
export function useAnalytics() {
  return new Proxy({}, { get: () => () => {} });
}
export function SideMenu({ isOpen }: { isOpen: boolean }) {
  return isOpen ? <p>Wallet switcher</p> : null;
}
// The screens behind the router's Swap and Bridge guards.
export function SwapScreen() {
  return <p data-testid="guarded">Swap screen</p>;
}
export function BridgeScreen() {
  return <p data-testid="guarded">Bridge screen</p>;
}

// Kaspa data hooks.
const seen = (hook: string, address?: string) => {
  if (address) w.__kaspaAddresses.push(`${hook} ${address}`);
};
const mounted = (hook: string) => {
  if (!w.__mounted.includes(hook)) w.__mounted.push(hook);
};
export function useKaspaBalance(address?: string) {
  seen("useKaspaBalance", address);
  return address ? 100 : undefined;
}
const TOKENS = [{ id: "KASPY", balance: "100000000", dec: "8" }];
export function useTokenListStateByAddress(address?: string) {
  seen("useTokenListByAddress", address);
  return { data: address ? TOKENS : undefined, isLoading: false };
}
export function useTokenListByAddress(address?: string) {
  return useTokenListStateByAddress(address).data;
}
export function useTotalBalance() {
  mounted("useTotalBalance");
  return 0;
}
export function usePortfolioPerformance() {
  mounted("usePortfolioPerformance");
  return { performance: 0, performanceInPercent: 0 };
}
export function useKrc20Prices() {
  return { price: 0 };
}
export function useKrc20Logo() {
  return { logo: undefined };
}
export function useTokenInfo(tick?: string) {
  return {
    data: tick
      ? { result: [{ tick, name: tick, dec: "8", mod: "mint" }] }
      : undefined,
  };
}
export function useKcc20Tokens(address?: string) {
  seen("useKcc20Tokens", address);
  return { data: address ? [] : undefined, isLoading: false };
}
export function useKcc20Price() {
  return { priceUsd: undefined };
}
export function useKrc20FilledToken<T>(token: T): T {
  return token;
}
const page = { data: [], size: 1, setSize: () => {}, isLoading: false };
export function useKRC721ByAddress(address?: string) {
  seen("useKRC721ByAddress", address);
  return { ...page, data: [{ result: [] }], mutate: () => {} };
}
export function useErc721AssetsFromApi() {
  return { ...page, hasNextPage: false, mutate: () => {} };
}
export function useAssetsByAddress(type: string, address?: string) {
  seen(`useAssetsByAddress:${type}`, address);
  return {
    ...page,
    data: [
      { data: { assets: [], pagination: { currentPage: 1, totalPages: 1 } } },
    ],
  };
}
export function useInsDomainsByAddress() {
  return { domains: [], isLoading: false };
}
export function useDotkNames(address?: string) {
  seen("useDotkNames", address);
  return { names: [], isLoading: false };
}
export function useErc20Assets() {
  return { assets: [], isLoading: false };
}
export function useEvmKasBalance() {
  return { data: { balance: "0" } };
}
// KAS is $0.1, $0.08 a day ago (ZKAS is valued at the KAS price).
export function useKaspaPrice() {
  return { kaspaPrice: 0.1, lastDayKaspaPrice: 0.08 };
}
// eur=1: the display currency is EUR at 0.5 per USD.
export function useCurrencyValue(amount: number) {
  return query.has("eur")
    ? { amount: amount * 0.5, code: "EUR" }
    : { amount, code: "USD" };
}
