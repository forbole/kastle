import { test, expect, type Page } from "@playwright/test";
import { build, type Plugin } from "esbuild";
import path from "node:path";
import { numberToHex, parseEther, toFunctionSelector } from "viem";

// The real InsTransfer, InsSetTarget and Erc721Transfer screens over the real
// balance hooks, useFeeEstimate and SWR. Every RPC call is answered by the viem
// stub below: eth_getBalance on Igra mainnet with window.__balance (it fails on
// every other chain), and gas so that each transaction costs exactly 1 KAS, once
// window.__gas settles if a test sets it. Browser storage is window.__stored. The
// signer only records what it would have sent.

const NAME = "alice.igra";
const OWNER = "0x1111111111111111111111111111111111111111";
const RECIPIENT = "0x000000000000000000000000000000000000b0b0";
const OTHER_RECIPIENT = "0x000000000000000000000000000000000000c0c0";
const REGISTRY = "0x00000000000000000000000000000000000070c0";
const IGRA_MAINNET = 38833;

const repo = path.resolve(import.meta.dirname, "..");

const STUBS: Record<string, string> = {
  // A stub may re-export the module it shadows; its own import resolves to
  // the real one.
  viem: `export * from "viem";
    export const createPublicClient = ({ chain }) => ({
      getBalance: async () => {
        window.__asked.push(chain.id);
        const balance =
          chain.id === ${IGRA_MAINNET} ? await window.__balance : "down";
        if (balance === "down") throw new Error("Failed to fetch");
        return BigInt(balance);
      },
      estimateFeesPerGas: async () => ({ maxFeePerGas: 10n ** 13n }),
      estimateGas: async () => {
        window.__estimates++;
        await window.__gas;
        return 100000n;
      },
      getBytecode: async () => undefined,
      waitForTransactionReceipt: async () => ({ status: "success" }),
    });`,
  "wxt/storage": `export const storage = {
    getItems: async (keys) =>
      keys.map((key) => ({ key, value: window.__stored[key] ?? null })),
    setItem: async (key, value) => void (window.__stored[key] = value),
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
    export const formatToken = (n) => String(n);
    export const convertIPFStoHTTP = (s) => s;
    export const textEllipsis = (s) => s;`,
  "hooks/useSettings": `export const useSettings = () => [{ networkId: window.__network }];`,
  "hooks/useAnalytics": `export default () => ({ emitSendCompleted: () => {} });`,
  "hooks/useKaspaPrice": `export default () => ({ kaspaPrice: 0 });`,
  "hooks/useCurrencyValue": `export default (v) => ({ amount: v, code: "USD" });`,
  "hooks/wallet/useWalletManager": `export default () => ({ wallet: { type: "mnemonic" } });`,
  "hooks/wallet/useEvmHotWalletSigner": `export default () => ({});`,
  "hooks/evm/useEvmAddress": `export default () => "${OWNER}";`,
  "hooks/evm/useErc721Info": `export default () => ({ data: undefined });`,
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
        import Erc721Transfer from "@/components/screens/Erc721Transfer";
        createRoot(document.getElementById("root")).render(
          <MemoryRouter initialEntries={[window.__path]}>
            <Routes>
              <Route path="/ins/:name/transfer" element={<InsTransfer />} />
              <Route path="/ins/:name/set-target" element={<InsSetTarget />} />
              <Route
                path="/erc721/:chainId/:contractAddress/:tokenId/transfer"
                element={<Erc721Transfer />}
              />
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
  __path: string;
  __network: string;
  __sent: string[];
  __asked: number[];
  __estimates: number;
  __stored: Stored;
  __balance: string | Promise<string>;
  __answer: (balance: string) => void;
  __gas?: Promise<void>;
  __releaseGas: () => void;
};

type Stored = Record<string, string>;
type Screen = { path: string; network: string; fee: string; stored?: Stored };

/** Mounts the screen on its address step, eth_getBalance unanswered. */
async function mount(
  page: Page,
  { path, network, stored = {} }: Omit<Screen, "fee">,
) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setContent('<div id="root"></div>');
  await page.evaluate(
    ({ path, network, stored }) => {
      const w = window as unknown as Win;
      w.__path = path;
      w.__network = network;
      w.__sent = [];
      w.__asked = [];
      w.__estimates = 0;
      w.__stored = stored;
      w.__balance = new Promise((resolve) => (w.__answer = resolve));
    },
    { path, network, stored },
  );
  await page.addScriptTag({ content: bundle });
  return errors;
}

const recipient = (page: Page) => page.getByPlaceholder("Enter wallet address");
const next = (page: Page) => page.getByRole("button", { name: "Next" });

/** Mounts the screen and walks to its Confirm step, eth_getBalance unanswered. */
async function openConfirm(page: Page, { fee, ...screen }: Screen) {
  const errors = await mount(page, screen);
  await recipient(page).fill(RECIPIENT);
  await next(page).click();
  // The fee is on screen, so from here only the balance can hold Confirm back.
  await expect(page.getByText(`${fee} KAS`, { exact: true })).toBeVisible();
  return errors;
}

/**
 * What eth_getBalance returns, for the call that is waiting and for later ones:
 * an amount in KAS, or "down" for a failed call.
 */
const answerBalance = (page: Page, kas: string) =>
  page.evaluate(
    (balance) => {
      const w = window as unknown as Win;
      w.__balance = balance;
      w.__answer(balance);
      // The macrotask after this one: the hook has settled on the answer.
      return new Promise<void>((r) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => r();
        port2.postMessage(null);
      });
    },
    kas === "down" ? kas : String(parseEther(kas)),
  );

const sent = (page: Page) =>
  page.evaluate(() => (window as unknown as Win).__sent);

/** How many times Igra mainnet was asked for the balance. */
const reads = (page: Page) =>
  page.evaluate(
    (igra) =>
      (window as unknown as Win).__asked.filter((id) => id === igra).length,
    IGRA_MAINNET,
  );

const confirm = (page: Page) => page.getByRole("button", { name: "Confirm" });

const SET_TARGET = toFunctionSelector("setTarget(string,address)");
const SAFE_TRANSFER_FROM = toFunctionSelector(
  "safeTransferFrom(address,address,uint256)",
);

// `short` pays for either INS transfer transaction alone, not for both.
const INS_TRANSFER = {
  path: `/ins/${NAME}/transfer`,
  fee: "2",
  short: "1",
  txs: [SET_TARGET, SAFE_TRANSFER_FROM],
};
const INS_SET_TARGET = {
  path: `/ins/${NAME}/set-target`,
  fee: "1",
  short: "0.5",
  txs: [SET_TARGET],
};
const ERC721 = {
  path: `/erc721/${numberToHex(IGRA_MAINNET)}/${REGISTRY}/7/transfer`,
  fee: "1",
  short: "0.5",
  txs: [SAFE_TRANSFER_FROM],
};

for (const { name, short, txs, ...screen } of [
  // INS is on Igra mainnet whichever network is selected.
  { name: "INS transfer", network: "mainnet", ...INS_TRANSFER },
  { name: "INS transfer", network: "testnet-10", ...INS_TRANSFER },
  { name: "INS set-target", network: "mainnet", ...INS_SET_TARGET },
  { name: "INS set-target", network: "testnet-10", ...INS_SET_TARGET },
  { name: "ERC-721 transfer", network: "mainnet", ...ERC721 },
]) {
  test.describe(`${name} on ${screen.network}`, () => {
    test("a failed balance read with no cache cannot be confirmed", async ({
      page,
    }) => {
      const errors = await openConfirm(page, screen);
      await expect.poll(() => reads(page)).toBe(1);
      await answerBalance(page, "down");

      await expect(confirm(page)).toBeDisabled();
      // Unknown is not 0: nothing claims the wallet is short.
      await expect(page.getByText(/Insufficient funds/)).toHaveCount(0);
      expect(await sent(page)).toEqual([]);
      expect(errors).toEqual([]);
    });

    test("Confirm waits for the balance, then sends when it covers the fee", async ({
      page,
    }) => {
      const errors = await openConfirm(page, screen);
      await expect(confirm(page)).toBeDisabled();

      await answerBalance(page, screen.fee);
      await expect(confirm(page)).toBeEnabled();
      await confirm(page).click();
      await expect.poll(() => sent(page)).toEqual(txs);
      expect(errors).toEqual([]);
    });

    test("a known balance below the fee still says so", async ({ page }) => {
      const errors = await openConfirm(page, screen);
      await answerBalance(page, short);
      await expect(page.getByText(/Insufficient funds/)).toBeVisible();
      await expect(confirm(page)).toBeDisabled();
      expect(errors).toEqual([]);
    });
  });
}

/** The owner's last known Igra mainnet balance, as another view stored it. */
const cachedBalance = (kas: string): Stored => ({
  [`local:cache:evmKasBalance:v2:mainnet:${OWNER}:${numberToHex(IGRA_MAINNET)}`]:
    kas,
});

// INS transfer signs two transactions, and the first alone routes the name's
// funds to the recipient: a balance that may be spent by now is not enough.
for (const network of ["mainnet", "testnet-10"]) {
  test.describe(`a cached balance that covers the fee, on ${network}`, () => {
    test("INS transfer waits for a read that succeeds", async ({ page }) => {
      await page.clock.install();
      const errors = await openConfirm(page, {
        network,
        ...INS_TRANSFER,
        stored: cachedBalance("5"),
      });
      await expect.poll(() => reads(page)).toBe(1);
      await expect(confirm(page)).toBeDisabled();
      await answerBalance(page, "down");
      await expect(confirm(page)).toBeDisabled();
      // The last known balance covers the fee, so nothing claims it is short.
      await expect(page.getByText(/Insufficient funds/)).toHaveCount(0);

      await answerBalance(page, "2");
      await page.clock.runFor(10_000);
      await expect(confirm(page)).toBeEnabled();

      // The next refresh fails: what the last one answered is not fresh.
      await answerBalance(page, "down");
      await page.clock.runFor(10_000);
      await expect(confirm(page)).toBeDisabled();
      expect(await sent(page)).toEqual([]);
      expect(errors).toEqual([]);
    });

    test("INS set-target can be confirmed while the read fails", async ({
      page,
    }) => {
      const errors = await openConfirm(page, {
        network,
        ...INS_SET_TARGET,
        stored: cachedBalance("5"),
      });
      await expect.poll(() => reads(page)).toBe(1);
      await answerBalance(page, "down");
      await expect(confirm(page)).toBeEnabled();
      await confirm(page).click();
      await expect.poll(() => sent(page)).toEqual(INS_SET_TARGET.txs);
      expect(errors).toEqual([]);
    });
  });
}

test("on testnet, the balance INS transfer read lets a later view repair the target", async ({
  page,
}) => {
  const network = "testnet-10";
  await openConfirm(page, { network, ...INS_TRANSFER });
  await answerBalance(page, "2");
  await expect(confirm(page)).toBeEnabled();
  const stored = await page.evaluate(() => (window as unknown as Win).__stored);

  // A new document each time: only what was stored carries over.
  await page.goto("about:blank");
  await openConfirm(page, { network, ...INS_SET_TARGET, stored });
  await expect.poll(() => reads(page)).toBe(1);
  await answerBalance(page, "down");
  await expect(confirm(page)).toBeEnabled();

  await page.goto("about:blank");
  const errors = await openConfirm(page, { network, ...INS_TRANSFER, stored });
  await expect.poll(() => reads(page)).toBe(1);
  await answerBalance(page, "down");
  await expect(confirm(page)).toBeDisabled();
  expect(errors).toEqual([]);
});

test("an insufficient balance that arrives after the ERC-721 recipient stops Next", async ({
  page,
}) => {
  const errors = await mount(page, { network: "mainnet", ...ERC721 });
  await recipient(page).fill(RECIPIENT);
  await expect(page.getByText("1 KAS", { exact: true })).toBeVisible();
  await expect(next(page)).toBeEnabled();

  await answerBalance(page, ERC721.short);
  await expect(page.getByText(/have enough funds/)).toBeVisible();
  await expect(next(page)).toBeDisabled();
  // Validating again wrote the same address: the fee was not estimated again.
  expect(
    await page.evaluate(() => (window as unknown as Win).__estimates),
  ).toBe(1);
  expect(errors).toEqual([]);
});

test("ERC-721 Confirm waits for the fee estimate when the balance is known", async ({
  page,
}) => {
  const errors = await mount(page, { network: "mainnet", ...ERC721 });
  await page.evaluate(() => {
    const w = window as unknown as Win;
    w.__gas = new Promise((resolve) => (w.__releaseGas = resolve));
  });
  await answerBalance(page, ERC721.fee);
  await recipient(page).fill(RECIPIENT);
  await next(page).click();
  await expect(confirm(page)).toBeDisabled();
  await expect(page.getByText(/Insufficient funds/)).toHaveCount(0);

  await page.evaluate(() => (window as unknown as Win).__releaseGas());
  await expect(page.getByText("1 KAS", { exact: true })).toBeVisible();
  await expect(confirm(page)).toBeEnabled();
  expect(await sent(page)).toEqual([]);
  expect(errors).toEqual([]);
});

/** Edits the ERC-721 recipient once the fee for the first one is known. */
async function editRecipient(page: Page, kas: string) {
  const errors = await mount(page, { network: "mainnet", ...ERC721 });
  await expect.poll(() => reads(page)).toBe(1);
  await answerBalance(page, kas);
  await recipient(page).fill(RECIPIENT);
  // The validator compares the balance only with a fee it already has.
  await expect(page.getByText("1 KAS", { exact: true })).toBeVisible();
  await recipient(page).fill(OTHER_RECIPIENT);
  return errors;
}

test("editing the ERC-721 recipient while the balance is unknown is accepted", async ({
  page,
}) => {
  const errors = await editRecipient(page, "down");
  await next(page).click();
  // The edited address got through the validator, so no funds error stopped it.
  await expect(page.getByText(OTHER_RECIPIENT)).toBeVisible();
  await expect(confirm(page)).toBeDisabled();
  expect(errors).toEqual([]);
});

test("editing the ERC-721 recipient with a real 0 says the funds are short", async ({
  page,
}) => {
  const errors = await editRecipient(page, "0");
  await expect(page.getByText(/have enough funds/)).toBeVisible();
  await expect(next(page)).toBeDisabled();
  expect(errors).toEqual([]);
});

test("a failing INS balance is read again every 10 s, so Confirm recovers with the RPC", async ({
  page,
}) => {
  await page.clock.install();
  const errors = await openConfirm(page, {
    network: "testnet-10",
    ...INS_TRANSFER,
  });
  await answerBalance(page, "down");
  // SWR's own backoff fits at most 4 of these reads into the minute.
  for (let read = 2; read <= 7; read++) {
    await page.clock.runFor(10_000);
    await expect.poll(() => reads(page)).toBe(read);
  }
  await expect(confirm(page)).toBeDisabled();

  await answerBalance(page, "2");
  await page.clock.runFor(10_000);
  await expect(confirm(page)).toBeEnabled();
  expect(errors).toEqual([]);
});
