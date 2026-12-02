import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, test } from "@playwright/test";
import type { PendingTransaction } from "@/wasm/core/kaspa";
import type { IUtxoEntry } from "@/wasm/core/kaspa";
import init, { ConnectStrategy, PrivateKey } from "@/wasm/core/kaspa";
import {
  buildRoundReport,
  classifyConsolidation,
  describeRound,
  loadLiveEntries,
  OPTIMIZE_FEE_THRESHOLD_SOMPI,
  reportError,
  runConsolidation,
  shouldOfferOptimize,
} from "@/lib/consolidate";
import { describeTokenOperationError } from "@/lib/token-operation-error";
import * as optimizeLogsModule from "@/lib/optimize-logs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const nodeRequire = createRequire(import.meta.url);
const React = nodeRequire("react");
const { renderToStaticMarkup } = nodeRequire("react-dom/server");

/** Transpiles real component source and evaluates it with `stubs` as its imports. */
function loadModule(file: string, stubs: Record<string, unknown>) {
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  const module = { exports: {} as any };
  new Function("require", "module", "exports", outputText)(
    (id: string) => stubs[id] ?? {},
    module,
    module.exports,
  );
  return module.exports;
}

const MASS_ERROR = new Error("Storage mass exceeds maximum");

// The address every stub round is planned for, and the one each stub signer
// reports: the ownership check passes, so these tests test what they did.
let OWNER = "";
const owned = { getAddress: () => OWNER };
const ownerOpts = () => ({ ownerAddress: OWNER });
test.beforeAll(async () => {
  await init({
    module_or_path: fs.readFileSync(
      path.join(__dirname, "../assets/kaspa_bg.wasm"),
    ),
  });
  OWNER = new PrivateKey(
    "b7e151628aed2a6abf7158809cf4f3c762e7160f38b4da56a784d9045190cfef",
  )
    .toPublicKey()
    .toAddress("mainnet")
    .toString();
});

test.describe("optimize prompt visibility", () => {
  test("threshold is 0.1 KAS", () => {
    expect(String(OPTIMIZE_FEE_THRESHOLD_SOMPI)).toBe("10000000");
  });

  test("shown for a mass error, hot wallet and ledger", () => {
    for (const walletType of ["mnemonic", "ledger"]) {
      expect(
        shouldOfferOptimize({
          planError: MASS_ERROR,
          feeSompi: 0n,
          walletType,
        }),
      ).toBe(true);
    }
  });

  test("shown for a fee at or above the threshold", () => {
    expect(
      shouldOfferOptimize({
        planError: undefined,
        feeSompi: OPTIMIZE_FEE_THRESHOLD_SOMPI,
        walletType: "mnemonic",
      }),
    ).toBe(true);
  });

  test("hidden for an ordinary send", () => {
    expect(
      shouldOfferOptimize({
        planError: undefined,
        feeSompi: 2_036n,
        walletType: "mnemonic",
      }),
    ).toBe(false);
  });

  test("hidden for a ledger wallet whose only signal is a high fee", () => {
    expect(
      shouldOfferOptimize({
        planError: undefined,
        feeSompi: OPTIMIZE_FEE_THRESHOLD_SOMPI * 2n,
        walletType: "ledger",
      }),
    ).toBe(false);
  });

  test("hidden for a non-fragmentation plan error", () => {
    expect(
      shouldOfferOptimize({
        planError: new Error("RPC disconnected"),
        feeSompi: OPTIMIZE_FEE_THRESHOLD_SOMPI * 2n,
        walletType: "mnemonic",
      }),
    ).toBe(false);
  });
});

test.describe("optimize confirm state", () => {
  const { OptimizeFundsConfirm } = loadModule(
    "components/screens/full-pages/OptimizeFunds.tsx",
    {
      react: React,
      "react/jsx-runtime": nodeRequire("react/jsx-runtime"),
      "@/wasm/core/kaspa": {
        sompiToKaspaString: (sompi: bigint) => (Number(sompi) / 1e8).toString(),
      },
    },
  );
  const render = (isLedger: boolean) =>
    renderToStaticMarkup(
      React.createElement(OptimizeFundsConfirm, {
        entriesBefore: 11_449,
        entriesAfter: 144,
        transactionCount: 144,
        feeSompi: 2_870_000_000n,
        isLedger,
        canConfirm: true,
        onConfirm: () => {},
      }),
    ) as string;

  test("shows 144 transactions and the entry counts", () => {
    const html = render(false);
    expect(html).toContain("11,449");
    expect(html).toContain(">144<");
    expect(html).toContain("28.7 KAS");
    expect(html).not.toContain("approvals on your Ledger");
  });

  test("ledger wallet shows the approval line", () => {
    expect(render(true)).toContain(
      "144 transactions · 144 approvals on your Ledger",
    );
  });
});

test.describe("optimize run loop", () => {
  const planned = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      transaction: {
        id: i,
        inputs: [
          {
            previousOutpoint: { transactionId: `tx${i}`, index: 0 },
            signatureScript: "00",
          },
        ],
      },
      feeAmount: 1_000n,
    })) as unknown as PendingTransaction[];
  const signer = { ...owned, signTx: async (tx: any) => tx };

  test("calls back once per planned transaction", async () => {
    const calls: number[] = [];
    let signed = 0;
    const result = await runConsolidation(
      planned(5),
      { ...owned, signTx: async (tx: any) => (signed++, tx) },
      { submitTransaction: async () => ({ transactionId: "id" }) } as any,
      { ...ownerOpts(), onTransaction: (p) => calls.push(p.submitted) },
    );
    expect(calls).toEqual([1, 2, 3, 4, 5]);
    expect(signed).toBe(5);
    expect(result.submitted).toBe(5);
    expect(String(result.feePaid)).toBe("5000");
  });

  test("a rejected submit increments rejected and continues", async () => {
    let n = 0;
    const result = await runConsolidation(
      planned(3),
      signer,
      {
        submitTransaction: async () => {
          if (n++ === 1)
            throw new Error("already spent by transaction in the mempool");
          return { transactionId: "id" };
        },
      } as any,
      ownerOpts(),
    );
    expect(result.submitted).toBe(2);
    expect(result.rejected).toBe(1);
    expect(String(result.feePaid)).toBe("2000");
    // only submitted inputs are spent; the rejected chunk's stay plannable
    expect(result.spentOutpoints).toEqual(["tx0:0", "tx2:0"]);
    expect(result.cancelled).toBe(false);
  });

  test("a signing failure stops the round", async () => {
    await expect(
      runConsolidation(
        planned(3),
        {
          ...owned,
          signTx: async () => Promise.reject(new Error("rejected on device")),
        },
        { submitTransaction: async () => ({ transactionId: "id" }) } as any,
        ownerOpts(),
      ),
    ).rejects.toThrow("rejected on device");
  });

  test("cancel stops before the next transaction", async () => {
    let calls = 0;
    const result = await runConsolidation(
      planned(4),
      signer,
      { submitTransaction: async () => ({ transactionId: "id" }) } as any,
      {
        ...ownerOpts(),
        isCanceled: () => calls >= 2,
        onTransaction: () => calls++,
      },
    );
    expect(result.submitted).toBe(2);
    expect(result.cancelled).toBe(true);
  });

  test("a cancel pressed during the last transaction is not a cancel", async () => {
    let calls = 0;
    const result = await runConsolidation(
      planned(2),
      signer,
      { submitTransaction: async () => ({ transactionId: "id" }) } as any,
      {
        ...ownerOpts(),
        isCanceled: () => calls >= 2,
        onTransaction: () => calls++,
      },
    );
    expect(result.submitted).toBe(2);
    expect(result.cancelled).toBe(false);
  });
});

test.describe("optimize outcome", () => {
  const outcome = (
    submitted: number,
    rejected: number,
    cancelled = false,
    failed = false,
  ) => classifyConsolidation({ submitted, rejected, cancelled, failed });

  test("success only when submitted, none rejected, not cancelled", () => {
    expect(outcome(144, 0)).toBe("success");
    expect(outcome(1, 0)).toBe("success");
  });

  test("zero submitted is never success", () => {
    for (const rejected of [0, 1, 144]) {
      for (const cancelled of [false, true]) {
        for (const failed of [false, true]) {
          expect(outcome(0, rejected, cancelled, failed)).not.toBe("success");
        }
      }
    }
  });

  test("partial rejection is incomplete", () => {
    expect(outcome(1, 143)).toBe("incomplete");
    expect(outcome(0, 144)).toBe("incomplete");
  });

  test("a cancel or a signing failure after a submit is incomplete", () => {
    expect(outcome(3, 0, true)).toBe("incomplete");
    expect(outcome(3, 0, false, true)).toBe("incomplete");
    expect(outcome(0, 0, false, true)).toBe("incomplete");
  });

  test("a cancel before the first submit is cancelled-early", () => {
    expect(outcome(0, 0, true)).toBe("cancelled-early");
  });
});

test.describe("optimize retry entries", () => {
  const entry = (transactionId: string, index = 0) =>
    ({ outpoint: { transactionId, index } }) as unknown as IUtxoEntry;

  test("plans from the revalidated set, minus inputs already submitted", async () => {
    const cached = [entry("spent-a"), entry("spent-b"), entry("kept")];
    let revalidations = 0;
    const live = await loadLiveEntries(async () => {
      revalidations++;
      // the node no longer lists spent-a; spent-b is still unaccepted
      return [entry("spent-b"), entry("kept"), entry("fresh")];
    }, ["spent-a:0", "spent-b:0"]);
    expect(revalidations).toBe(1);
    expect(live.map((e) => e.outpoint.transactionId)).toEqual([
      "kept",
      "fresh",
    ]);
    expect(live).not.toContain(cached[0]);
  });
});

test.describe("optimize ledger connect step", () => {
  const render = (ledgerSigner: unknown) => {
    const { default: OptimizeFunds } = loadModule(
      "components/screens/full-pages/OptimizeFunds.tsx",
      {
        react: React,
        "react/jsx-runtime": nodeRequire("react/jsx-runtime"),
        "react-router-dom": {
          useNavigate: () => () => {},
          useLocation: () => ({ state: null }),
        },
        "@/wasm/core/kaspa": { sompiToKaspaString: String },
        "@/lib/consolidate": { classifyConsolidation, loadLiveEntries },
        "@/hooks/useKasFeeEstimate": {
          useUtxoEntries: () => ({ mutate: async () => [] }),
        },
        "@/hooks/useRpcClientStateful": () => ({
          rpcClient: {},
          networkId: "mainnet",
          isConnected: true,
        }),
        "@/hooks/wallet/useWalletManager": () => ({
          wallet: { type: "ledger" },
          account: { address: "kaspa:qtest" },
        }),
        "@/hooks/wallet/useKaspaHotWalletSigner": () => ({
          signTx: () => {},
          getAddress: async () => "kaspa:qtest",
        }),
        "@/hooks/wallet/useKaspaLedgerSigner": () => ledgerSigner,
        "@/components/screens/ledger-connect/LedgerConnectForSign": () =>
          React.createElement("div", { "data-testid": "ledger-connect" }),
        "@/components/GeneralHeader.tsx": () => null,
        "@/assets/images/carriage.png": "carriage.png",
      },
    );
    return renderToStaticMarkup(React.createElement(OptimizeFunds)) as string;
  };

  test("a ledger wallet without a signer shows the connect step", () => {
    const html = render(undefined);
    expect(html).toContain('data-testid="ledger-connect"');
    expect(html).not.toContain("Optimize</button>");
  });

  test("a connected ledger skips the connect step", () => {
    expect(
      render({ signTx: () => {}, getAddress: async () => "kaspa:qtest" }),
    ).not.toContain("ledger-connect");
  });
});

test.describe("optimize diagnostics", () => {
  const planned = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      transaction: {
        id: i,
        inputs: [
          {
            previousOutpoint: { transactionId: `tx${i}`, index: 0 },
            signatureScript: "00",
          },
        ],
      },
      feeAmount: 1_000n,
    })) as unknown as PendingTransaction[];
  const signer = { ...owned, signTx: async (tx: any) => tx };

  test("a first rejection carries the node's reason and stops the round", async () => {
    let submits = 0;
    const result = await runConsolidation(
      planned(144),
      signer,
      {
        submitTransaction: async () => {
          submits++;
          throw new Error("transaction mass 101234 exceeds the standard limit");
        },
      } as any,
      ownerOpts(),
    );
    expect(submits).toBe(1);
    expect(result.rejected).toBe(1);
    expect(result.submitted).toBe(0);
    expect(result.lastError).toContain("exceeds the standard limit");
  });

  test("a round that landed one transaction keeps going after a rejection", async () => {
    let n = 0;
    const result = await runConsolidation(
      planned(4),
      signer,
      {
        submitTransaction: async () => {
          if (n++ === 1) throw new Error("orphan");
          return { transactionId: "id" };
        },
      } as any,
      ownerOpts(),
    );
    expect(n).toBe(4);
    expect(result.submitted).toBe(3);
    expect(result.rejected).toBe(1);
    expect(result.lastError).toBe("Error: orphan");
  });

  test("a dropped socket is caught before the first submit", async () => {
    let submits = 0;
    let connects = 0;
    await expect(
      runConsolidation(
        planned(3),
        signer,
        {
          isConnected: false,
          connect: async () => {
            connects++;
            throw new Error("WebSocket closed");
          },
          submitTransaction: async () => (submits++, { transactionId: "id" }),
        } as any,
        ownerOpts(),
      ),
    ).rejects.toThrow(
      expect.objectContaining({
        message: "the node connection dropped; nothing further was sent",
        cause: "Error: WebSocket closed",
      }),
    );
    expect(connects).toBe(1);
    expect(submits).toBe(0);
  });

  test("reconnect is one non-blocking attempt (Fallback, not Retry)", async () => {
    const args: unknown[] = [];
    const client = {
      isConnected: false,
      connect: async (arg: unknown) => {
        args.push(arg);
        client.isConnected = true;
      },
      submitTransaction: async () => ({ transactionId: "id" }),
    };
    const result = await runConsolidation(
      planned(2),
      signer,
      client as any,
      ownerOpts(),
    );
    expect(result.submitted).toBe(2);
    expect(args).toEqual([{ strategy: ConnectStrategy.Fallback }]);
  });

  test("summary counts transactions, not UTXOs", () => {
    expect(
      describeRound({ submitted: 0, rejected: 1, total: 1, feePaid: "0" }),
    ).toBe("0 of 1 transactions sent · all 1 rejected · nothing paid");
    expect(
      describeRound({ submitted: 0, rejected: 1, total: 144, feePaid: "0" }),
    ).toBe(
      "0 of 144 transactions sent · stopped after the first rejection · nothing paid",
    );
    expect(
      describeRound({ submitted: 0, rejected: 0, total: 144, feePaid: "0" }),
    ).toBe(
      "0 of 144 transactions sent · stopped before sending · nothing paid",
    );
    expect(
      describeRound({
        submitted: 97,
        rejected: 47,
        total: 144,
        feePaid: "8.73",
      }),
    ).toBe("97 of 144 transactions sent · 47 rejected · fee paid 8.73 KAS");
  });

  test("a txid straddling the 300-char cut is redacted, not half-kept", () => {
    const txid = "b".repeat(64);
    // cut-then-scrub would keep a 60-hex prefix the 64-hex redactor misses
    const error = new Error(
      `${"x".repeat(240 - "Error: ".length)}${txid} tail`,
    );
    expect(String(error).slice(0, 300)).toMatch(/b{60}$/);
    const out = reportError(error);
    expect(out.length).toBeLessThanOrEqual(300);
    expect(out).not.toMatch(/[0-9a-f]{32,}/i);
  });

  test("copy control is a native button", () => {
    const { default: ClipboardCopy } = loadModule(
      "components/dashboard/ClipboardCopy.tsx",
      {
        react: React,
        "react/jsx-runtime": nodeRequire("react/jsx-runtime"),
        "tailwind-merge": nodeRequire("tailwind-merge"),
        "usehooks-ts": { useCopyToClipboard: () => [null, async () => true] },
        "react-tooltip": { Tooltip: () => null },
      },
    );
    const icon = renderToStaticMarkup(
      React.createElement(ClipboardCopy, { textToCopy: "x", className: "p-2" }),
    );
    expect(icon).toMatch(
      /^<button type="button" class="p-2" aria-label="Copy">/,
    );
    expect(icon).not.toContain("<a");
    const labelled = renderToStaticMarkup(
      React.createElement(ClipboardCopy, { textToCopy: "x" }, "Copy report"),
    );
    expect(labelled).toMatch(/^<button type="button">.*Copy report<\/button>$/);
  });

  /** The real failure page with `state`; `copied` collects each Copy logs payload. */
  const renderFailed = (state: Record<string, unknown>) => {
    const copied: string[] = [];
    const { TokenOperationFailed } = loadModule(
      "components/screens/full-pages/TokenOperationFailed.tsx",
      {
        react: React,
        "react/jsx-runtime": nodeRequire("react/jsx-runtime"),
        "react-router-dom": { useNavigate: () => () => {} },
        "react-router": { useLocation: () => ({ state }) },
        "@/hooks/kasplex/useTokenInfo": { useTokenInfo: () => ({}) },
        "@/lib/krc20.ts": { applyDecimal: () => ({ toFloat: Number }) },
        "@/hooks/useExtensionUtils.ts": () => ({}),
        "@/lib/token-operation-error": { describeTokenOperationError },
        "@/lib/consolidate": { describeRound },
        "@/lib/optimize-logs": optimizeLogsModule,
        "@/components/dashboard/ClipboardCopy": ({
          textToCopy,
          children,
        }: any) => {
          copied.push(textToCopy);
          return React.createElement("div", null, children);
        },
        "@/components/GeneralHeader": () => null,
        "@/assets/images/fail.png": "fail.png",
      },
    );
    const html = renderToStaticMarkup(
      React.createElement(TokenOperationFailed),
    ) as string;
    return { html, copied };
  };

  test("failure screen shows the reason and copies a scrubbed report", () => {
    const txid = "a".repeat(64);
    const address =
      "kaspa:qpamkvhgh0kzx50gwvvp5xs8ktmqutcy3dfs9dc3w7lm9rq0zs76vf959mmrp";
    const reason = `transaction ${txid} input ${txid}:0 of ${address} is already spent`;
    const report = buildRoundReport({
      extensionVersion: "2.62.1",
      networkId: "mainnet",
      rpcUrl: "wss://node.example/kaspa",
      walletType: "hot",
      total: 144,
      submitted: 0,
      rejected: 1,
      feePaid: "0",
      lastError: reason,
    });
    const { html, copied } = renderFailed({
      op: "optimize",
      submitted: 0,
      rejected: 1,
      total: 144,
      feePaid: "0",
      lastError: report.lastError,
      logs: JSON.stringify(report),
    });
    expect(html).toContain(
      "0 of 144 transactions sent · stopped after the first rejection · nothing paid",
    );
    expect(html).toContain("is already spent");
    expect(html).toContain("Copy logs");
    expect(copied).toHaveLength(1);
    // the screen's text, handed over as it came
    expect(copied[0]).toBe(JSON.stringify(report));
    expect(JSON.parse(copied[0]).rejected).toBe(1);
    expect(copied[0]).toContain("is already spent");
    expect(copied[0]).not.toMatch(/[0-9a-fA-F]{64}/);
    expect(copied[0]).not.toContain("kaspa:q");
    expect(html).not.toMatch(/[0-9a-fA-F]{64}/);
  });

  test("failure screen reached with no logs: Copy logs still hands over the raw error, scrubbed", () => {
    const address =
      "kaspa:qpamkvhgh0kzx50gwvvp5xs8ktmqutcy3dfs9dc3w7lm9rq0zs76vf959mmrp";
    const { html, copied } = renderFailed({
      op: "optimize",
      error: new Error(
        "the node connection dropped; nothing further was sent",
        {
          cause: `WebSocket to ${address} closed`,
        },
      ),
      submitted: 1,
      rejected: 0,
      total: 3,
      feePaid: "0.0001",
    });
    expect(html).toContain("Copy logs");
    expect(copied).toHaveLength(1);
    const report = JSON.parse(copied[0]);
    expect(report).toMatchObject({
      flow: "optimize-funds-sweep",
      reportBuildFailed: true,
      error: "Error: the node connection dropped; nothing further was sent",
      cause: "WebSocket to [ADDRESS] closed",
      submitted: 1,
      total: 3,
      feePaid: "0.0001",
    });
  });
});

test.describe("optimize copy names why UTXOs were skipped", () => {
  const { OptimizeFundsConfirm, describeNoPlan } = loadModule(
    "components/screens/full-pages/OptimizeFunds.tsx",
    {
      react: React,
      "react/jsx-runtime": nodeRequire("react/jsx-runtime"),
      "@/wasm/core/kaspa": {
        sompiToKaspaString: (sompi: bigint) => (Number(sompi) / 1e8).toString(),
      },
    },
  );
  const confirm = (extra: object) =>
    renderToStaticMarkup(
      React.createElement(OptimizeFundsConfirm, {
        entriesBefore: 200,
        entriesAfter: 3,
        transactionCount: 3,
        feeSompi: 30_000_000n,
        isLedger: false,
        canConfirm: true,
        onConfirm: () => {},
        ...extra,
      }),
    ) as string;

  test("both drop reasons and maturityUnknown reach the confirm screen", () => {
    const html = confirm({
      skippedCovenant: 2,
      skippedImmature: 1,
      maturityUnknown: true,
    });
    expect(html).toContain(
      "2 UTXOs carry token state or belong to another key and stay as they are.",
    );
    expect(html).toContain(
      "1 UTXO is a coinbase payout that is not spendable yet and stays out of this round.",
    );
    expect(html).toContain("Coinbase maturity could not be checked");
    expect(html).toContain("the node may refuse the round");
  });

  test("nothing dropped and maturity checked: no skip or maturity copy", () => {
    const html = confirm({});
    expect(html).not.toContain("token state");
    expect(html).not.toContain("coinbase payout");
    expect(html).not.toContain("Coinbase maturity");
  });

  test("no plan, nothing dropped: funds already fit", () => {
    expect(
      describeNoPlan({
        spendable: 40,
        skippedCovenant: 0,
        skippedImmature: 0,
        maturityUnknown: false,
      }),
    ).toBe("Your funds already fit in a single transaction.");
  });

  test("no plan, entries dropped: never claims the funds fit", () => {
    const some = describeNoPlan({
      spendable: 40,
      skippedCovenant: 3,
      skippedImmature: 2,
      maturityUnknown: false,
    });
    expect(some).not.toContain("Your funds already fit");
    expect(some).toContain("3 UTXOs carry token state");
    expect(some).toContain("2 UTXOs are coinbase payouts");
    const all = describeNoPlan({
      spendable: 0,
      skippedCovenant: 5,
      skippedImmature: 0,
      maturityUnknown: false,
    });
    expect(all).toContain("No UTXO can be optimized.");
    expect(all).not.toContain("fit in a single transaction");
  });
});
