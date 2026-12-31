// Stubs for the ZKAS send harness (tests/zkas-send.spec.ts): the shared send
// screens' hooks come from the KCC-20 harness; the ZKas popup client and its
// error class are swapped here. Knobs come from the page's query string:
//   balance=<sompi>  shielded balance (default 10 ZKAS)
//   synced=0 / missing=1   the daemon has not finished the wallet history
//   record=<status>  Kastle's last payment record (e.g. submitting)
//   network=testnet  the selected ZKas account is on testnet
//   send=ok|fail|window|uncertain|uncertain-notx|hold|hold-fail
import { ZKAS_SEND_WINDOW_REJECTED } from "@/lib/service/zkas-sender";

export * from "../kcc20-send/stubs";

export const ZKAS_OWNER = "zkas:qowneraddress0000";

declare global {
  interface Window {
    __zkasSend: {
      sends: {
        to: string;
        amount: string;
        maxFee: string;
        memo?: string;
        expectedAccount: unknown;
      }[];
      // Settles a send held by send=hold.
      release?: () => void;
    };
  }
}

const query = new URLSearchParams(location.search);
const z = () => window.__zkasSend;

export class ZKasSubmissionUncertainError extends Error {
  readonly txid?: string;
  constructor(txid?: string) {
    super(
      "ZKas payment outcome is uncertain. Check wallet history before trying again.",
    );
    this.name = "ZKasSubmissionUncertainError";
    this.txid = txid;
  }
}

export async function getZKasPublicAccount() {
  return {
    walletId: "w1",
    accountIndex: 0,
    network: query.get("network") ?? "mainnet",
    address: ZKAS_OWNER,
  };
}
export async function getZKasState() {
  return {
    balanceSompi: BigInt(query.get("balance") ?? "1000000000"),
    synced: query.get("synced") !== "0",
    missingHistory: query.get("missing") === "1",
  };
}
export async function getZKasPaymentRecord() {
  const status = query.get("record");
  return status ? { status, txid: "ab".repeat(32) } : null;
}
export async function sendZKasPayment(input: {
  to: string;
  amount: string;
  maxFee: string;
  memo?: string;
  expectedAccount: unknown;
}) {
  z().sends.push({ ...input });
  const mode = query.get("send") ?? "ok";
  if (mode === "hold" || mode === "hold-fail")
    await new Promise<void>((r) => (z().release = r));
  if (mode === "fail" || mode === "hold-fail")
    throw new Error("The daemon rejected the payment: fee above the ceiling.");
  // The background's reply when it refuses the sender.
  if (mode === "window") throw new Error(ZKAS_SEND_WINDOW_REJECTED);
  if (mode === "uncertain")
    throw new ZKasSubmissionUncertainError("ef".repeat(32));
  if (mode === "uncertain-notx") throw new ZKasSubmissionUncertainError();
  return { txid: "cd".repeat(32), daemonReportedFeeSompi: "10000" };
}
