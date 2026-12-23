// The wallet, the node and the devices around the UTXO screens. One store
// drives them all, so a test can change what the node does in the middle of a
// combine. The node keeps the UTXO set: an accepted transaction moves it.
import { useSyncExternalStore } from "react";
import {
  Mnemonic,
  payToAddressScript,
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
  daa?: number;
  isCoinbase?: boolean;
  covenantId?: string;
};

/** What a test sets before the page loads. */
export type HarnessConfig = {
  utxos?: UtxoGroup[];
  isLegacy?: boolean;
  isLedger?: boolean;
  isLedgerConnected?: boolean;
  /** USD per KAS; 0: not known. */
  price?: number;
  node?: Partial<NodeBehaviour>;
};

export type NodeBehaviour = {
  /** The client's own socket. The app's context does not follow it. */
  isConnected: boolean;
  /** Every getUtxosByAddresses rejects. */
  failsReads: boolean;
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
  isLegacy: boolean;
  isLedger: boolean;
  isLedgerConnected: boolean;
  price: number;
  node: NodeBehaviour;
  utxos: IUtxoEntry[];
  /** Signing request N waits for as long as this is N. */
  holdSignAt?: number;
  /** The user refuses on the Ledger. */
  refusesSign: boolean;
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
const accountOf = (isLegacy: boolean, index = 0) => {
  const seed = new Mnemonic(PHRASE).toSeed();
  return isLegacy
    ? new LegacyHotWalletAccount(seed, index)
    : new HotWalletAccount(seed, index);
};

// both derivations' addresses, the account's own first
const known = new Map<boolean, string[]>();
export function accountAddresses(isLegacy = state.isLegacy): string[] {
  let addresses = known.get(isLegacy);
  if (!addresses) {
    addresses = accountOf(isLegacy)
      .getPublicKeys()
      .map((key) => new PublicKey(key).toAddress(NETWORK).toString());
    known.set(isLegacy, addresses);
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
    ...(covenantId && { covenantId }),
  } as unknown as IUtxoEntry;
};

export function initStore(config: HarnessConfig) {
  const isLegacy = config.isLegacy ?? false;
  const addresses = accountAddresses(isLegacy);
  let id = 0;
  state = {
    isLegacy,
    isLedger: config.isLedger ?? false,
    isLedgerConnected: config.isLedgerConnected ?? true,
    price: config.price ?? 0.5,
    node: { isConnected: true, failsReads: false, ...config.node },
    utxos: (config.utxos ?? []).flatMap((group) =>
      Array.from({ length: group.count }, () =>
        utxo(
          addresses[group.key ?? 0],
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
    calls: { utxos: 0, daa: 0, dates: 0, submit: 0, connect: 0 },
    signed: [],
    submitted: [],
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
    return { virtualDaaScore: BigInt(DAA_NOW) };
  },
  getUtxosByAddresses: async (addresses: string[]) => {
    state.calls.utxos++;
    if (state.node.failsReads || !state.node.isConnected) {
      throw new Error(`stub node: request timed out for ${addresses[0]}`);
    }
    const asked = new Set(addresses);
    return { entries: state.utxos.filter((e) => asked.has(String(e.address))) };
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
      address:
        accountAddresses().find(
          (a) => payToAddressScript(a).script === output.scriptPublicKey.script,
        ) ?? "unknown",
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
  return { rpcClient, networkId: NETWORK, isConnected: true };
}

// fresh objects every render, like the real provider
export function useWalletManager() {
  useStore();
  const addresses = accountAddresses();
  const kaspaBalances: Record<string, number> = {};
  for (const { address, amount } of state.utxos) {
    const key = String(address);
    kaspaBalances[key] = (kaspaBalances[key] ?? 0) + Number(amount) / 1e8;
  }
  return {
    wallet: {
      id: "wallet-1",
      type: state.isLedger ? "ledger" : "mnemonic",
      isLegacyWalletEnabled: state.isLegacy,
    },
    account: { address: addresses[0], index: 0, name: "Account 0" },
    addresses: [...addresses],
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

/** As the background handler does it, message boundary included. */
export function useKaspaBackgroundSigner() {
  return {
    getPublicKeys: async ({
      accountIndex,
      isLegacy,
    }: KaspaGetPublicKeysRequest) => ({
      publicKeys: accountOf(isLegacy, accountIndex).getPublicKeys(),
    }),
    signTransaction: async ({
      transactionJSON,
      scripts,
      accountIndex,
      isLegacy,
      networkId,
      selfSweep,
    }: KaspaSignTransactionRequest) => {
      const account = accountOf(isLegacy, accountIndex);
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
  };
}

class LedgerDevice {
  constructor(
    private readonly isLegacy: boolean,
    private readonly index: number,
  ) {}
  getPublicKeys = async () =>
    accountOf(this.isLegacy, this.index).getPublicKeys();
  getPublicKey = async () =>
    accountOf(this.isLegacy, this.index).getPublicKey();
  signTx = (tx: Transaction, scripts?: ScriptOption[]) =>
    answerSign(
      {
        isLegacy: this.isLegacy,
        isSelfSweep: false,
        inputCount: tx.inputs.length,
      },
      () => accountOf(this.isLegacy, this.index).signTx(tx, scripts),
    );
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
    localStorage.setItem(key, JSON.stringify(value));
  },
  removeItem: async (key: string) => {
    await turn();
    localStorage.removeItem(key);
  },
};
