import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, test } from "@playwright/test";
import { english } from "viem/accounts";
import * as logs from "@/lib/optimize-logs";
import {
  errorText,
  fallbackLogs,
  optimizeLogs,
  safeRpcUrl,
  type OptimizeRunLog,
} from "@/lib/optimize-logs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** lib/optimize-logs.ts evaluated with lib/diagnostics replaced. */
function withDiagnostics(diagnostics: Record<string, unknown>) {
  const source = fs.readFileSync(
    path.join(__dirname, "..", "lib/optimize-logs.ts"),
    "utf8",
  );
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  const module = { exports: {} as typeof logs };
  new Function("require", "module", "exports", outputText)(
    (id: string) => {
      if (id !== "@/lib/diagnostics") throw new Error(`unexpected ${id}`);
      return diagnostics;
    },
    module,
    module.exports,
  );
  return module.exports;
}

const KEY = "b7e151628aed2a6abf7158809cf4f3c762e7160f38b4da56a784d9045190cfef";
const SEED = english.slice(0, 12).join(" ");
const ADDRESS =
  "kaspa:qpamkvhgh0kzx50gwvvp5xs8ktmqutcy3dfs9dc3w7lm9rq0zs76vf959mmrp";
const XPRV = `xprv${"A1b2".repeat(20)}`;
const SECRETS = [KEY, SEED, ADDRESS, XPRV, "hunter2", "s3cr3t-token"];

const planLog: OptimizeRunLog = {
  stage: "plan:utxo-query",
  extensionVersion: "2.63.2",
  networkId: "mainnet",
  rpcUrl: "wss://user:hunter2@node.example/kaspa/mainnet?token=s3cr3t-token",
  walletType: "hot",
  signerCheck: "ok",
  utxoQuery: "threw",
  spentOutpointsCount: 0,
};

const leaks = (text: string) => SECRETS.filter((s) => text.includes(s));

test.describe("optimize Copy logs", () => {
  test("the report carries the error, its cause and the run, every secret scrubbed", () => {
    const error = new Error(`signing ${KEY} for ${ADDRESS} failed`, {
      cause: `phrase: ${SEED} ${XPRV}`,
    });
    const text = optimizeLogs("plan", error, {
      ...planLog,
      lastError: `node refused ${ADDRESS}`,
    });
    expect(leaks(text)).toEqual([]);
    const report = JSON.parse(text);
    expect(report).toMatchObject({
      flow: "optimize-funds-plan",
      error: "Error: signing [REDACTED] for [ADDRESS] failed",
      stage: "plan:utxo-query",
      signerCheck: "ok",
      utxoQuery: "threw",
      // credentials and query dropped, so the auth token never rides along
      rpcUrl:
        "wss://node.example/kaspa/mainnet (credentials, query or fragment dropped)",
      lastError: "node refused [ADDRESS]",
    });
    expect(report.cause).toContain("[REDACTED]");
    expect(report).not.toHaveProperty("reportBuildFailed");
  });

  test("fields the run never reached are absent and named, never zero or false", () => {
    const report = JSON.parse(optimizeLogs("plan", new Error("x"), planLog));
    expect(report.spentOutpointsCount).toBe(0);
    for (const field of ["submitted", "feePaid", "isLegacy", "total"]) {
      expect(report).not.toHaveProperty(field);
      expect(report.absent.split(",")).toContain(field);
    }
    expect(report.absent.split(",")).not.toContain("spentOutpointsCount");
  });

  const SWEEP_FIELDS = [
    "unconfirmed",
    "submitTimeouts",
    "stopReason",
    "elapsedMs",
    "slowestSubmitMs",
    "pacedWaitMs",
  ];

  test("a sweep's zeros are reported, a plan names the sweep fields as absent", () => {
    const sweep: OptimizeRunLog = {
      stage: "sweep:ended",
      submitted: 3,
      unconfirmed: 0,
      submitTimeouts: 0,
      stopReason: "completed",
      elapsedMs: 900,
      slowestSubmitMs: 210,
      pacedWaitMs: 0,
    };
    const report = JSON.parse(optimizeLogs("sweep", undefined, sweep));
    expect(report).toMatchObject(sweep);
    const plan = JSON.parse(optimizeLogs("plan", new Error("x"), planLog));
    for (const field of SWEEP_FIELDS) {
      expect(report.absent.split(",")).not.toContain(field);
      expect(plan).not.toHaveProperty(field);
      expect(plan.absent.split(",")).toContain(field);
    }
  });

  test("a sweep that stopped on a silent node: both reports say so", () => {
    const sweep: OptimizeRunLog = {
      submitted: 134,
      rejected: 0,
      unconfirmed: 3,
      submitTimeouts: 3,
      stopReason: "failure-streak",
      lastError: "no answer from the node within 20 s",
      elapsedMs: 95_000,
      slowestSubmitMs: 410,
      pacedWaitMs: 9_000,
    };
    for (const text of [
      optimizeLogs("sweep", undefined, sweep),
      fallbackLogs("sweep", undefined, sweep),
    ]) {
      expect(JSON.parse(text)).toMatchObject(sweep);
    }
  });

  test("no thrown value (a cancel): error reads none, and the summary says nothing was paid", () => {
    const report = JSON.parse(
      optimizeLogs("cancelled", undefined, {
        stage: "sweep:ended",
        cancelled: true,
        submitted: 0,
        feePaid: "0",
        summary:
          "0 of 3 transactions sent · stopped before sending · nothing paid",
      }),
    );
    expect(report).toMatchObject({
      flow: "optimize-funds-cancelled",
      error: "none",
      submitted: 0,
      feePaid: "0",
    });
    expect(report.summary).toContain("nothing paid");
  });

  test("a combine reports its surface and what it selected, under its own name", () => {
    const log: OptimizeRunLog = {
      ...planLog,
      surface: "tab",
      stage: "combine:ended",
      unsupportedCount: 2,
      selectedCount: 5,
      droppedCount: 0,
      addressCount: 2,
      selfSweep: true,
      submitted: 0,
      stopReason: "first-failure",
      lastError: `node refused ${ADDRESS}`,
    };
    const text = optimizeLogs("combine", undefined, log);
    expect(leaks(text)).toEqual([]);
    expect(JSON.parse(text)).toMatchObject({
      flow: "utxo-combine-combine",
      surface: "tab",
      stage: "combine:ended",
      unsupportedCount: 2,
      selectedCount: 5,
      droppedCount: 0,
      addressCount: 2,
      selfSweep: true,
      lastError: "node refused [ADDRESS]",
    });
    // its planning and cancel reports carry the name too, the fallback as well
    for (const flow of ["plan", "cancelled"] as const) {
      const name = `utxo-combine-${flow}`;
      expect(JSON.parse(optimizeLogs(flow, undefined, log)).flow).toBe(name);
      expect(JSON.parse(fallbackLogs(flow, "x", log)).flow).toBe(name);
    }
    // never reached: named, not zero or false
    const { absent } = JSON.parse(
      optimizeLogs("plan", undefined, { ...planLog, surface: "popup" }),
    );
    expect(absent.split(",")).toEqual(
      expect.arrayContaining([
        "unsupportedCount",
        "selectedCount",
        "droppedCount",
        "addressCount",
        "selfSweep",
      ]),
    );
  });

  test("a hostile toString: the fallback keeps the stage and the run, and says what it left out", () => {
    const hostile = {
      toString() {
        throw new Error("no");
      },
    };
    const text = optimizeLogs("sweep", hostile, {
      ...planLog,
      stage: "sweep:sign-submit",
      submitted: 2,
    });
    const report = JSON.parse(text);
    expect(report).toMatchObject({
      flow: "optimize-funds-sweep",
      reportBuildFailed: true,
      stage: "sweep:sign-submit",
      submitted: 2,
      utxoQuery: "threw",
    });
    expect(report).not.toHaveProperty("error");
    expect(report.omitted).toMatch(/^error\b/);
    expect(leaks(text)).toEqual([]);
  });

  test("a cause chain is followed and scrubbed in the fallback", () => {
    const inner = new Error(`inner ${KEY}`);
    const outer = new Error("outer", { cause: inner });
    Object.defineProperty(inner, "cause", {
      get() {
        throw new Error("hostile");
      },
    });
    const report = JSON.parse(fallbackLogs("sweep", outer, {}));
    expect(report.error).toBe("Error: outer");
    expect(report.cause).toBe("Error: inner [REDACTED]");
    expect(report.omitted).toContain("cause2");
  });

  test("a broken scrubber: no raw text is copied, the report says each field was left out", () => {
    const broken = withDiagnostics({
      buildDiagnosticReport: () => null,
      scrubReportText: () => {
        throw new Error("scrubber down");
      },
    });
    const text = broken.optimizeLogs(
      "plan",
      new Error(`UNSCRUBBED-MARKER ${SEED}`),
      planLog,
    );
    expect(leaks(text)).toEqual([]);
    expect(text).not.toContain("UNSCRUBBED-MARKER");
    const report = JSON.parse(text);
    expect(report).toMatchObject({
      flow: "optimize-funds-plan",
      reportBuildFailed: true,
      spentOutpointsCount: 0,
    });
    expect(report.omitted).toContain("error");
    expect(report.omitted).toContain("stage");
    expect(report.omitted).toContain("rpcUrl");
  });

  test("a throwing builder still hands over text", () => {
    const thrower = withDiagnostics({
      buildDiagnosticReport: () => {
        throw new Error("builder down");
      },
      scrubReportText: (s: string) => s,
    });
    const report = JSON.parse(
      thrower.optimizeLogs("sweep", new Error("signing failed"), {}),
    );
    expect(report).toMatchObject({
      reportBuildFailed: true,
      error: "Error: signing failed",
    });
  });

  test("rpc url: a path token is redacted, an unparsable url is left out and named", () => {
    expect(safeRpcUrl("wss://n.example/v3/abcdefghijklmnop1234")).toBe(
      "wss://n.example/v3/[REDACTED]",
    );
    expect(safeRpcUrl("not a url")).toBeUndefined();
    const report = JSON.parse(
      optimizeLogs("plan", new Error("x"), { rpcUrl: "not a url" }),
    );
    expect(report).not.toHaveProperty("rpcUrl");
    expect(report.omitted).toContain("rpcUrl");
    expect(report.absent ?? "").not.toContain("rpcUrl");
  });

  test("the banner text never throws", () => {
    expect(errorText(new Error(`for ${ADDRESS}`))).toBe("Error: for [ADDRESS]");
    expect(
      errorText({
        toString() {
          throw new Error("no");
        },
      }),
    ).toBe("The error could not be read.");
  });
});
