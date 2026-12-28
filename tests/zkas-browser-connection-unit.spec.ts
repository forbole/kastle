import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { build, stop } from "esbuild";
import {
  addZKasConnection,
  hasZKasConnection,
  isAllowedZKasDappOrigin,
  ZKAS_CONNECTIONS_KEY,
  ZKasConnectionStore,
  type ZKasConnections,
} from "@/lib/zkas/connection";
import { isTrustedZKasPageRequest } from "@/api/background/zkas-origin";
import { isTrustedZKasPageMessage } from "@/api/content-script/zkas-page-message";
import { createZKasApprovalSession } from "@/api/background/zkas-approval";

const selected = {
  walletId: "wallet-a",
  accountIndex: 1,
  network: "mainnet" as const,
};
const origin = "http://localhost:4173";

test("ZKas website grant is exact to origin, wallet, account, and network", () => {
  const connections = addZKasConnection({}, origin, selected);
  expect(hasZKasConnection(connections, origin, selected)).toBe(true);
  expect(
    hasZKasConnection(connections, "http://localhost:4174", selected),
  ).toBe(false);
  expect(
    hasZKasConnection(connections, origin, {
      ...selected,
      walletId: "wallet-b",
    }),
  ).toBe(false);
  expect(
    hasZKasConnection(connections, origin, { ...selected, accountIndex: 0 }),
  ).toBe(false);
  expect(
    hasZKasConnection(connections, origin, { ...selected, network: "testnet" }),
  ).toBe(false);
  expect(addZKasConnection(connections, origin, selected)).toBe(connections);
});

test("ZKas dApp origins require HTTPS or loopback and no path", () => {
  for (const allowed of [
    origin,
    "http://127.0.0.1:4173",
    "https://wallet.example",
  ]) {
    expect(isAllowedZKasDappOrigin(allowed)).toBe(true);
  }
  for (const denied of [
    "http://wallet.example",
    "https://wallet.example/path",
    "https://user:pass@wallet.example",
    "null",
    "file:///",
  ]) {
    expect(isAllowedZKasDappOrigin(denied)).toBe(false);
  }
});

test("background binds ZKas dApp messages to the actual content-script URL", () => {
  const sender = { id: "extension-id", url: `${origin}/index.html` };
  expect(isTrustedZKasPageRequest(origin, sender, "extension-id")).toBe(true);
  expect(
    isTrustedZKasPageRequest(
      "https://attacker.example",
      sender,
      "extension-id",
    ),
  ).toBe(false);
  expect(
    isTrustedZKasPageRequest(
      origin,
      { ...sender, id: "other" },
      "extension-id",
    ),
  ).toBe(false);
  expect(
    isTrustedZKasPageRequest(
      origin,
      { ...sender, url: "malformed" },
      "extension-id",
    ),
  ).toBe(false);
});

test("content script accepts only messages sent by its own page", () => {
  const pageWindow = { location: { origin } } as Window;
  expect(isTrustedZKasPageMessage(pageWindow, origin, pageWindow)).toBe(true);
  expect(isTrustedZKasPageMessage({} as Window, origin, pageWindow)).toBe(
    false,
  );
  expect(
    isTrustedZKasPageMessage(
      pageWindow,
      "https://attacker.example",
      pageWindow,
    ),
  ).toBe(false);
});

test("overlapping website grant mutations preserve revocations and order", async () => {
  let saved: ZKasConnections = {
    [origin]: [selected],
    "https://second.example": [selected],
  };
  const store = new ZKasConnectionStore({
    get: async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      return saved;
    },
    set: async (value) => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      saved = value;
    },
  });
  await Promise.all([
    store.remove(origin),
    store.remove("https://second.example"),
  ]);
  expect(await store.list()).toEqual({});
  await Promise.all([store.add(origin, selected), store.remove(origin)]);
  expect(await store.list()).toEqual({});
  await Promise.all([store.remove(origin), store.add(origin, selected)]);
  expect(hasZKasConnection(await store.list(), origin, selected)).toBe(true);
});

test("two origins reusing one page request ID cannot share an approval channel", () => {
  const first = createZKasApprovalSession("attacker-chosen-id", origin);
  const second = createZKasApprovalSession(
    "attacker-chosen-id",
    "https://second.example",
  );
  expect(first.pageRequestId).toBe(second.pageRequestId);
  expect(first.approvalId).not.toBe(second.approvalId);
  expect(first.origin).not.toBe(second.origin);
});

/**
 * The real get-account handler and the real connection store in one bundle,
 * with only the response envelope and the key service replaced.
 */
async function builtGetAccount() {
  const mocks: Record<string, string> = {
    "@/api/background/utils":
      "export const ApiUtils={createApiResponse:(id,response)=>({id,response})};",
    "@/lib/zkas/key-service":
      "export const zkasKeyService={publicAccount:async()=>globalThis.__accountDeps.account,checkSelection:(...args)=>globalThis.__accountDeps.checkSelection(...args)};",
  };
  const result = await build({
    stdin: {
      contents: `export { zkasGetAccountHandler } from "${resolve("api/background/handlers/zkas/get-account.ts")}";
export { zkasConnectionStore } from "${resolve("lib/zkas/connection.ts")}";`,
      resolveDir: resolve("."),
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "esm",
    target: "es2022",
    write: false,
    plugins: [
      {
        name: "get-account-boundaries",
        setup(plugin) {
          plugin.onResolve({ filter: /.*/ }, (args) =>
            mocks[args.path]
              ? { path: args.path, namespace: "account-mock" }
              : undefined,
          );
          plugin.onLoad(
            { filter: /.*/, namespace: "account-mock" },
            (args) => ({
              contents: mocks[args.path],
              loader: "js",
            }),
          );
        },
      },
    ],
  });
  const dir = mkdtempSync(join(tmpdir(), "zkas-get-account-"));
  const file = join(dir, "account.mjs");
  writeFileSync(file, result.outputFiles[0].contents);
  stop();
  return {
    module: (await import(
      pathToFileURL(file).href
    )) as typeof import("@/api/background/handlers/zkas/get-account") & {
      zkasConnectionStore: typeof import("@/lib/zkas/connection").zkasConnectionStore;
    },
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

/**
 * The bundled handler with a held selection check: `selectionOpen()` resolves
 * once the next request is inside `checkSelection`, `releaseSelection()` lets
 * it continue.
 */
async function getAccountHarness() {
  const values = new Map<string, unknown>();
  let releaseSelection = () => {};
  let selectionStarted = () => {};
  const account = { ...selected, address: "zkas:dummy-address" };
  Object.assign(globalThis, {
    storage: {
      getItem: async (key: string) => values.get(key) ?? null,
      setItem: async (key: string, value: unknown) => {
        values.set(key, value);
      },
    },
    __accountDeps: {
      account,
      checkSelection: () =>
        new Promise<void>((resolve) => {
          releaseSelection = resolve;
          selectionStarted();
        }),
    },
  });
  const { module, cleanup } = await builtGetAccount();
  const responses: unknown[] = [];
  return {
    account,
    values,
    responses,
    store: module.zkasConnectionStore,
    cleanup,
    request: () => {
      const open = new Promise<void>((resolve) => {
        selectionStarted = resolve;
      });
      const reply = module.zkasGetAccountHandler(
        1,
        { id: "page-1", origin } as never,
        (value) => responses.push(value),
        {} as never,
      );
      return { reply, open };
    },
    releaseSelection: () => releaseSelection(),
  };
}

test("a website disconnected while the selection check is awaited gets no address", async () => {
  const flow = await getAccountHarness();
  try {
    // Connected throughout: the page gets its address.
    await flow.store.add(origin, selected);
    const connected = flow.request();
    await connected.open;
    flow.releaseSelection();
    await connected.reply;
    expect(flow.responses).toEqual([
      {
        id: "page-1",
        response: { address: flow.account.address, network: "mainnet" },
      },
    ]);

    // Disconnected while the selection check is still open: rejected.
    flow.responses.length = 0;
    const revoked = flow.request();
    await revoked.open;
    await flow.store.remove(origin);
    flow.releaseSelection();
    await expect(revoked.reply).rejects.toThrow(
      "Connect this website to ZKas first",
    );
    expect(flow.responses).toEqual([]);
  } finally {
    flow.cleanup();
  }
});

test("a website disconnected and connected again while the selection check is awaited gets no address", async () => {
  const flow = await getAccountHarness();
  try {
    await flow.store.add(origin, selected);
    const pending = flow.request();
    await pending.open;
    // Same origin, same account: the grant is back at release, but it is not
    // the grant this request started under, so only the generation stops it.
    await flow.store.remove(origin);
    await flow.store.add(origin, selected);
    expect(
      hasZKasConnection(await flow.store.list(), origin, flow.account),
    ).toBe(true);
    flow.releaseSelection();
    await expect(pending.reply).rejects.toThrow(
      "Connect this website to ZKas first",
    );
    expect(flow.responses).toEqual([]);
  } finally {
    flow.cleanup();
  }
});

test("a disconnect after the last grant check, before the reply, gets no address", async () => {
  const flow = await getAccountHarness();
  try {
    await flow.store.add(origin, selected);
    const pending = flow.request();
    await pending.open;
    // The grant read after the selection check still shows the website, and
    // the disconnect starts as it is read, after that check's generation
    // compare: only the check right before the reply can stop it.
    let disconnect: Promise<void> | undefined;
    const granted = flow.values.get(ZKAS_CONNECTIONS_KEY) as object;
    flow.values.set(
      ZKAS_CONNECTIONS_KEY,
      new Proxy(granted, {
        get(target, key, receiver) {
          if (key === origin) disconnect ??= flow.store.remove(origin);
          return Reflect.get(target, key, receiver);
        },
      }),
    );
    flow.releaseSelection();
    await expect(pending.reply).rejects.toThrow(
      "Connect this website to ZKas first",
    );
    expect(disconnect).toBeDefined();
    await disconnect;
    expect(flow.responses).toEqual([]);
  } finally {
    flow.cleanup();
  }
});
