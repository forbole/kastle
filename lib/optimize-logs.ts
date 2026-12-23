import { buildDiagnosticReport, scrubReportText } from "@/lib/diagnostics";

/**
 * "Copy logs" for Optimize funds: one report for every surface the flow can
 * fail on (plan error, cancelled before the first transaction, an incomplete
 * sweep, and the token-operation-failed page it navigates to).
 *
 * The screen fills an `OptimizeRunLog` as the run goes, so a partial report is
 * the normal case: a field the run never reached stays undefined, is left out
 * of the JSON and is named in `absent`. Zero and false only appear when the
 * run actually saw them.
 *
 * What is scrubbed, and what is never collected:
 * - Every string, in the report and in the fallback, passes scrubReportText:
 *   runs of 64+ hex (private keys, txids, signatures, serialised signed
 *   transactions), xprv/kprv extended keys, runs of 12+ BIP-39 words
 *   (recovery phrases), and Kaspa and EVM addresses. buildDiagnosticReport
 *   also redacts any field whose name looks secret (seed, mnemonic, private
 *   key, password...) whatever its value.
 * - The RPC URL keeps scheme, host and path only: credentials, query and
 *   fragment (where an auth token rides) are dropped and a token-like path
 *   segment is redacted (`safeRpcUrl`).
 * - Never collected at all: PIN or password, auth tokens, recovery phrase,
 *   private keys, signed transaction bytes, outpoints, txids and full
 *   addresses (only the network prefix and the last 6 characters).
 * A field that cannot be read or scrubbed is left out and named in `omitted`.
 */

export type OptimizeFlow = "plan" | "cancelled" | "sweep" | "combine";

/** Where the run was when it stopped. */
export type OptimizeStage =
  | "plan:signer-check"
  | "plan:utxo-query"
  | "plan:build"
  | "plan:done"
  | "sweep:signer-check"
  | "sweep:sign-submit"
  | "sweep:ended"
  | "combine:signer-check"
  | "combine:sign-submit"
  | "combine:ended";

export type OptimizeRunLog = {
  stage?: OptimizeStage;
  // where the combine runs. Set by the combine screens only: it is also what
  // names their reports utxo-combine-*
  surface?: "popup" | "tab";
  extensionVersion?: string;
  wasmVersion?: string;
  networkId?: string;
  // raw: reduced by safeRpcUrl when the report is built
  rpcUrl?: string;
  walletType?: "ledger" | "hot";
  accountIndex?: number;
  isLegacyWalletEnabled?: boolean;
  // the network prefix and the last characters tell a wrong address apart
  addressPrefix?: string;
  addressTail?: string;
  // the planning-time ownership check; "deferred": a Ledger without a signer
  // plans unchecked and runConsolidation checks before signing
  signerCheck?: "ok" | "mismatch" | "unavailable" | "deferred";
  // "threw" until the query resolves; "no-data": SWR's mutate resolved
  // undefined (the fetch failed, or the key went null, with nothing cached)
  utxoQuery?: "not-run" | "threw" | "no-data" | "ok";
  // the one direct getUtxosByAddresses made only after utxoQuery "no-data":
  // "threw" if it rejected, "no-data" if it listed no entries array
  utxoFallback?: "threw" | "no-data" | "ok";
  // entries the answering read listed: the revalidation, else the fallback
  fetchedCount?: number;
  spentOutpointsCount?: number;
  // fetchedCount minus the entries a previous round already spent
  liveCount?: number;
  // token state and other keys' UTXOs: counted, never listed or planned
  unsupportedCount?: number;
  // ticked, and of those the ones gone or no longer available at the fresh read
  selectedCount?: number;
  droppedCount?: number;
  // addresses the planned inputs sit on, and whether that needs more than key 0
  addressCount?: number;
  selfSweep?: boolean;
  // spendable entries at or below this already fit in one transaction
  planThreshold?: number;
  // ConsolidationError code: "no-entries" (the node listed none),
  // "utxo-query-failed" (no read answered), ...
  code?: string;
  // the plan
  total?: number;
  planFee?: string;
  inputCount?: number;
  outputCount?: number;
  // only the entries the round could spend; skipped stay as they are
  entriesBefore?: number;
  skipped?: number;
  skippedCovenant?: number;
  skippedImmature?: number;
  maturityUnknown?: boolean;
  // the sweep. signerMatchesPlan: undefined when the check could not run
  signerMatchesPlan?: boolean;
  // the derivation the signer used (undefined: its key could not be read).
  // Up to and including 2.63.1 this field held the wallet flag, which can
  // name the other derivation; the flag is its own field.
  isLegacy?: boolean;
  submitted?: number;
  rejected?: number;
  // sent without an answer: timed out (submitTimeouts), cancelled in flight, or
  // the connection was lost (lastError names it)
  unconfirmed?: number;
  submitTimeouts?: number;
  feePaid?: string;
  cancelled?: boolean;
  // why the sweep ended. "first-failure" and "failure-streak" are
  // runConsolidation's stop rules; "error": a sign or reconnect failure threw
  stopReason?:
    | "completed"
    | "cancelled"
    | "first-failure"
    | "failure-streak"
    | "error";
  // describeRound's line, "· nothing paid" when nothing was
  summary?: string;
  // the last rejection or lost connection, or SUBMIT_TIMEOUT_TEXT when the
  // node did not answer; not the error that stopped the round when a later
  // sign or reconnect failure ended it
  lastError?: string;
  // the sweep's whole duration, its slowest accepted submit, and the time it
  // spent holding submits back for the node's rate limiter
  elapsedMs?: number;
  slowestSubmitMs?: number;
  pacedWaitMs?: number;
};

// Every field, in report order. A Record so a field added to the type and
// not here fails to compile.
const FIELD_ORDER: Record<keyof OptimizeRunLog, true> = {
  stage: true,
  surface: true,
  extensionVersion: true,
  wasmVersion: true,
  networkId: true,
  rpcUrl: true,
  walletType: true,
  accountIndex: true,
  isLegacyWalletEnabled: true,
  addressPrefix: true,
  addressTail: true,
  signerCheck: true,
  utxoQuery: true,
  utxoFallback: true,
  fetchedCount: true,
  spentOutpointsCount: true,
  liveCount: true,
  unsupportedCount: true,
  selectedCount: true,
  droppedCount: true,
  addressCount: true,
  selfSweep: true,
  planThreshold: true,
  code: true,
  total: true,
  planFee: true,
  inputCount: true,
  outputCount: true,
  entriesBefore: true,
  skipped: true,
  skippedCovenant: true,
  skippedImmature: true,
  maturityUnknown: true,
  signerMatchesPlan: true,
  isLegacy: true,
  submitted: true,
  rejected: true,
  unconfirmed: true,
  submitTimeouts: true,
  feePaid: true,
  cancelled: true,
  stopReason: true,
  summary: true,
  lastError: true,
  elapsedMs: true,
  slowestSubmitMs: true,
  pacedWaitMs: true,
};
const FIELDS = Object.keys(FIELD_ORDER) as (keyof OptimizeRunLog)[];

const MAX_TEXT = 1000;

/** `read()`, or undefined when it throws: a log field never stops a flow. */
export function readSafely<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

/**
 * Scheme, host and path. Credentials, query and fragment are dropped, and a
 * path segment that looks like a key (16+ token characters) is redacted.
 * Undefined when the URL does not parse: the caller leaves it out.
 */
export function safeRpcUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname
      .split("/")
      .map((segment) =>
        /^[A-Za-z0-9_-]{16,}$/.test(segment) ? "[REDACTED]" : segment,
      )
      .join("/");
    const dropped =
      parsed.username || parsed.password || parsed.search || parsed.hash;
    return `${parsed.protocol}//${parsed.host}${path === "/" ? "" : path}${
      dropped ? " (credentials, query or fragment dropped)" : ""
    }`;
  } catch {
    return undefined;
  }
}

/** The banner's text for a thrown value: scrubbed, never a throw. */
export function errorText(error: unknown): string {
  try {
    const text: unknown = scrubReportText(String(error));
    if (typeof text === "string" && text) return text;
  } catch {
    // fall through
  }
  return "The error could not be read.";
}

const flowName = (flow: OptimizeFlow, log?: OptimizeRunLog) =>
  flow === "combine" || readSafely(() => log?.surface) !== undefined
    ? `utxo-combine-${flow}`
    : `optimize-funds-${flow}`;

/**
 * The text "Copy logs" hands over: the full report as JSON, or, when that
 * cannot be built (a hostile `toString` or `.cause`, a broken scrubber), the
 * fallback. Never throws and never returns an empty string.
 */
export function optimizeLogs(
  flow: OptimizeFlow,
  error: unknown,
  log: OptimizeRunLog,
): string {
  try {
    const report = buildDiagnosticReport(
      flowName(flow, log),
      // no thrown value: a cancel, or a round the node refused (lastError)
      error === undefined ? "none" : error,
      () => reportFields(log),
    );
    if (report) return JSON.stringify(report);
  } catch {
    // fall through
  }
  return fallbackLogs(flow, error, log);
}

function reportFields(log: OptimizeRunLog) {
  const fields: Record<string, string | number | boolean | undefined> = {};
  const omitted: string[] = [];
  for (const key of FIELDS) fields[key] = log[key];
  if (log.rpcUrl !== undefined) {
    fields.rpcUrl = safeRpcUrl(log.rpcUrl);
    if (fields.rpcUrl === undefined) {
      omitted.push("rpcUrl (did not parse, so it could not be reduced)");
    }
  }
  const absent = FIELDS.filter(
    (key) => fields[key] === undefined && log[key] === undefined,
  );
  if (absent.length) fields.absent = absent.join(",");
  if (omitted.length) fields.omitted = omitted.join("; ");
  return fields;
}

/**
 * The raw failure when the report cannot be built: String(error), its cause
 * chain and the stage, then every run field it can still read. Each value is
 * read and scrubbed on its own; one that throws is left out and named in
 * `omitted`. Never throws.
 */
export function fallbackLogs(
  flow: OptimizeFlow,
  error: unknown,
  log: OptimizeRunLog = {},
): string {
  try {
    const out: Record<string, string | number | boolean> = {
      flow: flowName(flow, log),
      reportBuildFailed: true,
      note: "The full report could not be built: below is what could be read of the raw error and the run, scrubbed.",
    };
    const omitted: string[] = [];
    const put = (key: string, read: () => unknown) => {
      try {
        const value = read();
        if (value === undefined) return;
        if (typeof value === "number" || typeof value === "boolean") {
          out[key] = value;
          return;
        }
        const text: unknown = scrubReportText(String(value));
        if (typeof text !== "string") throw new TypeError("not a string");
        out[key] = text.slice(0, MAX_TEXT);
      } catch {
        omitted.push(key);
      }
    };
    put("stage", () => log.stage);
    put("error", () => (error === undefined ? "none" : error));
    // the cause chain, as deep as it reads
    let current: unknown = error;
    for (let depth = 1; depth <= 4; depth++) {
      const key = depth === 1 ? "cause" : `cause${depth}`;
      let next: unknown;
      try {
        next = (current as { cause?: unknown } | null | undefined)?.cause;
      } catch {
        omitted.push(key);
        break;
      }
      if (next === undefined) break;
      put(key, () => next);
      current = next;
    }
    for (const key of FIELDS) {
      if (key === "stage") continue;
      if (key === "rpcUrl" && log.rpcUrl !== undefined) {
        const url = readSafely(() => safeRpcUrl(log.rpcUrl!));
        if (url === undefined) omitted.push("rpcUrl");
        else put("rpcUrl", () => url);
        continue;
      }
      put(key, () => log[key]);
    }
    if (omitted.length) {
      out.omitted = `${omitted.join(", ")}: could not be read or scrubbed, left out`;
    }
    out.timestamp = new Date().toISOString();
    return JSON.stringify(out);
  } catch {
    return JSON.stringify({
      flow: flowName(flow, log),
      reportBuildFailed: true,
      error: "the error and the run could not be read",
    });
  }
}
