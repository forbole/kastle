// Stubs for the data hooks and tab bodies of the asset detail screens.
// Knobs from the query string, one for each Send guard, so a case changes one
// guard only:
//   ledger=1      the wallet is a Ledger
//   settingsLoading=1  the settings have not loaded, until __loadSettings()
//   walletLoading=1  wallet settings have not loaded: no wallet yet
//   kas0=1        the KAS balance is 0
//   notOwner=1    someone else owns the .k name
//   dotkOff=1     both dotK feature flags are off
//   writesOff=1   only the dotK writes flag is off
//   spendable0=1  the KCC-20 token has nothing spendable
//   erc20Zero=1   the ERC-20 balance is "0.0"; erc20None=1 it has no balance
//   erc20=1       the dashboard lists one ERC-20 row (WKAS on Kasplex L2)
//   kcc20Loading=1  the KCC-20 lookup has not answered; kcc20Error=1 it failed
//   tall=1        every tab body is taller than the popup
//   account2=1    a second account (its own hidden-token set)
//   historyFallback=1  history page 1 is an events page with nothing of the
//                 wallet's; page 2 holds the row and stops at the page cap
//   historySend=1  a send row after the receive (both signs on one page)
//   hidden=1      balances are hidden; nodecimals=1 kascov claimed no decimals
//   ktestSymbol=, ktestAmount=  override the KTEST row's symbol / base units
//   listed=1      the KCC-20 holding is a kascov-LISTED row (listed_*, no
//                 claimed_*), run through the real parse; kascov prices it
//   evmHistoryDown=1  the Blockscout endpoints answer 500
//   evmHistoryCalls=1 every Blockscout page is one zero-value call (dropped)
//                 with a next page, answered after 300 ms
import { useState, useSyncExternalStore } from "react";
import { claimedMeta, type Kcc20Token } from "@/lib/kcc20";
import { parseHolding } from "@/lib/kcc20/providers/kascov";

export const OWNER = "kaspa:qowner";
const query = new URLSearchParams(location.search);
const ledger = query.has("ledger");
const walletLoading = query.has("walletLoading");
const kas0 = query.has("kas0");
const notOwner = query.has("notOwner");
const dotkOff = query.has("dotkOff");
const writesOff = query.has("writesOff");
const spendable0 = query.has("spendable0");
const erc20Zero = query.has("erc20Zero");
const erc20None = query.has("erc20None");
const erc20 = query.has("erc20");
const kcc20Loading = query.has("kcc20Loading");
const kcc20Error = query.has("kcc20Error");
const tall = query.has("tall");
const historyFallback = query.has("historyFallback");

// KRC-20 in issue mode: the route carries the contract id, the title is the
// name. One unbroken word, so a title that cannot wrap would overflow.
export const ISSUE_CA = "kaspa:qissuetoken";
export const ISSUE_NAME = "KaspaIssueModeTokenWithAVeryLongName";
// A second KCC-20 row for the same token id, named by its extension.
export const KCC20_EXT = "cd".repeat(32);

// storage.local persists in localStorage, so a page reload keeps it.
const LOCAL = "storage.local:";
export const browser = {
  // Records each opened URL on window.__opened (so a spec can assert exactly
  // one tab opened) and the last one on window.__openedTab, so the spec can
  // read the explorer URL a row opens.
  tabs: {
    create: ({ url }: { url: string }) => {
      const w = window as unknown as {
        __opened?: string[];
        __openedTab?: string;
      };
      (w.__opened ??= []).push(url);
      w.__openedTab = url;
    },
  },
  action: { setPopup: () => {} },
  storage: {
    local: {
      get: async (key: string) => {
        // slowStorage=<ms>: hold the read, as a cold storage.local can.
        const slow = Number(
          new URLSearchParams(location.search).get("slowStorage") ?? 0,
        );
        if (slow) await new Promise((r) => setTimeout(r, slow));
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
(window as unknown as { browser: unknown }).browser = browser;

export const kcc20Token: Kcc20Token = {
  covenantId: "ab".repeat(32),
  family: "kcc20-standard",
  tick: "ktest",
  amount: BigInt(query.get("ktestAmount") ?? 1_000_000),
  spendable: spendable0 ? 0n : 1_000_000n,
  meta: query.has("nodecimals")
    ? { symbol: "KTEST", name: "Kastle test", unverified: true }
    : {
        symbol: query.get("ktestSymbol") ?? "KTEST",
        name: "Kastle test",
        decimals: 2,
      },
  ...(query.has("truncated") && { truncated: true as const }),
};
// A live-shaped kascov listed row (as YELLO / WHALE / LUKE), parsed for real.
export const LISTED_COVID = "ef".repeat(32);
const listedHolding = parseHolding({
  token_id: LISTED_COVID,
  balance_str: "200000000000",
  listed_ticker: "LUKE",
  listed_name: "Luke",
  listed_decimals: 8,
})!;
const listedToken: Kcc20Token = {
  covenantId: listedHolding.tokenId,
  family: "kcc20-standard",
  tick: listedHolding.claimedTicker ?? "",
  amount: listedHolding.balance,
  spendable: listedHolding.balance,
  meta: claimedMeta(listedHolding),
};
const kcc20ExtToken: Kcc20Token = {
  ...kcc20Token,
  extensionCommitment: KCC20_EXT,
};

// Wallet and network. window.__selectAccount2() switches to the second
// account live, as the side menu does, without remounting the screen.
let account2 = query.has("account2");
const accountListeners = new Set<() => void>();
(window as unknown as { __selectAccount2: () => void }).__selectAccount2 =
  () => {
    account2 = true;
    accountListeners.forEach((l) => l());
  };
const subscribeAccount = (l: () => void) => {
  accountListeners.add(l);
  return () => {
    accountListeners.delete(l);
  };
};
export function useWalletManager() {
  const second = useSyncExternalStore(subscribeAccount, () => account2);
  return {
    account: {
      address: second ? "kaspa:qsecond" : OWNER,
      publicKeys: [],
      // Any 65-byte key: the real useEvmAddress hashes it to the 0x address.
      evmPublicKey: `0x04${"11".repeat(64)}`,
    },
    wallet: walletLoading
      ? undefined
      : { type: ledger ? "ledger" : "software" },
    isWalletSettingsLoading: walletLoading,
    walletSettings: { selectedAccountIndex: 0 },
  };
}
export function useRpcClientStateful() {
  return { rpcClient: {}, networkId: "mainnet" };
}
export function useFeatureFlags() {
  return {
    isKcc20Enabled: true,
    isDotkReadsEnabled: !dotkOff,
    isDotkWritesEnabled: !dotkOff && !writesOff,
  };
}
let settings: Record<string, unknown> = {
  currency: "USD",
  hideBalances: query.has("hidden"),
  networkId: "mainnet",
  utxoMode: query.has("utxoMode"),
};
let isSettingsLoading = query.has("settingsLoading");
(window as unknown as { __loadSettings: () => void }).__loadSettings = () => {
  isSettingsLoading = false;
  settings = { ...settings };
  settingsListeners.forEach((listener) => listener());
};
const settingsListeners = new Set<() => void>();
const subscribeSettings = (listener: () => void) => {
  settingsListeners.add(listener);
  return () => {
    settingsListeners.delete(listener);
  };
};
export function useSettings() {
  return [
    useSyncExternalStore(subscribeSettings, () => settings),
    async (change: (prev: typeof settings) => typeof settings) => {
      // dropped without a word, like hooks/useStorageState does
      if (isSettingsLoading) return;
      settings = change(settings);
      settingsListeners.forEach((listener) => listener());
    },
    isSettingsLoading,
  ] as const;
}

// UTXO entry points on Home (tests/utxo-home.spec.ts). utxo=<JSON>: what the
// wallet knows of its UTXOs, unknown without it.
const utxoOverview = query.has("utxo")
  ? JSON.parse(query.get("utxo")!)
  : undefined;
export const useUtxoOverview = () => utxoOverview;
export const openUtxoPage = async (options?: unknown) => {
  const w = window as unknown as { __openedUtxo?: unknown[] };
  (w.__openedUtxo ??= []).push(options ?? {});
};
export const explorerAddressLinks = {
  mainnet: "https://explorer.kaspa.org/addresses/",
};

// Balances
export function useKaspaBalance() {
  return kas0 ? 0 : 100;
}
export function useTokenInfo(tick?: string) {
  if (!tick) return { data: undefined };
  return {
    data: {
      result: [
        tick === ISSUE_CA
          ? { ca: tick, name: ISSUE_NAME, dec: "8", mod: "issue" }
          : { tick, name: tick, dec: "8", mod: "mint" },
      ],
    },
  };
}
export function useTokenBalance() {
  return {
    data: { result: [{ balance: "100000000000", dec: "8" }] },
  };
}
export function useErc20Info(chainId: string, address: string) {
  return {
    chainId,
    address,
    symbol: "WKAS",
    name: "Wrapped KAS",
    decimals: 18,
  };
}
export function useErc20Balance() {
  if (erc20None) return { data: undefined };
  return { data: { balance: erc20Zero ? "0.0" : "1000" } };
}
export function useEvmKasBalance() {
  return { data: { balance: "1000" } };
}
export function useKcc20Tokens() {
  if (kcc20Loading) return { data: undefined, isLoading: true };
  if (kcc20Error) {
    return { data: undefined, isLoading: false, error: new Error("down") };
  }
  if (query.has("listed")) return { data: [listedToken], isLoading: false };
  return { data: [kcc20Token, kcc20ExtToken], isLoading: false };
}
// One kascov row: the History tab renders the list, not the explorer link.
export function useKcc20History() {
  const [size, setSize] = useState(1);
  const paged = !historyFallback || size > 1;
  const rows = query.has("historySend")
    ? [historyRows[0], sendRow]
    : historyRows;
  return {
    entries: paged ? rows : [],
    size,
    setSize,
    hasMore: !paged,
    isLoading: false,
    isLoadingMore: false,
    error: undefined,
    retry: () => {},
    unavailableReason: undefined,
    truncated: historyFallback && paged,
    truncatedReason: historyFallback && paged ? "events-cap" : undefined,
  };
}
const historyRows = [
  {
    id: "kcc20tx:0",
    txid: "kcc20tx",
    seq: 0,
    kind: "receive",
    amount: 100n,
    ambiguous: false,
    counterparty: "p2pkh:qsender",
    acceptingDaa: 1,
    timestampMs: Date.UTC(2026, 0, 1),
    approxTime: true,
  },
];
const sendRow = {
  id: "kcc20send:0",
  txid: "kcc20send",
  seq: 0,
  kind: "send",
  amount: 250n,
  ambiguous: false,
  counterparty: "p2pkh:qrecipient",
  acceptingDaa: 2,
  timestampMs: Date.UTC(2026, 0, 3),
  approxTime: true,
};
export function useDotkName() {
  return {
    lookup: {
      kind: "active",
      resolved: {
        address: notOwner ? "kaspa:qsomeoneelse" : OWNER,
        deedAddress: "kaspa:qdeed",
        records: {},
      },
    },
    isLoading: false,
    error: undefined,
  };
}

// Tab bodies and cards: placeholders, the tabs are not under test.
export function Tab() {
  return (
    <div
      data-testid="tab-body"
      className="shrink-0"
      style={{ height: tall ? 1000 : 40 }}
    />
  );
}
export function NameCard({ name }: { name: string }) {
  return (
    <div data-testid="name-card" style={{ height: tall ? 1000 : 40 }}>
      {name}
    </div>
  );
}

// Extension plumbing
export const captureException = () => {};
export const storage = {
  getItem: async () => null,
  setItem: async () => {},
  watch: () => () => {},
  defineItem: () => ({ getValue: async () => null, watch: () => () => {} }),
};
// lib/utils maps this enum at import time.
export const SighashType = {};

// The activity sheet's explorer link, as the real Settings screen exports it.
export const explorerTxLinks: Record<string, string> = {
  mainnet: "https://explorer.test/txs/",
};
export const kcc20TxLinks: Record<string, string> = {
  mainnet: "https://kascov.io/#/mainnet/tx/", // = Settings.kcc20TxLinks
};

// Dashboard asset list
export function useKaspaPrice() {
  return { kaspaPrice: 0.1 };
}
export function useCurrencyValue(amount: number) {
  return { amount, code: "USD" };
}
export function useTokenListByAddress() {
  return [
    { id: "KASPY", balance: "100000000", dec: "8" },
    { id: "NACHO", balance: "500000000", dec: "8" },
  ];
}
export function useKrc20Prices() {
  return { price: 0 };
}
export function useKrc20Logo() {
  return { logo: undefined };
}
export function useKcc20Price(token?: Kcc20Token) {
  // As the real hook: kascov's market needs the decimals to price a whole token.
  if (query.has("listed") && token?.meta?.decimals !== undefined)
    return { priceUsd: 0.0005 };
  return { priceUsd: undefined };
}
// The real module also exports the KRC-20 display fill; missing here, Rollup
// shims it to undefined and every KCC-20 render throws.
// ponytail: identity, the fill itself is covered by kcc20-history-attribution-unit.
export function useKrc20FilledToken<T>(token: T): T {
  return token;
}
// Mixed-case address, so the spec can pin the lowercased hide id.
export const ERC20_ASSET = {
  address: "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01",
  symbol: "WKAS",
  decimals: 18,
  chainId: "0x3173b",
} as const;
export function useErc20Assets() {
  return { assets: erc20 ? [ERC20_ASSET] : [] };
}
// The Manage Assets page reads every balance at once.
export function useErc20Balances() {
  return {
    data: erc20
      ? [
          {
            chainId: ERC20_ASSET.chainId,
            tokenAddress: ERC20_ASSET.address,
            balance: 1000,
          },
        ]
      : [],
  };
}
export function useEvmKasBalances() {
  return { data: {} };
}
// The real Dashboard around the asset list (/dashboard-home).
export const SideMenu = Tab;
export function useKeyring() {
  return { keyringLock: async () => {} };
}
export function useBackupWarning() {
  return { showWarning: false };
}
export function useTotalBalance() {
  return 0;
}
export function usePortfolioPerformance() {
  return { performance: 0, performanceInPercent: 0 };
}
export function useErc20Image() {
  return { logoUrl: undefined };
}
export function useAnalytics() {
  return new Proxy({}, { get: () => () => {} });
}

// Blockscout: the address transactions and token-transfers endpoints answer
// one page (no next_page_params), shaped like the live API. The owner is the
// address in the URL, so the native tx is a send and the transfer a receive.
// Every other URL goes to the real fetch.
export const EVM_TX_HASH = `0x${"a1".repeat(32)}`;
export const ERC20_TX_HASH = `0x${"b2".repeat(32)}`;
const EVM_NEW_TX_HASH = `0x${"c3".repeat(32)}`;
const EVM_OTHER = "0x2222222222222222222222222222222222222222";
const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = new URL(String(input instanceof Request ? input.url : input));
  const m = url.pathname.match(
    /\/api\/v2\/addresses\/(0x[0-9a-fA-F]{40})\/(transactions|token-transfers)$/,
  );
  if (!m) return realFetch(input, init);
  // Counted so a spec can see Retry hit the endpoint again.
  const w = window as unknown as { __evmHistoryCalls?: number };
  w.__evmHistoryCalls = (w.__evmHistoryCalls ?? 0) + 1;
  if (query.has("evmHistoryDown")) return new Response("down", { status: 500 });
  const [, owner, kind] = m;
  const timestamp = "2026-01-02T03:04:05.000000Z";
  if (query.has("evmHistoryCalls")) {
    await new Promise((r) => setTimeout(r, 300));
    const n = Number(url.searchParams.get("block_number") ?? 100);
    return Response.json({
      items: [
        {
          hash: `0x${n.toString(16).padStart(64, "0")}`,
          from: { hash: owner },
          to: { hash: EVM_OTHER },
          // window.__evmHistoryValue (set by a spec mid-test): pages from
          // here on move value, so they yield rows.
          value: (window as unknown as { __evmHistoryValue?: boolean })
            .__evmHistoryValue
            ? "1000000000000000000"
            : "0",
          fee: { type: "actual", value: "21000000000000" },
          status: "ok",
          result: "success",
          timestamp,
        },
      ],
      next_page_params: { block_number: n - 1 },
    });
  }
  // window.__evmHistoryNewTx (set by a spec mid-test): a newer 3 KAS send
  // lands on top, answered after 300 ms, as if just sent from this wallet.
  const fresh =
    kind === "transactions" &&
    !!(window as unknown as { __evmHistoryNewTx?: boolean }).__evmHistoryNewTx;
  if (fresh) await new Promise((r) => setTimeout(r, 300));
  const items =
    kind === "transactions"
      ? [
          ...(fresh
            ? [
                {
                  hash: EVM_NEW_TX_HASH,
                  from: { hash: owner },
                  to: { hash: EVM_OTHER },
                  value: "3000000000000000000",
                  fee: { type: "actual", value: "21000000000000" },
                  status: "ok",
                  result: "success",
                  timestamp: "2026-01-03T03:04:05.000000Z",
                },
              ]
            : []),
          {
            hash: EVM_TX_HASH,
            from: { hash: owner },
            to: { hash: EVM_OTHER },
            value: "1500000000000000000",
            fee: { type: "actual", value: "21000000000000" },
            status: "ok",
            result: "success",
            timestamp,
          },
        ]
      : [
          {
            transaction_hash: ERC20_TX_HASH,
            log_index: 7,
            from: { hash: EVM_OTHER },
            to: { hash: owner },
            token: {
              address_hash: url.searchParams.get("token") ?? EVM_OTHER,
              symbol: "WKAS",
              decimals: "18",
              type: "ERC-20",
            },
            total: { decimals: "18", value: "2500000000000000000" },
            type: "token_transfer",
            timestamp,
          },
        ];
  return Response.json({ items, next_page_params: null });
};
