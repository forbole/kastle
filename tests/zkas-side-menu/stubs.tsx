// Stubs for the wallet switcher harness (tests/zkas-side-menu.spec.ts).
// Query knobs, read once at load:
//   zkas=1     settings select ZKas Mainnet (preview on, activeChain zkas)
//   hidden=1   balances hidden
// window.__sm (set by the spec before load) drives the popup client:
//   drop: "<walletId>/<index>"  the recheck on selection no longer lists it
//   switchError: string         getZKasSwitchAccounts throws this
// Recorded: popup-client calls (__calls), every address a Kaspa balance hook
// receives (__kaspaAddresses), selectAccount / addAccount (__selected,
// __added) and opened tabs (__opened).

const query = new URLSearchParams(location.search);

type Win = Record<string, unknown> & {
  __calls: string[];
  __kaspaAddresses: string[];
  __selected: string[];
  __added: string[];
  __opened: string[];
  __sm?: { drop?: string; switchError?: string };
};
const w = window as unknown as Win;
w.__calls = [];
w.__kaspaAddresses = [];
w.__selected = [];
w.__added = [];
w.__opened = [];

const SETTINGS = {
  networkId: "mainnet",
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
  ["local:zkas-experimental-enabled", true],
]);
const watchers = new Map<string, Set<(v: unknown) => void>>();
const clone = <T,>(v: T): T => (v === undefined ? v : structuredClone(v));
const write = (key: string, value: unknown) => {
  store.set(key, clone(value));
  for (const cb of watchers.get(key) ?? []) cb(clone(value));
};
// The spec writes settings from outside, as another window would.
w.__write = write;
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
export const browser = {
  runtime: { getURL: (p: string) => `chrome-extension://kastle${p}` },
  tabs: { create: ({ url }: { url: string }) => w.__opened.push(url) },
};
w.browser = browser;
export const captureException = () => {};
export function Empty() {
  return null;
}
// lib/utils maps this enum at import time.
export const SighashType = {};

// Wallets: a recovery phrase (two accounts), one with a passphrase, an
// imported key with a ZKas seed, one without, a spending seed and a Ledger.
const kaspaAccount = (index: number, address: string) => ({
  index,
  name: `Account ${index}`,
  address,
  publicKeys: [],
});
export const WALLETS = [
  {
    id: "m1",
    name: "Recovery phrase 1",
    type: "mnemonic",
    backed: true,
    accounts: [
      kaspaAccount(0, "kaspa:qmnemonicaccountzero00000"),
      kaspaAccount(1, "kaspa:qmnemonicaccountone000000"),
    ],
  },
  {
    id: "m2",
    name: "Passphrase wallet",
    type: "mnemonic",
    backed: true,
    accounts: [kaspaAccount(0, "kaspa:qpassphraseaccount0000000")],
  },
  {
    id: "k1",
    name: "Imported key",
    type: "privateKey",
    backed: true,
    accounts: [kaspaAccount(0, "kaspa:qimportedkeyaccount000000")],
  },
  {
    id: "k2",
    name: "Plain key",
    type: "privateKey",
    backed: true,
    accounts: [kaspaAccount(0, "kaspa:qplainkeyaccount000000000")],
  },
  {
    id: "s1",
    name: "Spending seed",
    type: "zkasSeed",
    backed: true,
    accounts: [
      {
        index: 0,
        name: "Shielded",
        address: "zkas:qseedaccountzero000000000",
        publicKeys: [],
      },
    ],
  },
  {
    id: "l1",
    name: "Ledger",
    type: "ledger",
    backed: true,
    accounts: [kaspaAccount(0, "kaspa:qledgeraccountzero00000000")],
  },
];
// What the background derives: the ZKas-switchable accounts.
export const SWITCH = [
  { walletId: "m1", accountIndex: 0, address: "zkas:qmnemoniczkaszero0000000" },
  { walletId: "m1", accountIndex: 1, address: "zkas:qmnemoniczkasone00000000" },
  { walletId: "k1", accountIndex: 0, address: "zkas:qimportedkeyzkas0000000" },
  {
    walletId: "s1",
    accountIndex: 0,
    address: "zkas:qseedaccountzero000000000",
  },
].map((entry) => ({
  ...entry,
  network: "mainnet",
  source: entry.walletId === "m1" ? "recoveryPhrase" : "importedSeed",
}));

// The background boundary.
const sm = () => w.__sm ?? {};
let switchCalls = 0;
export async function getZKasSwitchAccounts() {
  w.__calls.push("switch");
  const { drop, switchError } = sm();
  if (switchError) throw new Error(switchError);
  switchCalls += 1;
  // The first call lists; a later one is the recheck on selection.
  return switchCalls > 1 && drop
    ? SWITCH.filter((e) => `${e.walletId}/${e.accountIndex}` !== drop)
    : SWITCH;
}
export async function getZKasPublicAccount() {
  w.__calls.push("account");
  return { ...SWITCH[0] };
}
export async function getZKasPaymentRecord() {
  w.__calls.push("record");
  return null;
}
export async function getZKasState() {
  w.__calls.push("state");
  // 12.345 ZKAS.
  return { balanceSompi: 1234500000n, synced: true, missingHistory: false };
}
export async function getZKasHistory() {
  w.__calls.push("history");
  return { rows: [], pendingOutgoing: [], recoverableHistory: true };
}
export async function clearZKasPaymentRecord() {}

const walletSettings = {
  selectedWalletId: "m1",
  selectedAccountIndex: 0,
  wallets: WALLETS,
};
export function useWalletManager() {
  return {
    wallet: WALLETS[0],
    account: WALLETS[0].accounts[0],
    walletSettings,
    setWalletSettings: async () => {},
    isWalletSettingsLoading: false,
    kaspaBalances: {},
  };
}
export function useAccountManager() {
  return {
    selectAccount: async (walletId: string, index: number) => {
      w.__selected.push(`${walletId}/${index}`);
    },
    addAccount: async (walletId: string, select?: boolean) => {
      w.__added.push(`${walletId}/${select}`);
      return "kaspa:qnew";
    },
  };
}
export function useWalletEditor() {
  return new Proxy({}, { get: () => async () => {} });
}
export function useKeyring() {
  return { keyringLock: async () => {} };
}
export function useRpcClientStateful() {
  return { rpcClient: {}, networkId: "mainnet", isConnected: true };
}
export function useAnalytics() {
  return new Proxy({}, { get: () => () => {} });
}

// Kaspa balance hooks: a Kaspa account is worth $7.20.
const seen = (hook: string, address?: string) => {
  if (address) w.__kaspaAddresses.push(`${hook} ${address}`);
};
export function useTotalBalanceByAccount(account?: { address: string }) {
  seen("useTotalBalanceByAccount", account?.address);
  return account ? 7.2 : 0;
}
export function useKaspaBalance(address?: string) {
  seen("useKaspaBalance", address);
  return address ? 100 : undefined;
}
// KAS is $0.1 (ZKAS is valued at the KAS price).
export function useKaspaPrice() {
  return { kaspaPrice: 0.1, lastDayKaspaPrice: 0.08 };
}
export function useCurrencyValue(amount: number) {
  return { amount, code: "USD" };
}
