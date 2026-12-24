import { test, expect, type Page } from "@playwright/test";
import { build, type Plugin } from "esbuild";
import path from "node:path";
import { parseEther, toFunctionSelector } from "viem";

// The real InsTransfer and InsSetTarget screens over the real useEvmKasBalance,
// useFeeEstimate and SWR. Every RPC call is answered by the viem stub below:
// eth_getBalance with window.__balance, and gas so that each transaction costs
// exactly 1 KAS. The signer only records what it would have sent.

const NAME = "alice.igra";
const OWNER = "0x1111111111111111111111111111111111111111";
const RECIPIENT = "0x000000000000000000000000000000000000b0b0";
const REGISTRY = "0x00000000000000000000000000000000000070c0";

const repo = path.resolve(import.meta.dirname, "..");

const STUBS: Record<string, string> = {
  // A stub may re-export the module it shadows; its own import resolves to
  // the real one.
  viem: `export * from "viem";
    export const createPublicClient = () => ({
      getBalance: async () => {
        const balance = await window.__balance;
        if (balance === "down") throw new Error("Failed to fetch");
        return BigInt(balance);
      },
      estimateFeesPerGas: async () => ({ maxFeePerGas: 10n ** 13n }),
      estimateGas: async () => 100000n,
      getBytecode: async () => undefined,
      waitForTransactionReceipt: async () => ({ status: "success" }),
    });`,
  "wxt/storage": `export const storage = {
    getItems: async (keys) => keys.map((key) => ({ key, value: null })),
    setItem: async () => {},
  };`,
  "lib/ins/insRegistry": `export * from "@/lib/ins/insRegistry";
    export const lookupInsNameOnChain = async () => ({
      ok: true, address: "${OWNER}", tokenId: 7n, registry: "${REGISTRY}",
    });
    export const getInsTarget = async () => "${OWNER}";`,
  "lib/ethereum/transaction": `export const sendEvmTransaction = async (tx) => {
    window.__sent.push(tx.data.slice(0, 10));
    return "0xtx";
  };`,
  "lib/utils": `export const formatUsdAmount = () => "";
    export const formatFeeInKas = (n) => String(n);
    export const textEllipsis = (s) => s;`,
  "hooks/useSettings": `export const useSettings = () => [{ networkId: "mainnet" }];`,
  "hooks/useKaspaPrice": `export default () => ({ kaspaPrice: 0 });`,
  "hooks/useCurrencyValue": `export default (v) => ({ amount: v, code: "USD" });`,
  "hooks/wallet/useWalletManager": `export default () => ({ wallet: { type: "mnemonic" } });`,
  "hooks/wallet/useEvmHotWalletSigner": `export default () => ({});`,
  "hooks/evm/useEvmAddress": `export default () => "${OWNER}";`,
};

const stubs: Plugin = {
  name: "ins-balance-stubs",
  setup(b) {
    b.onResolve({ filter: /^\.|^@\/|^viem$|^wxt\/storage$/ }, (args) => {
      if (args.namespace === "stub") return undefined;
      // Relative imports too: the hooks reach useSettings and useEvmAddress so.
      const rel = path
        .relative(
          repo,
          args.path.startsWith(".")
            ? path.resolve(args.resolveDir, args.path)
            : path.join(repo, args.path.replace(/^@\//, "")),
        )
        .replace(/\.tsx?$/, "");
      return STUBS[rel] === undefined
        ? undefined
        : { path: rel, namespace: "stub" };
    });
    b.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({
      contents: STUBS[args.path],
      loader: "js",
      resolveDir: repo,
    }));
  },
};

let bundle: string;

test.beforeAll(async () => {
  const out = await build({
    stdin: {
      contents: `
        import { createRoot } from "react-dom/client";
        import { MemoryRouter, Route, Routes } from "react-router-dom";
        import InsTransfer from "@/components/screens/InsTransfer";
        import InsSetTarget from "@/components/screens/InsSetTarget";
        createRoot(document.getElementById("root")).render(
          <MemoryRouter initialEntries={["/ins/${NAME}/" + window.__screen]}>
            <Routes>
              <Route path="/ins/:name/transfer" element={<InsTransfer />} />
              <Route path="/ins/:name/set-target" element={<InsSetTarget />} />
            </Routes>
          </MemoryRouter>,
        );`,
      loader: "tsx",
      resolveDir: repo,
    },
    bundle: true,
    write: false,
    format: "iife",
    jsx: "automatic",
    tsconfig: path.join(repo, "tsconfig.json"),
    loader: { ".svg": "dataurl", ".png": "dataurl" },
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [stubs],
    logLevel: "error",
  });
  bundle = out.outputFiles[0].text;
});

type Win = {
  __screen: string;
  __sent: string[];
  __balance: Promise<string>;
  __answer: (balance: string) => void;
};

/** Mounts the screen and walks to its Confirm step, eth_getBalance unanswered. */
async function openConfirm(page: Page, screen: string, fee: string) {
  const errors: string[] = [];
  const logged: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on(
    "console",
    (m) => void (m.type() === "error" && logged.push(m.text())),
  );
  await page.setContent('<div id="root"></div>');
  await page.evaluate((s) => {
    const w = window as unknown as Win;
    w.__screen = s;
    w.__sent = [];
    w.__balance = new Promise((resolve) => (w.__answer = resolve));
  }, screen);
  await page.addScriptTag({ content: bundle });
  await page.getByPlaceholder("Enter wallet address").fill(RECIPIENT);
  await page.getByRole("button", { name: "Next" }).click();
  // The fee is on screen, so from here only the balance can hold Confirm back.
  await expect(page.getByText(`${fee} KAS`, { exact: true })).toBeVisible();
  return { errors, logged };
}

/** What eth_getBalance returns: an amount in KAS, or "down" for a failed call. */
const answerBalance = (page: Page, kas: string) =>
  page.evaluate(
    (balance) => (window as unknown as Win).__answer(balance),
    kas === "down" ? kas : String(parseEther(kas)),
  );

const sent = (page: Page) =>
  page.evaluate(() => (window as unknown as Win).__sent);

const confirm = (page: Page) => page.getByRole("button", { name: "Confirm" });

const SET_TARGET = toFunctionSelector("setTarget(string,address)");
const SAFE_TRANSFER_FROM = toFunctionSelector(
  "safeTransferFrom(address,address,uint256)",
);

for (const { screen, fee, short, txs } of [
  // `short` pays for either transaction alone, not for both.
  {
    screen: "transfer",
    fee: "2",
    short: "1",
    txs: [SET_TARGET, SAFE_TRANSFER_FROM],
  },
  { screen: "set-target", fee: "1", short: "0.5", txs: [SET_TARGET] },
]) {
  test(`${screen}: a failed balance read with no cache cannot be confirmed`, async ({
    page,
  }) => {
    const { errors, logged } = await openConfirm(page, screen, fee);
    await answerBalance(page, "down");
    await expect
      .poll(() => logged.filter((l) => l.includes("Error fetching balance")))
      .toHaveLength(2); // Kasplex and Igra

    await expect(confirm(page)).toBeDisabled();
    // Unknown is not 0: nothing claims the wallet is short.
    await expect(page.getByText(/Insufficient funds/)).toHaveCount(0);
    expect(await sent(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test(`${screen}: Confirm waits for the balance, then sends when it covers the fee`, async ({
    page,
  }) => {
    const { errors } = await openConfirm(page, screen, fee);
    await expect(confirm(page)).toBeDisabled();

    await answerBalance(page, fee);
    await expect(confirm(page)).toBeEnabled();
    await confirm(page).click();
    await expect.poll(() => sent(page)).toEqual(txs);
    expect(errors).toEqual([]);
  });

  test(`${screen}: a known balance below the fee still says so`, async ({
    page,
  }) => {
    const { errors } = await openConfirm(page, screen, fee);
    await answerBalance(page, short);
    await expect(page.getByText(/Insufficient funds/)).toBeVisible();
    await expect(confirm(page)).toBeDisabled();
    expect(errors).toEqual([]);
  });
}
