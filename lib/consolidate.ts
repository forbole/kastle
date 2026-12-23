import {
  ConnectStrategy,
  createTransactions,
  estimateTransactions,
  getNetworkParams,
  IGeneratorSettingsObject,
  IUtxoEntry,
  payToAddressScript,
  PendingTransaction,
  RpcClient,
  type ScriptPublicKey,
} from "@/wasm/core/kaspa";
import { covenantSelect } from "@kronsdk/kron-sdk";
import { orderEntries } from "@/lib/sendFee";
import { isFragmentationError } from "@/lib/kaspa";
import { reportError, scrubReportText } from "@/lib/diagnostics";
import {
  signAndSubmitBatch,
  UnsignedInputsError,
} from "@/lib/wallet/transaction-batch";
import type { IWalletWithGetAddress } from "@/lib/wallet/wallet-interface";

// Moved to lib/diagnostics.ts; re-exported so existing importers keep working.
export {
  buildRoundReport,
  reportError,
  scrubReportText,
} from "@/lib/diagnostics";

// The Generator batches at 89 inputs of this shape; 80 leaves ~10% mass
// headroom so every chunk builds as a single transaction.
export const DEFAULT_INPUTS_PER_TRANSACTION = 80;

// Ledger signs at most two outputs per transaction.
const MAX_OUTPUTS = 2;

/**
 * How many DAA scores deep a coinbase output must be before the node lets it
 * be spent (1000 on mainnet and testnet-10).
 */
export const coinbaseMaturity = (networkId: string) =>
  maturityOf(networkId).coinbase;

/** How deep the SDK wants any other output before it is settled (100). */
export const userMaturity = (networkId: string) => maturityOf(networkId).user;

// read once per network: the classifier asks for every UTXO of the wallet
const maturities = new Map<string, { coinbase: bigint; user: bigint }>();
function maturityOf(networkId: string) {
  let maturity = maturities.get(networkId);
  if (!maturity) {
    const params = getNetworkParams(networkId);
    maturity = {
      coinbase: BigInt(params.coinbaseTransactionMaturityPeriodDaa),
      user: BigInt(params.userTransactionMaturityPeriodDaa),
    };
    maturities.set(networkId, maturity);
  }
  return maturity;
}

// The production node sits behind ws-rate-limiter: 10 messages per second per
// socket, burst 10, and a frame over the quota is dropped without a reply. The
// budget is 4 submits per second plus up to one getBalancesByAddresses per
// accepted transaction on this socket (WalletManagerContext, utxos-changed):
// about 8 messages per second on average, not at most. The balance reads follow
// the node's notifications, not the submits, so notifications arriving in a
// clump can exceed the quota; a submit dropped then ends as unconfirmed after
// SUBMIT_TIMEOUT_MS.
export const SUBMIT_MIN_INTERVAL_MS = 250;
// Submits that may go out back to back once the sweep has fallen behind its
// interval: 4, or 8 messages if their balance reads come at once, which a full
// burst allowance covers.
// A hidden tab's timers fire about once a second; the credit keeps the rate.
export const SUBMIT_BURST = 4;
// The WASM client fails an unanswered request by itself only after 60 to 65 s.
export const SUBMIT_TIMEOUT_MS = 20_000;
// The WASM client's connect() has no timeout of its own in a browser.
export const CONNECT_TIMEOUT_MS = 15_000;
// Rejections and timeouts in a row, with no success between them.
export const MAX_CONSECUTIVE_FAILURES = 3;
// How soon Cancel ends a wait on the node.
export const CANCEL_POLL_MS = 100;

export const SUBMIT_TIMEOUT_TEXT = `no answer from the node within ${SUBMIT_TIMEOUT_MS / 1000} s`;
export const UNCONFIRMED_NOTE =
  "Unconfirmed transactions were sent but the node did not answer. They may still be accepted, so their UTXOs are left out when you try again.";

export type ConsolidationPlan = {
  transactions: PendingTransaction[];
  // summary.fees summed across every chunk
  fee: bigint;
  inputCount: number;
  outputCount: number;
  // entries left out of the round: skippedCovenant + skippedImmature
  skipped: number;
  // covenant-bound (token state) or locked to another key's script
  skippedCovenant: number;
  // coinbase payouts not yet coinbaseMaturity DAA scores old
  skippedImmature: number;
  // the virtual DAA score was unavailable: coinbase maturity went unchecked
  maturityUnknown: boolean;
  // the changeAddress the round was planned for: every planned input pays it,
  // so only the key behind this address can sign the round
  ownerAddress: string;
};

/**
 * Whether the round may spend `entry`: plain KAS, locked to `address` itself
 * (the only script the wallet's key signs; any other input would go out with
 * an empty signature script), and not an immature coinbase. Maturity is
 * skipped when `virtualDaaScore` is unknown.
 */
export function isConsolidatableEntry(
  entry: IUtxoEntry,
  address: string,
  networkId: string,
  virtualDaaScore?: bigint,
): boolean {
  return (
    classifyEntry(entry, address, networkId, virtualDaaScore) === "spendable"
  );
}

type EntryClass = "spendable" | "covenant" | "immature";

function classifyEntry(
  entry: IUtxoEntry,
  address: string,
  networkId: string,
  virtualDaaScore?: bigint,
): EntryClass {
  if (
    covenantSelect.normalizedCovenantId(
      (entry as { covenantId?: string }).covenantId,
    )
  ) {
    return "covenant";
  }
  // hex case differs between sources (node JSON vs WASM): compare lowercased
  if (
    entry.scriptPublicKey?.script?.toLowerCase() !==
    payToAddressScript(address).script.toLowerCase()
  ) {
    return "covenant";
  }
  if (
    entry.isCoinbase &&
    virtualDaaScore !== undefined &&
    virtualDaaScore - BigInt(entry.blockDaaScore) < coinbaseMaturity(networkId)
  ) {
    return "immature";
  }
  return "spendable";
}

/** How the entries split, reported even when no plan is needed. */
export type EntryScreen = {
  spendable: number;
  skippedCovenant: number;
  skippedImmature: number;
  maturityUnknown: boolean;
};

async function readVirtualDaaScore(
  rpcClient?: Pick<RpcClient, "getBlockDagInfo">,
): Promise<bigint | undefined> {
  if (!rpcClient) return undefined;
  try {
    return BigInt((await rpcClient.getBlockDagInfo()).virtualDaaScore);
  } catch (error) {
    console.warn("getBlockDagInfo failed; coinbase maturity unchecked", error);
    return undefined;
  }
}

export class ConsolidationError extends Error {
  constructor(
    readonly code:
      | "no-entries"
      | "too-few-selected"
      | "fee-exceeds-amount"
      | "utxo-query-failed"
      | "chunk-batched"
      | "too-many-outputs",
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

/**
 * The signer's key does not own the address the round was planned for. It
 * would leave every input with an empty signature script (hot wallet) or a
 * wrong signature (Ledger), so nothing is signed or sent.
 */
export class SignerMismatchError extends Error {
  constructor() {
    super(
      "This account's signing key does not match the address its funds are held at, so Optimize funds cannot sign them. Nothing was signed or sent.",
    );
    this.name = "SignerMismatchError";
  }
}

/** The signer could not report its address (locked keyring, Ledger gone). */
export class SignerUnavailableError extends Error {
  constructor(cause: unknown) {
    super(
      "Could not read the signing key's address, so ownership of the funds could not be checked. Nothing was signed or sent.",
      { cause: scrubReportText(String(cause)) },
    );
    this.name = "SignerUnavailableError";
  }
}

export const sameScript = (a: ScriptPublicKey, b: ScriptPublicKey) =>
  a.version === b.version && a.script.toLowerCase() === b.script.toLowerCase();

/**
 * Throws unless `signer` signs for `ownerAddress`: the address the signer
 * derives from its own key must lock to the same script. A `getAddress`
 * rejection throws SignerUnavailableError, never a pass.
 */
export async function assertSignerOwnsAddress(
  signer: Pick<IWalletWithGetAddress, "getAddress">,
  ownerAddress: string,
): Promise<void> {
  let signerAddress: string;
  try {
    signerAddress = await signer.getAddress();
  } catch (cause) {
    throw new SignerUnavailableError(cause);
  }
  const owner = payToAddressScript(ownerAddress);
  let signerScript: ScriptPublicKey;
  try {
    signerScript = payToAddressScript(signerAddress);
  } catch {
    throw new SignerMismatchError();
  }
  if (!sameScript(signerScript, owner)) throw new SignerMismatchError();
}

/**
 * Plans one consolidation round: entries ordered largest first, split into
 * disjoint chunks of `inputsPerTransaction`, each swept to `changeAddress`.
 *
 * The Generator sweeps only when `outputs` and `priorityFee` are both absent.
 * `outputs: []` is a zero-amount payment that spends a single input, and any
 * priorityFee, 0n included, throws "Fees::SenderPays or Fees::ReceiverPays are
 * not allowed in sweep transactions".
 *
 * Only entries `isConsolidatableEntry` accepts for `changeAddress` are
 * planned; the rest are counted in `skipped`. Coinbase maturity reads the
 * virtual DAA score from `rpcClient` once; without it the plan still builds,
 * flagged `maturityUnknown`.
 *
 * Returns undefined when the spendable entries already fit in a single
 * transaction.
 */
export async function planConsolidation(
  args: Parameters<typeof planConsolidationRound>[0],
): Promise<ConsolidationPlan | undefined> {
  return (await planConsolidationRound(args)).plan;
}

/**
 * `planConsolidation`, plus how the entries split: the screen names the
 * dropped entries even when `plan` is undefined.
 */
export async function planConsolidationRound({
  entries,
  changeAddress,
  networkId,
  inputsPerTransaction = DEFAULT_INPUTS_PER_TRANSACTION,
  rpcClient,
}: {
  entries: readonly IUtxoEntry[];
  changeAddress: string;
  networkId: string;
  inputsPerTransaction?: number;
  rpcClient?: Pick<RpcClient, "getBlockDagInfo">;
}): Promise<{ plan: ConsolidationPlan | undefined; screen: EntryScreen }> {
  if (!entries.length) {
    throw new ConsolidationError("no-entries", "No UTXOs to consolidate");
  }
  const virtualDaaScore = await readVirtualDaaScore(rpcClient);
  const spendable: IUtxoEntry[] = [];
  let skippedCovenant = 0;
  let skippedImmature = 0;
  for (const entry of entries) {
    const kind = classifyEntry(
      entry,
      changeAddress,
      networkId,
      virtualDaaScore,
    );
    if (kind === "spendable") spendable.push(entry);
    else if (kind === "covenant") skippedCovenant++;
    else skippedImmature++;
  }
  const screen: EntryScreen = {
    spendable: spendable.length,
    skippedCovenant,
    skippedImmature,
    maturityUnknown: virtualDaaScore === undefined,
  };
  if (spendable.length <= inputsPerTransaction) {
    return { plan: undefined, screen };
  }

  const ordered = orderEntries(spendable);
  const transactions: PendingTransaction[] = [];
  let fee = 0n;
  let inputCount = 0;

  for (let start = 0; start < ordered.length; start += inputsPerTransaction) {
    const chunk = ordered.slice(start, start + inputsPerTransaction);
    // A lone remainder is already one UTXO: the Generator builds nothing for
    // it, so it stays out of the round.
    if (chunk.length === 1) break;
    // The typings require `outputs`; omitting it is what selects a sweep.
    const built = await createTransactions({
      entries: chunk,
      changeAddress,
      networkId,
    } as unknown as IGeneratorSettingsObject);
    if (built.transactions.length !== 1) {
      throw new ConsolidationError(
        "chunk-batched",
        `Chunk of ${chunk.length} inputs built ${built.transactions.length} transactions`,
      );
    }
    const [transaction] = built.transactions;
    const outputs = transaction.transaction.outputs.length;
    if (outputs > MAX_OUTPUTS) {
      throw new ConsolidationError(
        "too-many-outputs",
        `Chunk transaction has ${outputs} outputs`,
      );
    }
    transactions.push(transaction);
    fee += built.summary.fees;
    inputCount += chunk.length;
  }

  return {
    plan: {
      transactions,
      fee,
      inputCount,
      outputCount: transactions.length,
      skipped: skippedCovenant + skippedImmature,
      skippedCovenant,
      skippedImmature,
      maturityUnknown: screen.maturityUnknown,
      ownerAddress: changeAddress,
    },
    screen,
  };
}

/**
 * What a UTXO can be used for, by the first rule that holds:
 * - `unsupported`: carries token state (a covenant id), or is locked to a
 *   script none of the account's keys sign. Never listed, never planned.
 * - `inUse`: an input of a combine this wallet already sent.
 * - `maturing`: a coinbase the node does not let anyone spend yet.
 * - `pending`: received so recently that a DAG reorder can still undo it.
 */
export type UtxoStatus =
  | "available"
  | "pending"
  | "maturing"
  | "inUse"
  | "unsupported";

const scriptHex = (address: string) =>
  payToAddressScript(address).script.toLowerCase();

/** Lowercased script hex of every address: the scripts this account's keys sign. */
export function ownScriptSet(addresses: readonly string[]): Set<string> {
  return new Set(addresses.map(scriptHex));
}

export function classifyUtxoEntry(
  entry: IUtxoEntry,
  {
    ownScripts,
    networkId,
    virtualDaaScore,
    inUse,
  }: {
    ownScripts: ReadonlySet<string>;
    networkId: string;
    // undefined: maturing and pending cannot be told, such an entry is available
    virtualDaaScore?: bigint;
    // outpoint keys
    inUse?: ReadonlySet<string>;
  },
): UtxoStatus {
  if (
    covenantSelect.normalizedCovenantId(
      (entry as { covenantId?: string }).covenantId,
    )
  ) {
    return "unsupported";
  }
  // hex case differs between sources (node JSON vs WASM): compare lowercased
  const script = entry.scriptPublicKey?.script?.toLowerCase();
  if (!script || !ownScripts.has(script)) return "unsupported";
  if (inUse?.has(outpointKey(entry.outpoint))) return "inUse";
  if (virtualDaaScore !== undefined) {
    const depth = virtualDaaScore - BigInt(entry.blockDaaScore);
    if (entry.isCoinbase) {
      if (depth < coinbaseMaturity(networkId)) return "maturing";
    } else if (depth < userMaturity(networkId)) {
      return "pending";
    }
  }
  return "available";
}

export type CombineArgs = {
  // of every watched address
  entries: readonly IUtxoEntry[];
  // outpoint keys (outpointKey)
  selected: readonly string[];
  // every address whose UTXOs the account can sign
  accountAddresses: readonly string[];
  // where the combined UTXOs go: the only address a send spends from
  changeAddress: string;
  networkId: string;
  // outpoint keys of combines already sent
  inUse?: readonly string[];
  // given: no RPC. Absent: read once from rpcClient
  virtualDaaScore?: bigint;
  rpcClient?: Pick<RpcClient, "getBlockDagInfo">;
  inputsPerTransaction?: number;
};

export type CombineEstimate = {
  fee: bigint;
  // sum of the planned inputs
  amount: bigint;
  inputCount: number;
  // UTXOs left from them: one per transaction
  resultCount: number;
  // distinct input scripts
  addressCount: number;
  // an input is not locked to changeAddress
  spansOtherAddresses: boolean;
  // selected but not planned: gone, or no longer available
  dropped: number;
  // the virtual DAA score was unavailable: maturity went unchecked
  maturityUnknown: boolean;
};

export type CombinePlan = CombineEstimate & {
  transactions: PendingTransaction[];
  // the changeAddress the combine was planned for
  ownerAddress: string;
  // one per transaction, in the same order
  parts: {
    // the transaction's id
    id: string;
    inputKeys: string[];
    // sum of its inputs
    amount: bigint;
    fee: bigint;
    mass: bigint;
  }[];
};

const sumAmounts = (entries: readonly IUtxoEntry[]) =>
  entries.reduce((sum, entry) => sum + BigInt(entry.amount), 0n);

/**
 * The selected entries that are still available, split into chunks of at most
 * `inputsPerTransaction`. The chunks are striped over the entries ordered
 * largest first: their sizes differ by at most one, so none is a lone UTXO, and
 * each gets large and small ones, so a chunk of dust alone is unlikely.
 */
async function prepareCombine({
  entries,
  selected,
  accountAddresses,
  changeAddress,
  networkId,
  inUse,
  virtualDaaScore,
  rpcClient,
  inputsPerTransaction = DEFAULT_INPUTS_PER_TRANSACTION,
}: CombineArgs): Promise<{
  chunks: IUtxoEntry[][];
  shape: Omit<CombineEstimate, "fee">;
}> {
  const daa = virtualDaaScore ?? (await readVirtualDaaScore(rpcClient));
  const context = {
    ownScripts: ownScriptSet(accountAddresses),
    networkId,
    virtualDaaScore: daa,
    inUse: new Set(inUse),
  };
  const byKey = new Map(entries.map((e) => [outpointKey(e.outpoint), e]));
  const wanted = [...new Set(selected)];
  const picked = wanted.flatMap((key) => {
    const entry = byKey.get(key);
    return entry && classifyUtxoEntry(entry, context) === "available"
      ? [entry]
      : [];
  });
  if (picked.length < 2) {
    throw new ConsolidationError(
      "too-few-selected",
      "Fewer than 2 of the selected UTXOs can be combined",
    );
  }
  const ordered = orderEntries(picked);
  const count = Math.ceil(ordered.length / inputsPerTransaction);
  const chunks = Array.from({ length: count }, (_, chunk) =>
    ordered.filter((_, i) => i % count === chunk),
  );
  const scripts = new Set(
    picked.map((entry) => entry.scriptPublicKey.script.toLowerCase()),
  );
  const changeScript = scriptHex(changeAddress);
  return {
    chunks,
    shape: {
      amount: sumAmounts(picked),
      inputCount: picked.length,
      resultCount: count,
      addressCount: scripts.size,
      spansOtherAddresses: [...scripts].some((s) => s !== changeScript),
      dropped: wanted.length - picked.length,
      maturityUnknown: daa === undefined,
    },
  };
}

/**
 * The settings of one sweep. The Generator sweeps only when `outputs` and
 * `priorityFee` are both absent: `outputs: []` is a zero-amount payment that
 * spends a single input, and any priorityFee, 0n included, throws
 * "Fees::SenderPays or Fees::ReceiverPays are not allowed in sweep
 * transactions". The typings require `outputs`, hence the cast.
 */
export const sweepSettings = (
  entries: readonly IUtxoEntry[],
  changeAddress: string,
  networkId: string,
) =>
  ({
    entries,
    changeAddress,
    networkId,
  }) as unknown as IGeneratorSettingsObject;

/** A sweep the Generator refuses because its fee is not below its total. */
const asCombineError = (error: unknown) =>
  isFragmentationError(error)
    ? new ConsolidationError(
        "fee-exceeds-amount",
        "The network fee is higher than the amount of the selected UTXOs",
        { cause: error },
      )
    : error;

const assertOneTransaction = (inputs: number, transactions: number) => {
  if (transactions === 1) return;
  throw new ConsolidationError(
    "chunk-batched",
    `Chunk of ${inputs} inputs built ${transactions} transactions`,
  );
};

/** Counts and fee of a combine. Builds no transaction. */
export async function estimateCombine(
  args: CombineArgs,
): Promise<CombineEstimate> {
  const { chunks, shape } = await prepareCombine(args);
  let fee = 0n;
  for (const chunk of chunks) {
    const summary = await estimateTransactions(
      sweepSettings(chunk, args.changeAddress, args.networkId),
    ).catch((error: unknown) => {
      throw asCombineError(error);
    });
    assertOneTransaction(chunk.length, summary.transactions);
    fee += summary.fees;
  }
  return { ...shape, fee };
}

/**
 * The transactions that combine the selected UTXOs, each a sweep of up to
 * `inputsPerTransaction` inputs into one output at `changeAddress`. The chunks
 * are disjoint, so no transaction depends on another.
 */
export async function planCombine(args: CombineArgs): Promise<CombinePlan> {
  const { chunks, shape } = await prepareCombine(args);
  const transactions: PendingTransaction[] = [];
  const parts: CombinePlan["parts"] = [];
  let fee = 0n;
  for (const chunk of chunks) {
    const built = await createTransactions(
      sweepSettings(chunk, args.changeAddress, args.networkId),
    ).catch((error: unknown) => {
      throw asCombineError(error);
    });
    assertOneTransaction(chunk.length, built.transactions.length);
    const [transaction] = built.transactions;
    const outputs = transaction.transaction.outputs.length;
    if (outputs > MAX_OUTPUTS) {
      throw new ConsolidationError(
        "too-many-outputs",
        `Chunk transaction has ${outputs} outputs`,
      );
    }
    transactions.push(transaction);
    parts.push({
      id: transaction.id,
      inputKeys: chunk.map((entry) => outpointKey(entry.outpoint)),
      amount: sumAmounts(chunk),
      fee: built.summary.fees,
      mass: built.summary.mass,
    });
    fee += built.summary.fees;
  }
  return {
    ...shape,
    fee,
    transactions,
    parts,
    ownerAddress: args.changeAddress,
  };
}

// 0.1 KAS. A send's fee scales with its input count: the Generator charged
// 0.199 KAS for 174 inputs (MAX_SEND_RESERVE_KAS), so 0.1 KAS is a send that
// already spends ~80 inputs, one full consolidation chunk. Above it the user
// pays a sweep's worth of fee on every send; one round pays it once.
export const OPTIMIZE_FEE_THRESHOLD_SOMPI = 10_000_000n;

/**
 * Whether the send screen offers Optimize funds. A fragmentation error (the
 * Generator could not build the send) is offered to every wallet. A high fee
 * alone is not offered to Ledger: the send still works, and the round costs one
 * device approval per transaction.
 */
export function shouldOfferOptimize({
  planError,
  feeSompi,
  walletType,
}: {
  planError: unknown;
  feeSompi: bigint;
  walletType: string | undefined;
}): boolean {
  if (planError) return isFragmentationError(planError);
  return walletType !== "ledger" && feeSompi >= OPTIMIZE_FEE_THRESHOLD_SOMPI;
}

export type ConsolidationProgress = {
  submitted: number;
  // node rejected the signed transaction (for example a double spend of an
  // input still in the mempool): skipped, the round continues
  rejected: number;
  // sent, but the node had not answered when the wait timed out, Cancel ended
  // it or the client lost the connection (isUnknownSubmitOutcome): the node may
  // still accept the transaction
  unconfirmed: number;
  // the unconfirmed ones that hit SUBMIT_TIMEOUT_MS
  submitTimeouts: number;
  // fees of the submitted transactions only, never of an unconfirmed one
  feePaid: bigint;
  // outpoints of the submitted and unconfirmed transactions' inputs: a retry
  // drops them, the UTXO index lists them until the node accepts the spend
  spentOutpoints: string[];
  // ids of the accepted transactions, in order
  transactionIds: string[];
  // ids of the ones sent without an answer
  unconfirmedTransactionIds: string[];
  // the text of the last rejection or lost connection, scrubbed and trimmed,
  // or SUBMIT_TIMEOUT_TEXT when the last failure was a timeout
  lastError?: string;
  // the slowest accepted submit, and the time spent on the send interval
  slowestSubmitMs: number;
  pacedWaitMs: number;
};

/** Why a round ended before its last transaction, other than Cancel. */
export type ConsolidationStop =
  // the first failure came before anything had landed
  | "first-failure"
  // MAX_CONSECUTIVE_FAILURES in a row
  | "failure-streak";

export type ConsolidationResult = ConsolidationProgress & {
  // the round stopped on Cancel: transactions were left to send, or the one in
  // flight had no answer yet
  cancelled: boolean;
  stopReason?: ConsolidationStop;
};

export type ConsolidationOutcome = "success" | "incomplete" | "cancelled-early";

/**
 * What the user is told once the round ends. "Funds Optimized" only when at
 * least one transaction landed, none was rejected or left unconfirmed and the
 * round ran to the end; a cancel before anything was sent paid nothing and is
 * not a failure. An unconfirmed transaction may still pay its fee.
 */
export function classifyConsolidation({
  submitted,
  rejected,
  unconfirmed = 0,
  cancelled,
  failed,
}: {
  submitted: number;
  rejected: number;
  unconfirmed?: number;
  cancelled: boolean;
  // a signing failure stopped the round
  failed: boolean;
}): ConsolidationOutcome {
  if (
    submitted > 0 &&
    rejected === 0 &&
    unconfirmed === 0 &&
    !cancelled &&
    !failed
  ) {
    return "success";
  }
  if (submitted === 0 && unconfirmed === 0 && cancelled && !failed) {
    return "cancelled-early";
  }
  return "incomplete";
}

/** One line for a finished round, in transactions (never UTXO counts). */
export function describeRound({
  submitted,
  rejected,
  unconfirmed = 0,
  total,
  feePaid,
  stopReason,
}: {
  submitted: number;
  rejected: number;
  unconfirmed?: number;
  total: number;
  feePaid: string;
  stopReason?: ConsolidationStop;
}): string {
  // an unconfirmed transaction was sent too, so "sent" would leave it out
  const sent = `${submitted} of ${total} transactions ${
    unconfirmed > 0 ? "accepted by the node" : "sent"
  }`;
  // never "nothing paid": the node may still accept an unconfirmed one
  if (submitted === 0 && unconfirmed > 0) {
    return `${sent} · stopped before any was confirmed · ${unconfirmed} unconfirmed`;
  }
  if (submitted === 0) {
    // all-rejected is reachable only by a one-transaction plan (N+1 inputs);
    // anything bigger stops at the first rejection (runConsolidation)
    // no rejection: signing or the reconnect failed before anything went out
    const what =
      rejected === 0
        ? "stopped before sending"
        : rejected === total
          ? `all ${total} rejected`
          : "stopped after the first rejection";
    return `${sent} · ${what} · nothing paid`;
  }
  return [
    sent,
    `${rejected} rejected`,
    ...(unconfirmed > 0 ? [`${unconfirmed} unconfirmed`] : []),
    ...(stopReason === "failure-streak"
      ? [`stopped after ${MAX_CONSECUTIVE_FAILURES} failures in a row`]
      : []),
    `fee paid ${feePaid} KAS`,
  ].join(" · ");
}

export const outpointKey = (outpoint: {
  transactionId: string;
  index: number;
}) => `${outpoint.transactionId}:${outpoint.index}`;

export const UTXO_QUERY_FAILED_MESSAGE =
  "Kastle could not read this wallet's UTXOs from the node, so nothing was planned and your funds were not touched. Retry in a moment.";

/**
 * The wallet's entries as the node lists them. `revalidate` (SWR's bound
 * mutate) resolves undefined when it produced no result: its fetch failed with
 * nothing cached, or the key went null (a reconnect) before anything was. That
 * is not an empty wallet, so `direct` is asked once, and only its answer
 * counts. No array from either throws "utxo-query-failed"; an empty array is
 * the node's answer and is returned as one.
 */
export async function readUtxoEntries(
  revalidate: () => Promise<IUtxoEntry[] | undefined>,
  direct: () => Promise<IUtxoEntry[] | undefined>,
): Promise<IUtxoEntry[]> {
  const revalidated = await revalidate();
  if (Array.isArray(revalidated)) return revalidated;
  let cause: unknown;
  const fetched = await direct().catch((error: unknown) => {
    cause = error;
    return undefined;
  });
  if (Array.isArray(fetched)) return fetched;
  throw new ConsolidationError(
    "utxo-query-failed",
    UTXO_QUERY_FAILED_MESSAGE,
    cause === undefined ? undefined : { cause },
  );
}

/**
 * The entries a round may spend: read from the node (`readUtxoEntries`),
 * never the cached set, minus the inputs a previous round already submitted.
 */
export async function loadLiveEntries(
  read: () => Promise<readonly IUtxoEntry[]>,
  spentOutpoints: readonly string[] = [],
): Promise<IUtxoEntry[]> {
  const spent = new Set(spentOutpoints);
  return (await read()).filter(
    (entry) => !spent.has(outpointKey(entry.outpoint)),
  );
}

/** The timers a round waits on; tests pass a virtual one. */
export type SweepClock = {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
};

// looked up at call time, so a page clock installed by a test is used
const realClock: SweepClock = {
  now: () => performance.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

type Waited<T> =
  | { kind: "settled"; value: T }
  | { kind: "threw"; error: unknown }
  | { kind: "timeout" }
  | { kind: "cancelled" };

/**
 * Waits for `work` (or only for the time, without it) at most `ms`, and no
 * longer than CANCEL_POLL_MS after `isCanceled` turns true. The first outcome
 * wins: work settling later is ignored, its rejection included.
 */
function waitFor<T>(
  work: Promise<T> | undefined,
  ms: number,
  isCanceled: () => boolean,
  clock: SweepClock,
): Promise<Waited<T>> {
  return new Promise((resolve) => {
    let done = false;
    let poll: unknown;
    const deadline = clock.setTimeout(() => finish({ kind: "timeout" }), ms);
    const finish = (outcome: Waited<T>) => {
      if (done) return;
      done = true;
      clock.clearTimeout(deadline);
      clock.clearTimeout(poll);
      resolve(outcome);
    };
    const pollCancel = () => {
      poll = clock.setTimeout(() => {
        if (isCanceled()) finish({ kind: "cancelled" });
        else pollCancel();
      }, CANCEL_POLL_MS);
    };
    pollCancel();
    work?.then(
      (value) => finish({ kind: "settled", value }),
      (error: unknown) => finish({ kind: "threw", error }),
    );
  });
}

/** Cancel came after signing and before the submit: nothing left the wallet. */
class NotSentError extends Error {}

/** The submit went out and the wait ended without the node's answer. */
class UnansweredSubmitError extends Error {
  constructor(readonly reason: "timeout" | "cancelled") {
    super(SUBMIT_TIMEOUT_TEXT);
  }
}

/**
 * What a submit rejects with when the WASM client gave up on the answer. Its
 * RPC methods put `RPC Server (remote error) -> ` before every error, the
 * node's refusals ("Rejected transaction ...") and these alike. Source:
 * workflow-rpc 0.18.0, each text present in assets/kaspa_bg.wasm.
 *
 * "WebSocket -> WebSocket is not connected" is left out on purpose: the client
 * raises it before it posts anything, so that transaction never went out.
 */
export const UNKNOWN_SUBMIT_OUTCOMES: readonly string[] = [
  // client/error.rs, what the client fails a pending request with
  "RPC request timeout",
  "WebSocket disconnected",
  "RPC: channel receive error",
  // client/error.rs, not raised by a submit today
  "RPC: channel send error",
  "Receiver ctl failure",
  // error.rs (ServerError), the server's end giving up on the call
  "RPC call timed out",
  "connection is closed",
];

/**
 * Whether a failed submit says nothing about the transaction: the node may have
 * accepted it. The whole text must match, so a node's reason that quotes one of
 * these is still a refusal.
 */
export function isUnknownSubmitOutcome(error: unknown): boolean {
  const text = String(error).replace(
    /^(?:Error: )?(?:RPC Server \(remote error\) -> )?/,
    "",
  );
  return UNKNOWN_SUBMIT_OUTCOMES.includes(text);
}

/**
 * Signs and submits each planned transaction on its own, stopping early when
 * `isCanceled` turns true. A signing failure (locked keyring, Ledger
 * rejection, inputs the signer left unsigned) throws; a submit rejection
 * increments `rejected` and continues, since the chunks are disjoint and the
 * next one does not depend on it. So does a submit whose outcome is unknown,
 * counted `unconfirmed`: the node left it unanswered for SUBMIT_TIMEOUT_MS, or
 * the client lost the connection first (isUnknownSubmitOutcome). It may still
 * be accepted, so its inputs join `spentOutpoints` and no retry spends them
 * again.
 *
 * Two failure rules stop the round: a first failure before anything landed,
 * since a transaction-wide refusal would only repeat on every remaining chunk,
 * and MAX_CONSECUTIVE_FAILURES in a row, since the node is not coming back.
 *
 * Submits are spaced for the node's rate limiter (SUBMIT_MIN_INTERVAL_MS).
 * Every wait on the node (reconnect, spacing, answer) is bounded and ends
 * within CANCEL_POLL_MS of a cancel; only the signer is waited for as long as
 * it takes.
 *
 * Before anything is signed, `signer` must own `ownerAddress` (the plan's
 * `ownerAddress`): otherwise SignerMismatchError, or SignerUnavailableError
 * when it cannot report its address. The check runs on the same signer object
 * that signs, so an account switch or legacy toggle since planning is caught.
 */
export async function runConsolidation(
  transactions: readonly PendingTransaction[],
  signer: Pick<IWalletWithGetAddress, "signTx" | "getAddress">,
  rpcClient: Pick<RpcClient, "submitTransaction"> &
    Partial<Pick<RpcClient, "isConnected" | "connect">>,
  {
    ownerAddress,
    isCanceled = () => false,
    onTransaction,
    clock = realClock,
  }: {
    ownerAddress: string;
    isCanceled?: () => boolean;
    onTransaction?: (progress: ConsolidationProgress) => void;
    clock?: SweepClock;
  },
): Promise<ConsolidationResult> {
  await assertSignerOwnsAddress(signer, ownerAddress);
  const progress: ConsolidationProgress = {
    submitted: 0,
    rejected: 0,
    unconfirmed: 0,
    submitTimeouts: 0,
    feePaid: 0n,
    spentOutpoints: [],
    transactionIds: [],
    unconfirmedTransactionIds: [],
    slowestSubmitMs: 0,
    pacedWaitMs: 0,
  };
  let cancelled = false;
  let stopReason: ConsolidationStop | undefined;
  let failureStreak = 0;

  // when the next submit is due at one per SUBMIT_MIN_INTERVAL_MS; it may go
  // out up to SUBMIT_BURST - 1 intervals early
  let nextSlot = -Infinity;
  const waitForSlot = async () => {
    const early = (SUBMIT_BURST - 1) * SUBMIT_MIN_INTERVAL_MS;
    const wait = nextSlot - early - clock.now();
    if (wait > 0) {
      const from = clock.now();
      await waitFor(undefined, wait, isCanceled, clock);
      progress.pacedWaitMs += clock.now() - from;
    }
    // also a cancel that came while the signer was signing
    if (isCanceled()) throw new NotSentError();
    nextSlot = Math.max(nextSlot, clock.now()) + SUBMIT_MIN_INTERVAL_MS;
  };
  const boundedRpc: Pick<RpcClient, "submitTransaction"> = {
    submitTransaction: async (request) => {
      await waitForSlot();
      const from = clock.now();
      const answer = await waitFor(
        rpcClient.submitTransaction(request),
        SUBMIT_TIMEOUT_MS,
        isCanceled,
        clock,
      );
      if (answer.kind === "threw") throw answer.error;
      if (answer.kind !== "settled") {
        throw new UnansweredSubmitError(answer.kind);
      }
      progress.slowestSubmitMs = Math.max(
        progress.slowestSubmitMs,
        clock.now() - from,
      );
      return answer.value;
    },
  };

  for (const pending of transactions) {
    if (isCanceled()) {
      cancelled = true;
      break;
    }
    // the context never hears a socket drop: ask the WASM client itself
    if (rpcClient.isConnected === false) {
      // Fallback: one attempt, where Retry would try forever. That attempt
      // still waits on the socket for as long as the browser does.
      const reconnect = await waitFor(
        (async () =>
          rpcClient.connect?.({ strategy: ConnectStrategy.Fallback }))(),
        CONNECT_TIMEOUT_MS,
        isCanceled,
        clock,
      );
      if (reconnect.kind === "cancelled") {
        cancelled = true;
        break;
      }
      if (reconnect.kind !== "settled") {
        // the short sentence for the user; the node's reason rides as cause
        throw new Error(
          "the node connection dropped; nothing further was sent",
          {
            cause:
              reconnect.kind === "threw"
                ? scrubReportText(String(reconnect.error))
                : `no answer to the reconnect within ${CONNECT_TIMEOUT_MS / 1000} s`,
          },
        );
      }
    }
    // the reconnect can settle before the next poll sees a cancel: a Ledger
    // must not ask for an approval after it
    if (isCanceled()) {
      cancelled = true;
      break;
    }
    let signed = false;
    const markSigned: Pick<IWalletWithGetAddress, "signTx"> = {
      signTx: async (transaction) => {
        const signedTransaction = await signer.signTx(transaction);
        signed = true;
        return signedTransaction;
      },
    };
    const markSpent = () => {
      progress.spentOutpoints = [
        ...progress.spentOutpoints,
        ...pending.transaction.inputs.map((input) =>
          outpointKey(input.previousOutpoint),
        ),
      ];
    };
    const markUnconfirmed = () => {
      progress.unconfirmed++;
      progress.unconfirmedTransactionIds = [
        ...progress.unconfirmedTransactionIds,
        pending.id,
      ];
      markSpent();
    };
    try {
      const ids = await signAndSubmitBatch([pending], markSigned, boundedRpc);
      progress.submitted++;
      progress.transactionIds = [...progress.transactionIds, ...ids];
      progress.feePaid += pending.feeAmount;
      markSpent();
      failureStreak = 0;
    } catch (error) {
      if (error instanceof NotSentError) {
        cancelled = true;
        break;
      }
      if (error instanceof UnansweredSubmitError) {
        markUnconfirmed();
        if (error.reason === "cancelled") {
          cancelled = true;
        } else {
          progress.submitTimeouts++;
          progress.lastError = SUBMIT_TIMEOUT_TEXT;
        }
      } else {
        // unsigned inputs are a local signing failure, never a node rejection
        if (!signed || error instanceof UnsignedInputsError) throw error;
        if (isUnknownSubmitOutcome(error)) {
          markUnconfirmed();
        } else {
          progress.rejected++;
        }
        progress.lastError = reportError(error);
      }
      failureStreak++;
      if (!cancelled && progress.submitted === 0) {
        stopReason = "first-failure";
      } else if (!cancelled && failureStreak >= MAX_CONSECUTIVE_FAILURES) {
        stopReason = "failure-streak";
      }
    }
    onTransaction?.({ ...progress });
    if (cancelled || stopReason) break;
  }
  return { ...progress, cancelled, ...(stopReason && { stopReason }) };
}

/** Focuses the Optimize funds tab when one is open, otherwise opens it. */
export async function openOptimizeFundsPage() {
  const url = new URL(browser.runtime.getURL("/popup.html"));
  const tabs = await browser.tabs.query({ url: url.toString() });
  url.hash = "/optimize-funds";
  const open = tabs.find((tab) => tab.url === url.toString());
  if (open?.id !== undefined) {
    await browser.tabs.update(open.id, { active: true });
    await browser.windows.update(open.windowId, { focused: true });
    return;
  }
  await browser.tabs.create({ url: url.toString() });
}
