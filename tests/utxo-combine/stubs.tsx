// The wallet, the node and the devices around the UTXO screens. One store
// drives them all, so a test can change what the node does in the middle of a
// combine. The node keeps the UTXO set: an accepted transaction moves it.
import { useSyncExternalStore } from "react";
import {
  addressFromScriptPublicKey,
  Mnemonic,
  payToAddressScript,
  PrivateKey,
  PublicKey,
  Transaction,
  type IUtxoEntry,
} from "@/wasm/core/kaspa";
import {
  HotWalletAccount,
  LegacyHotWalletAccount,
} from "@/lib/wallet/account/hot-wallet-account";
import type { ScriptOption } from "@/lib/wallet/wallet-interface";
import type { KaspaGetPublicKeysRequest } from "@/lib/service/handlers/kaspa/kaspa-get-public-keys";
import type { KaspaSignTransactionRequest } from "@/lib/service/handlers/kaspa/kaspa-sign-transaction";

export const NETWORK = "mainnet";
export const DAA_NOW = 10_000_000;
const NOW = Date.UTC(2026, 11, 1, 12);

/** `count` UTXOs of `sompi` each on key `key` of the account (0: its address). */
export type UtxoGroup = {
  count: number;
  sompi: number;
  key?: number;
  /** Index of the account that holds them, when it is not the opened one. */
  account?: number;
  daa?: number;
  isCoinbase?: boolean;
  covenantId?: string;
};

/** What a test sets before the page loads. */
export type HarnessConfig = {
  utxos?: UtxoGroup[];
  accountIndex?: number;
  /** The derivation behind the account's record. */
  isLegacy?: boolean;
  /** The wallet's own flag, when it says something else than the record. */
  isLegacyFlag?: boolean;
  /** The record names an address the recovery phrase cannot derive. */
  isForeign?: boolean;
  /** The keyring, or the Ledger, holds another recovery phrase. */
  hasOtherSeed?: boolean;
  /** The derivation is taken from the flag, as before 10e0bc6. */
  isPreFix?: boolean;
  isLedger?: boolean;
  isLedgerConnected?: boolean;
  /** The app has not read its wallets yet: no account. */
  isWalletLoading?: boolean;
  /** The app's context has a node; what the client's socket does is `node`'s. */
  isAppConnected?: boolean;
  /** USD per KAS; 0: not known. */
  price?: number;
  node?: Partial<NodeBehaviour>;
};

export type NodeBehaviour = {
  /** The client's own socket. The app's context does not follow it. */
  isConnected: boolean;
  /** Every getUtxosByAddresses rejects. */
  failsReads: boolean;
  /** Every getBlockDagInfo does. */
  failsDaa?: boolean;
  /** The next N do. */
  failNextReads?: number;
  /** The first read finds only this many UTXOs: the others arrive after it. */
  firstReadLists?: number;
  /** Read N answers once this is not N any more, with the list as it was. */
  holdReadAt?: number;
  /** Never answers read N or a later one. */
  hangReadsFrom?: number;
  /** Rejects submit N. */
  rejectAt?: number;
  /** Never answers submit N or a later one, and lists its inputs for ever. */
  hangFrom?: number;
  /** The connection drops once submit N is accepted, and cannot be reopened. */
  dropAfter?: number;
};

type SignRequest = {
  isLegacy: boolean;
  isSelfSweep: boolean;
  inputCount: number;
};

export type HarnessState = {
  accountIndex: number;
  isLegacy: boolean;
  isLegacyFlag: boolean;
  isForeign: boolean;
  hasOtherSeed: boolean;
  isPreFix: boolean;
  /** The keyring answers nothing. */
  isLocked: boolean;
  isLedger: boolean;
  isLedgerConnected: boolean;
  isWalletLoading: boolean;
  isAppConnected: boolean;
  price: number;
  node: NodeBehaviour;
  utxos: IUtxoEntry[];
  /** Signing request N waits for as long as this is N. */
  holdSignAt?: number;
  /** The user refuses on the Ledger. */
  refusesSign: boolean;
  /** Session storage takes nothing more. */
  isSessionFull: boolean;
  calls: {
    utxos: number;
    daa: number;
    dates: number;
    submit: number;
    connect: number;
  };
  /** What the background signer, or the Ledger, was asked to sign. */
  signed: SignRequest[];
  submitted: {
    id: string;
    inputs: string[];
    /** Inputs without a signature script. */
    unsigned: number;
    outputs: { address: string; sompi: string }[];
  }[];
  /** isLegacy of every other signing request, per method. */
  isLegacyBy: Record<string, boolean[]>;
  /** The Ledger's exchanges in order: "getPublicKeys:legacy", ... */
  ledgerLog: string[];
  // what lib/consolidate did (./consolidate-spy.ts); guards: "ok" or the error
  guards: string[];
  plans: {
    fee: string;
    inputCount: number;
    parts: { id: string; inputs: string[]; sompi: string; fee: string }[];
  }[];
  rounds: Record<string, string | number>[];
  openedTabs: string[];
  openedUtxoPages: unknown[];
  closed: number;
  reopenedPopup: number;
};

let state: HarnessState;
let version = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const useStore = () => useSyncExternalStore(subscribe, () => version);

export const getState = () => state;
export function update({
  node,
  ...patch
}: Partial<Omit<HarnessState, "node">> & { node?: Partial<NodeBehaviour> }) {
  state = { ...state, ...patch, node: { ...state.node, ...node } };
  version++;
  listeners.forEach((listener) => listener());
}

const PHRASE =
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
// another wallet's (BIP-39 test vector)
const OTHER_PHRASE =
  "legal winner thank year wave sausage worth useful legal winner thank yellow";
const FOREIGN_KEY =
  "c90fdaa22168c234c4c6628b80dc1cd129024e088a67cc74020bbea63b14e5c9";
const accountOf = (isLegacy: boolean, index: number, phrase: string) => {
  const seed = new Mnemonic(phrase).toSeed();
  return isLegacy
    ? new LegacyHotWalletAccount(seed, index)
    : new HotWalletAccount(seed, index);
};

// what the keyring, or the Ledger, answers with
const keyring = (isLegacy: boolean, index: number) => {
  if (state.isLocked) throw new Error("Keyring is locked");
  return accountOf(isLegacy, index, state.hasOtherSeed ? OTHER_PHRASE : PHRASE);
};

const derived = new Map<string, string[]>();
/** The addresses of account `index`, its own first. */
export function accountAddresses(
  index = state.accountIndex,
  { isLegacy, isForeign }: { isLegacy: boolean; isForeign: boolean } = state,
): string[] {
  if (isForeign) {
    const key = new PrivateKey(FOREIGN_KEY).toPublicKey();
    return [key.toAddress(NETWORK).toString()];
  }
  const id = `${isLegacy}:${index}`;
  let addresses = derived.get(id);
  if (!addresses) {
    addresses = accountOf(isLegacy, index, PHRASE)
      .getPublicKeys()
      .map((key) => new PublicKey(key).toAddress(NETWORK).toString());
    derived.set(id, addresses);
  }
  return addresses;
}

const utxo = (
  address: string,
  outpoint: { transactionId: string; index: number },
  amount: bigint,
  { daa = 1_000_000, isCoinbase = false, covenantId }: Partial<UtxoGroup> = {},
) => {
  const { version, script } = payToAddressScript(address);
  return {
    address,
    outpoint,
    amount,
    scriptPublicKey: { version, script },
    blockDaaScore: BigInt(daa),
    isCoinbase,
    // where a UtxoEntryReference has it
    ...(covenantId && { entry: { covenantId } }),
  } as unknown as IUtxoEntry;
};

export function initStore(config: HarnessConfig) {
  const { accountIndex = 0, isLegacy = false, isForeign = false } = config;
  let id = 0;
  state = {
    accountIndex,
    isLegacy,
    isLegacyFlag: config.isLegacyFlag ?? isLegacy,
    isForeign,
    hasOtherSeed: config.hasOtherSeed ?? false,
    isPreFix: config.isPreFix ?? false,
    isLocked: false,
    isLedger: config.isLedger ?? false,
    isLedgerConnected: config.isLedgerConnected ?? true,
    isWalletLoading: config.isWalletLoading ?? false,
    isAppConnected: config.isAppConnected ?? true,
    price: config.price ?? 0.5,
    node: { isConnected: true, failsReads: false, ...config.node },
    utxos: (config.utxos ?? []).flatMap((group) =>
      Array.from({ length: group.count }, () =>
        utxo(
          accountAddresses(group.account ?? accountIndex, {
            isLegacy,
            isForeign,
          })[group.key ?? 0],
          {
            transactionId: (++id).toString(16).padStart(64, "0"),
            index: 0,
          },
          BigInt(group.sompi),
          group,
        ),
      ),
    ),
    refusesSign: false,
    isSessionFull: false,
    calls: { utxos: 0, daa: 0, dates: 0, submit: 0, connect: 0 },
    signed: [],
    submitted: [],
    isLegacyBy: {},
    ledgerLog: [],
    guards: [],
    plans: [],
    rounds: [],
    openedTabs: [],
    openedUtxoPages: [],
    closed: 0,
    reopenedPopup: 0,
  };
}

const keyOf = (o: { transactionId: string; index: number }) =>
  `${o.transactionId}:${o.index}`;

const rpcClient = {
  url: "wss://stub.invalid",
  get isConnected() {
    return state.node.isConnected;
  },
  connect: async () => {
    state.calls.connect++;
    throw new Error("stub node: unreachable");
  },
  getBlockDagInfo: async () => {
    state.calls.daa++;
    if (state.node.failsDaa) {
      throw new Error(`stub node: no DAG info for ${accountAddresses()[0]}`);
    }
    return { virtualDaaScore: BigInt(DAA_NOW) };
  },
  getUtxosByAddresses: async (addresses: string[]) => {
    const nth = ++state.calls.utxos;
    const {
      failsReads,
      failNextReads = 0,
      isConnected,
      firstReadLists = Infinity,
      hangReadsFrom = Infinity,
    } = state.node;
    if (nth >= hangReadsFrom) return new Promise<never>(() => {});
    if (failNextReads > 0) state.node.failNextReads = failNextReads - 1;
    if (failsReads || failNextReads > 0 || !isConnected) {
      throw new Error(`stub node: request timed out for ${addresses[0]}`);
    }
    const asked = new Set(addresses);
    const entries = state.utxos
      .slice(0, nth === 1 ? firstReadLists : undefined)
      .filter((e) => asked.has(String(e.address)));
    while (state.node.holdReadAt === nth) {
      await new Promise((r) => setTimeout(r, 10));
    }
    return { entries };
  },
  getDaaScoreTimestampEstimate: async ({
    daaScores,
  }: {
    daaScores: bigint[];
  }) => {
    state.calls.dates++;
    return {
      timestamps: daaScores.map((daa) =>
        BigInt(NOW - (DAA_NOW - Number(daa)) * 100),
      ),
    };
  },
  submitTransaction: async ({ transaction }: { transaction: Transaction }) => {
    const nth = ++state.calls.submit;
    const { rejectAt, hangFrom = Infinity, dropAfter } = state.node;
    const inputs = transaction.inputs.map((i) => keyOf(i.previousOutpoint));
    const outputs = transaction.outputs.map((output) => ({
      address: String(
        addressFromScriptPublicKey(output.scriptPublicKey, NETWORK),
      ),
      sompi: output.value.toString(),
    }));
    state.submitted.push({
      id: transaction.id,
      inputs,
      unsigned: transaction.inputs.filter((i) => !i.signatureScript?.length)
        .length,
      outputs,
    });
    if (nth === rejectAt) throw new Error("rejected by the stub node");
    if (nth >= hangFrom) return new Promise<never>(() => {});
    const spent = new Set(inputs);
    update({
      node: { isConnected: nth !== dropAfter },
      utxos: [
        ...state.utxos.filter((e) => !spent.has(keyOf(e.outpoint))),
        ...outputs.map(({ address, sompi }, index) =>
          utxo(
            address,
            { transactionId: transaction.id, index },
            BigInt(sompi),
            { daa: DAA_NOW - 100 },
          ),
        ),
      ],
    });
    return { transactionId: transaction.id };
  },
};

export function useRpcClientStateful() {
  useStore();
  return { rpcClient, networkId: NETWORK, isConnected: state.isAppConnected };
}

// fresh objects every render, like the real provider
export function useWalletManager() {
  useStore();
  if (state.isWalletLoading) return { addresses: [], kaspaBalances: {} };
  // the watched addresses follow the flag, like the real provider's
  const all = accountAddresses();
  const addresses = state.isLegacyFlag ? all : all.slice(0, 1);
  const kaspaBalances: Record<string, number> = {};
  for (const { address, amount } of state.utxos) {
    const key = String(address);
    kaspaBalances[key] = (kaspaBalances[key] ?? 0) + Number(amount) / 1e8;
  }
  return {
    wallet: {
      id: "wallet-1",
      type: state.isLedger ? "ledger" : "mnemonic",
      isLegacyWalletEnabled: state.isLegacyFlag,
    },
    account: {
      address: addresses[0],
      index: state.accountIndex,
      name: `Account ${state.accountIndex}`,
    },
    addresses,
    kaspaBalances,
  };
}

async function answerSign(
  request: SignRequest,
  sign: () => Transaction | Promise<Transaction>,
) {
  const nth = state.signed.push(request);
  while (state.holdSignAt === nth) await new Promise((r) => setTimeout(r, 10));
  if (state.refusesSign) throw new Error("Rejected on the device");
  return sign();
}

const recordIsLegacy = (method: string, isLegacy: boolean) =>
  (state.isLegacyBy[method] ??= []).push(isLegacy);

/** As the background handler does it, message boundary included. */
export function useKaspaBackgroundSigner() {
  return {
    getPublicKeys: async ({
      accountIndex,
      isLegacy,
    }: KaspaGetPublicKeysRequest) => ({
      publicKeys: keyring(isLegacy, accountIndex).getPublicKeys(),
    }),
    signTransaction: async ({
      transactionJSON,
      scripts,
      accountIndex,
      isLegacy,
      networkId,
      selfSweep,
    }: KaspaSignTransactionRequest) => {
      const account = keyring(isLegacy, accountIndex);
      const transaction = Transaction.deserializeFromSafeJSON(transactionJSON);
      const signed = await answerSign(
        {
          isLegacy,
          isSelfSweep: !!selfSweep,
          inputCount: transaction.inputs.length,
        },
        () =>
          selfSweep
            ? account.signSelfSweep(transaction, networkId)
            : account.signTx(transaction, scripts),
      );
      return { signedTransactionJSON: signed.serializeToSafeJSON() };
    },
    signInputDigest: async ({ isLegacy }: { isLegacy: boolean }) => {
      recordIsLegacy("signInputDigest", isLegacy);
      return { signatureHex: "00" };
    },
    signBraidDeposit: async ({ isLegacy }: { isLegacy: boolean }) => {
      recordIsLegacy("signBraidDeposit", isLegacy);
      return { signatures: [] };
    },
    signMessage: async ({ isLegacy }: { isLegacy: boolean }) => {
      recordIsLegacy("signMessage", isLegacy);
      return { signedMessage: "" };
    },
  };
}

class LedgerDevice {
  constructor(
    private readonly isLegacy: boolean,
    private readonly index: number,
  ) {}
  private exchange(what: string) {
    state.ledgerLog.push(`${what}:${this.isLegacy ? "legacy" : "standard"}`);
    return keyring(this.isLegacy, this.index);
  }
  getPublicKeys = async () => this.exchange("getPublicKeys").getPublicKeys();
  getPublicKey = async () => this.exchange("getPublicKey").getPublicKey();
  signTx = async (tx: Transaction, scripts?: ScriptOption[]) => {
    const account = this.exchange("signTx");
    return answerSign(
      {
        isLegacy: this.isLegacy,
        isSelfSweep: false,
        inputCount: tx.inputs.length,
      },
      () => account.signTx(tx, scripts),
    );
  };
}
export class AccountFactory {
  createFromLedger = (_transport: unknown, index = 0) =>
    new LedgerDevice(false, index);
}
export class LegacyAccountFactory {
  createFromLedger = (_transport: unknown, index = 0) =>
    new LedgerDevice(true, index);
}
export function useLedgerTransport() {
  useStore();
  return {
    transport: state.isLedgerConnected ? {} : undefined,
    isAppOpen: state.isLedgerConnected,
  };
}

export function LedgerConnectForSign({
  onBack,
  onClose,
}: {
  onBack?: () => void;
  onClose?: () => void;
}) {
  return (
    <div data-testid="ledger-connect">
      <p>Connect your Ledger</p>
      <button onClick={onBack}>Back</button>
      <button onClick={onClose}>Close</button>
    </div>
  );
}

export function useExtensionUtils() {
  return {
    reopenPopup: async () => {
      state.reopenedPopup++;
    },
  };
}

export function useSettings() {
  return [{ hideBalances: false }, async () => {}] as const;
}

export function useKaspaPrice() {
  useStore();
  return { kaspaPrice: state.price };
}

export function useCurrencyValue(usdAmount: number) {
  return { amount: usdAmount, code: "USD" };
}

export async function openUtxoPage(options?: unknown) {
  state.openedUtxoPages.push(options);
}

export const explorerTxLinks = {
  mainnet: "https://explorer.kaspa.org/txs/",
};
export const explorerAddressLinks = {
  mainnet: "https://explorer.kaspa.org/addresses/",
};

// wxt/storage, kept across a page load like the browser's
const turn = () => new Promise((r) => setTimeout(r, 1));
export const storage = {
  getItem: async (key: string) => {
    await turn();
    return JSON.parse(localStorage.getItem(key) ?? "null");
  },
  setItem: async (key: string, value: unknown) => {
    await turn();
    if (state.isSessionFull && key.startsWith("session:")) {
      throw new Error("Session storage quota bytes exceeded.");
    }
    localStorage.setItem(key, JSON.stringify(value));
  },
  removeItem: async (key: string) => {
    await turn();
    localStorage.removeItem(key);
  },
};
