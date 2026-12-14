import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { build, stop } from "esbuild";
import type { Settings } from "@/contexts/SettingsContext";
import {
  hasConfiguredZKasDaemon,
  requireZKasDaemonUrl,
  selectZKasNetworkWithSources,
  selectZKasNetworkWithDaemon,
} from "@/lib/zkas/setup";
import { effectiveZKasSource } from "@/lib/zkas/history-config";
import { ZKasDaemonHttpError } from "@/lib/zkas/client";
import { zkasRegistrationPendingNotice } from "@/lib/zkas/registration-notice";

const root = process.cwd();

test("ZKas wallet creation still requires explicit daemon setup", () => {
  const settings = {
    networkId: "mainnet",
    preview: true,
    activeChain: "zkas",
  } as Settings;
  expect(() => requireZKasDaemonUrl(settings, "mainnet")).toThrow(
    /add a ZKas wallet daemon/i,
  );
  expect(
    requireZKasDaemonUrl(
      {
        ...settings,
        zkasDaemonUrls: { mainnet: "https://daemon.example" },
      },
      "mainnet",
    ),
  ).toBe("https://daemon.example");
});

test("a default endpoint does not count as first-use daemon approval", () => {
  expect(hasConfiguredZKasDaemon({} as Settings)).toBe(false);
  expect(
    hasConfiguredZKasDaemon({
      zkasDaemonUrls: { mainnet: "https://zkwd.mooncake.space" },
    } as Settings),
  ).toBe(true);
  expect(
    hasConfiguredZKasDaemon({
      zkasDaemonUrls: { mainnet: "" },
    } as Settings),
  ).toBe(false);
  expect(
    hasConfiguredZKasDaemon({
      zkasDaemonUrls: { mainnet: "http://remote.example" },
    } as Settings),
  ).toBe(false);
});

test("ZKas selection rechecks the current settings snapshot for a daemon", () => {
  const staleWindow = {
    networkId: "mainnet",
    preview: true,
    activeChain: "kaspa",
    zkasDaemonUrls: { mainnet: "https://old.example" },
  } as Settings;
  const currentStorage = { ...staleWindow, zkasDaemonUrls: {} };
  expect(() => selectZKasNetworkWithDaemon(currentStorage, true)).toThrow(
    /add a ZKas wallet daemon/i,
  );
  expect(
    selectZKasNetworkWithDaemon(currentStorage, true, "https://new.example"),
  ).toMatchObject({
    activeChain: "zkas",
    zkasDaemonUrls: { mainnet: "https://new.example" },
  });
});

test("effective source is stable across migration and changes with either explicit override", () => {
  const legacy = { networkId: "mainnet" } as Settings;
  const migrated = {
    ...legacy,
    zkasDaemonUrls: { mainnet: "https://wallet.zkas.info/daemon" },
    zkasHistoryIndexUrls: { mainnet: "https://matjam.mooncake.space" },
  } as Settings;
  expect(effectiveZKasSource(legacy)).toEqual(effectiveZKasSource(migrated));
  expect(
    effectiveZKasSource({
      ...legacy,
      zkasDaemonUrls: { mainnet: "https://other.example" },
    } as Settings),
  ).not.toEqual(effectiveZKasSource(legacy));
  expect(
    effectiveZKasSource({
      ...legacy,
      zkasHistoryIndexUrls: { mainnet: "https://other.example" },
    } as Settings),
  ).not.toEqual(effectiveZKasSource(legacy));
  expect(() =>
    effectiveZKasSource({
      ...legacy,
      zkasDaemonUrls: { mainnet: "" },
    } as Settings),
  ).toThrow();
});

test("stale daemon save cannot replace a changed custom endpoint", () => {
  const earlier = {
    networkId: "mainnet",
    preview: true,
    activeChain: "kaspa",
    zkasDaemonUrls: { mainnet: "https://earlier.example" },
  } as Settings;
  const latest = {
    ...earlier,
    zkasDaemonUrls: { mainnet: "https://latest.example" },
  };
  expect(() =>
    selectZKasNetworkWithDaemon(
      latest,
      true,
      "https://new.example",
      earlier.zkasDaemonUrls?.mainnet,
    ),
  ).toThrow(/changed in another window/i);
});

test("Connect writes both selected origins together and rejects a stale index", () => {
  const settings = {
    networkId: "mainnet",
    preview: true,
    activeChain: "kaspa",
    zkasDaemonUrls: { mainnet: "https://old-daemon.example" },
    zkasHistoryIndexUrls: { mainnet: "https://old-index.example" },
  } as Settings;
  const selected = {
    daemonUrl: "https://new-daemon.example",
    indexUrl: "https://new-index.example",
    expectedDaemon: "https://old-daemon.example",
    expectedIndex: "https://old-index.example",
  };
  expect(selectZKasNetworkWithSources(settings, true, selected)).toMatchObject({
    activeChain: "zkas",
    zkasDaemonUrls: { mainnet: selected.daemonUrl },
    zkasHistoryIndexUrls: { mainnet: selected.indexUrl },
  });
  expect(() =>
    selectZKasNetworkWithSources(
      {
        ...settings,
        zkasHistoryIndexUrls: { mainnet: "https://another-index.example" },
      },
      true,
      selected,
    ),
  ).toThrow(/changed in another window/i);
});

test("experimental setup, wallet creation, and imports wire daemon registration", () => {
  const devMode = fs.readFileSync(
    path.join(root, "components/screens/DevMode.tsx"),
    "utf8",
  );
  const settingsPage = fs.readFileSync(
    path.join(root, "components/screens/zkas/ZKasSettings.tsx"),
    "utf8",
  );
  const addWallet = fs.readFileSync(
    path.join(root, "components/screens/AddWallet.tsx"),
    "utf8",
  );
  const importPhrase = fs.readFileSync(
    path.join(root, "components/screens/full-pages/ImportRecoveryPhrase.tsx"),
    "utf8",
  );
  const importSeed = fs.readFileSync(
    path.join(root, "components/screens/full-pages/ImportZKasSeed.tsx"),
    "utf8",
  );
  const keyService = fs.readFileSync(
    path.join(root, "lib/zkas/key-service.ts"),
    "utf8",
  );
  const networkSwitch = fs.readFileSync(
    path.join(root, "hooks/useSwitchNetwork.ts"),
    "utf8",
  );
  const popupClient = fs.readFileSync(
    path.join(root, "lib/zkas/popup-client.ts"),
    "utf8",
  );
  const privateTransport = fs.readFileSync(
    path.join(root, "lib/service/handlers/zkas-daemon-transport.ts"),
    "utf8",
  );
  const walletManager = fs.readFileSync(
    path.join(root, "contexts/WalletManagerContext.tsx"),
    "utf8",
  );
  expect(devMode).toContain('navigate("/zkas/settings")');
  expect(settingsPage).toContain("registerSelectedZKasWallet");
  expect(settingsPage).toContain("switchZKasNetwork(daemonUrl");
  expect(settingsPage.indexOf("browser.permissions.request")).toBeLessThan(
    settingsPage.indexOf("getSelectedZKasAddress()"),
  );
  expect(settingsPage).toContain("withWalletSettingsLock");
  expect(settingsPage.indexOf("withWalletSettingsLock")).toBeLessThan(
    settingsPage.indexOf("switchZKasNetwork(daemonUrl"),
  );
  expect(settingsPage).toContain("deferKaspaAddressRefresh: true");
  expect(settingsPage.indexOf("await refreshKaspaAddresses(")).toBeGreaterThan(
    settingsPage.indexOf("withWalletSettingsLock"),
  );
  expect(settingsPage).toContain("if (setupFailed) throw setupFailure");
  expect(settingsPage).toMatch(/history and balance/i);
  expect(addWallet).toContain("getZKasDaemonBirthday");
  expect(addWallet).toContain("registerSelectedZKasWallet");
  expect(addWallet).toMatch(/registerSelectedZKasWallet\([\s\S]*birthday/);
  expect(importPhrase).toContain("registerSelectedZKasWallet");
  expect(importSeed).toContain("registerSelectedZKasWallet");
  expect(popupClient).toContain("Method.ZKAS_DAEMON_REGISTER");
  expect(privateTransport).toContain(
    "origin !== canonicalDaemonBearerOrigin(expectedOrigin)",
  );
  expect(keyService).not.toContain("zkasBirthday");
  expect(popupClient).toContain("birthday = 0");
  expect(popupClient).not.toContain("credentials.birthday");
  expect(networkSwitch).toContain("refreshKaspaAddresses(NetworkType.Mainnet)");
  expect(walletManager).toContain("storage.getItem<Settings>(SETTINGS_KEY)");
  expect(walletManager).toContain("latestSettings?.networkId ?? networkId");
});

const tail =
  " The wallet works locally, and Kastle retries when you open ZKAS or ZKas settings.";
const limit =
  "Wallet saved; daemon registration pending: the ZKas daemon limits new wallet registrations to 6 per minute for one IP address, and all wallets on the same connection share that limit.";

test("a rate-limited registration explains the per-IP limit and the wait", () => {
  // The wait comes from the error the client throws on a rate limit.
  expect(zkasRegistrationPendingNotice(new ZKasDaemonHttpError(429, 10))).toBe(
    `${limit} Wait 10 seconds before retrying.${tail}`,
  );
  expect(zkasRegistrationPendingNotice(new ZKasDaemonHttpError(429, 1))).toBe(
    `${limit} Wait 1 second before retrying.${tail}`,
  );
  // Read structurally, so a plain object with the same fields works too.
  expect(
    zkasRegistrationPendingNotice({ status: 429, retryAfterSeconds: 7 }),
  ).toBe(`${limit} Wait 7 seconds before retrying.${tail}`);

  // No usable wait: ask for a retry in a minute.
  for (const cause of [
    new ZKasDaemonHttpError(429),
    { status: 429, retryAfterSeconds: 0 },
    { status: 429, retryAfterSeconds: Number.NaN },
    { status: 429, retryAfterSeconds: "10" },
  ]) {
    expect(zkasRegistrationPendingNotice(cause)).toBe(
      `${limit} Retry in a minute.${tail}`,
    );
  }

  // Every other cause keeps the generic wording with the daemon's reason.
  expect(zkasRegistrationPendingNotice(new ZKasDaemonHttpError(500))).toBe(
    `Wallet saved; daemon registration pending: ZKas daemon returned HTTP 500.${tail}`,
  );
  expect(zkasRegistrationPendingNotice(new Error("Daemon offline."))).toBe(
    `Wallet saved; daemon registration pending: Daemon offline.${tail}`,
  );
  expect(zkasRegistrationPendingNotice("WASM said no")).toBe(
    `Wallet saved; daemon registration pending: WASM said no.${tail}`,
  );

  // The limit copy is written for users, not operators.
  for (const cause of [
    new ZKasDaemonHttpError(429, 10),
    new ZKasDaemonHttpError(429),
  ]) {
    expect(zkasRegistrationPendingNotice(cause)).not.toMatch(
      /bucket|nginx|\b\d{3}\b/i,
    );
  }
});

// Every handler the dispatcher imports, stubbed to throw what the test chose.
const stubbedHandlers = [
  "keyringStatusHandler",
  "keyringInitialize",
  "keyringUnlock",
  "keyringLock",
  "keyringAddWalletSecret",
  "keyringGetWalletSecret",
  "keyringReset",
  "keyringRemoveWalletSecret",
  "reopenPopup",
  "keyringCheckPassword",
  "keyringChangePassword",
  "kaspaSignTransactionHandler",
  "kaspaSignMessageHandler",
  "kaspaSignInputDigestHandler",
  "kaspaSignBraidDepositHandler",
  "kaspaGetPublicKeysHandler",
  "evmGetPublicKeyHandler",
  "evmSignTransactionHandler",
  "evmSignTypedDataHandler",
  "evmSignMessageHandler",
  "zkasGetAccount",
  "zkasGetSelectedAddress",
  "zkasGetSwitchAccounts",
  "zkasPaymentStatus",
  "zkasPaymentClear",
  "zkasConnectionRemove",
  "zkasPreviewSeed",
  "zkasImportSeed",
  "zkasDappCheck",
  "zkasDappComplete",
  "zkasDappPendingGet",
  "zkasHistoryGrantComplete",
  "zkasHistoryGrantPendingGet",
  "zkasHistoryGrantsList",
  "zkasHistoryGrantRevokeSaved",
  "zkasDaemonBearerPair",
  "zkasDaemonBearerList",
  "zkasDaemonBearerClear",
  "zkasPaymentSendOrdinary",
  "zkasPaymentSendWebsite",
  "daemonBirthday",
  "daemonRegister",
  "daemonState",
  "daemonRecentHistory",
  "daemonForgetWallet",
];

type BusReply = Record<string, unknown>;

/**
 * The real background dispatcher and the real popup client in one bundle,
 * joined by a `sendMessage` stub that calls the dispatcher's listener, so a
 * handler's failure takes the same route it takes in the extension.
 */
async function messageBus(
  failure: (cause: {
    ZKasDaemonHttpError: typeof import("@/lib/zkas/client").ZKasDaemonHttpError;
  }) => unknown,
) {
  const result = await build({
    stdin: {
      contents: [
        'export { ExtensionService } from "@/lib/service/extension-service";',
        'export { Method } from "@/lib/service/methods";',
        'export { registerSelectedZKasWallet } from "@/lib/zkas/popup-client";',
        'export { ZKasDaemonHttpError } from "@/lib/zkas/client";',
        'export { zkasRegistrationPendingNotice } from "@/lib/zkas/registration-notice";',
      ].join("\n"),
      resolveDir: root,
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "esm",
    target: "es2022",
    write: false,
    plugins: [
      {
        name: "message-bus-boundary",
        setup(plugin) {
          plugin.onResolve({ filter: /handlers\// }, () => ({
            path: "handlers",
            namespace: "bus-mock",
          }));
          plugin.onResolve({ filter: /^@\/lib\/keyring-manager\.ts$/ }, () => ({
            path: "keyring",
            namespace: "bus-mock",
          }));
          plugin.onResolve(
            { filter: /^@\/lib\/auto-lock-manager\.ts$/ },
            () => ({ path: "autolock", namespace: "bus-mock" }),
          );
          plugin.onResolve({ filter: /^@\/lib\/utils$/ }, () => ({
            path: "utils",
            namespace: "bus-mock",
          }));
          plugin.onLoad({ filter: /.*/, namespace: "bus-mock" }, (args) => ({
            contents:
              args.path === "handlers"
                ? stubbedHandlers
                    .map(
                      (name) =>
                        `export const ${name}=async()=>{throw globalThis.__busFailure();};`,
                    )
                    .join("\n")
                : args.path === "keyring"
                  ? "export class Keyring {}"
                  : args.path === "autolock"
                    ? "export class AutoLockManager {listen(){}}"
                    : "export const sendMessage=(method,data)=>globalThis.__popupDispatch(method,data);",
            loader: "js",
          }));
        },
      },
    ],
  });
  const dir = fs.mkdtempSync(path.join(tmpdir(), "zkas-bus-"));
  const file = path.join(dir, "bus.mjs");
  fs.writeFileSync(file, result.outputFiles[0].contents);
  stop();
  const bus = (await import(pathToFileURL(file).href)) as {
    ExtensionService: typeof import("@/lib/service/extension-service").ExtensionService;
    Method: typeof import("@/lib/service/methods").Method;
    registerSelectedZKasWallet: typeof import("@/lib/zkas/popup-client").registerSelectedZKasWallet;
    ZKasDaemonHttpError: typeof import("@/lib/zkas/client").ZKasDaemonHttpError;
    zkasRegistrationPendingNotice: typeof import("@/lib/zkas/registration-notice").zkasRegistrationPendingNotice;
  };

  type Listener = (
    message: object,
    sender: object,
    sendResponse: (value: unknown) => void,
  ) => unknown;
  let listener: Listener | undefined;
  const replies: BusReply[] = [];
  const popupSender = { id: "test", url: "chrome-extension://test/popup.html" };
  const send = (message: object) =>
    new Promise<BusReply>((resolve) => {
      expect(
        listener?.(message, popupSender, (value) => {
          replies.push(value as BusReply);
          resolve(value as BusReply);
        }),
      ).toBe(true);
    });
  Object.assign(globalThis, {
    browser: {
      runtime: {
        id: "test",
        getURL: (value: string) => `chrome-extension://test${value}`,
        onMessage: {
          addListener(callback: Listener) {
            listener = callback;
          },
        },
      },
    },
    __busFailure: () => failure(bus),
    __popupDispatch: (method: string, data: object) =>
      send({ method, ...data }),
  });
  bus.ExtensionService.getInstance().startListening();

  const register = async () => {
    try {
      await bus.registerSelectedZKasWallet(
        { walletId: "wallet-1", accountIndex: 0, network: "mainnet" },
        "https://daemon.example",
      );
    } catch (cause) {
      return cause as Error & { status?: unknown; retryAfterSeconds?: unknown };
    }
    throw new Error("registration unexpectedly succeeded");
  };
  return {
    bus,
    send,
    register,
    replies,
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

test("a rate-limited registration keeps its status and wait across the message bus", async () => {
  const { bus, register, replies, cleanup } = await messageBus(
    ({ ZKasDaemonHttpError }) => new ZKasDaemonHttpError(429, 7),
  );
  try {
    const cause = await register();
    // What the setup screens show, from the error they actually catch.
    expect(bus.zkasRegistrationPendingNotice(cause)).toBe(
      `${limit} Wait 7 seconds before retrying.${tail}`,
    );
    expect(cause).toBeInstanceOf(Error);
    expect(cause.message).toBe(new bus.ZKasDaemonHttpError(429, 7).message);
    expect(cause.status).toBe(429);
    expect(cause.retryAfterSeconds).toBe(7);
    expect(replies).toEqual([
      { error: cause.message, status: 429, retryAfterSeconds: 7 },
    ]);
  } finally {
    cleanup();
  }
});

test("a rate limit without a usable wait crosses the bus as retry-in-a-minute", async () => {
  for (const retryAfter of [undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
    const { bus, register, replies, cleanup } = await messageBus(
      ({ ZKasDaemonHttpError }) => new ZKasDaemonHttpError(429, retryAfter),
    );
    try {
      const cause = await register();
      expect(bus.zkasRegistrationPendingNotice(cause)).toBe(
        `${limit} Retry in a minute.${tail}`,
      );
      expect(cause.status).toBe(429);
      expect("retryAfterSeconds" in cause).toBe(false);
      // A non-finite wait never reaches the popup.
      expect(Object.keys(replies[0]).sort()).toEqual(["error", "status"]);
    } finally {
      cleanup();
    }
  }
});

test("a non-ZKAS method keeps the error envelope it always had", async () => {
  const { bus, send, cleanup } = await messageBus(
    ({ ZKasDaemonHttpError }) => new ZKasDaemonHttpError(429, 7),
  );
  const originalError = console.error;
  console.error = () => {};
  try {
    const reply = await send({ method: bus.Method.KEYRING_STATUS });
    expect(reply).toEqual({
      error: new bus.ZKasDaemonHttpError(429, 7).message,
    });
  } finally {
    console.error = originalError;
    cleanup();
  }
});

test("only the daemon's own error carries a status across the bus", async () => {
  for (const [thrown, message] of [
    [() => new Error("Daemon offline."), "Daemon offline."],
    // WASM throws plain strings.
    [() => "WASM said no", "WASM said no"],
    // Look-alike fields on any other object are not forwarded.
    [
      () =>
        Object.assign(new Error("Lookalike."), {
          status: 429,
          retryAfterSeconds: 7,
        }),
      "Lookalike.",
    ],
  ] as const) {
    const { bus, register, replies, cleanup } = await messageBus(thrown);
    try {
      const cause = await register();
      expect(replies).toEqual([{ error: message }]);
      expect(cause.message).toBe(message);
      expect("status" in cause).toBe(false);
      expect("retryAfterSeconds" in cause).toBe(false);
      expect(bus.zkasRegistrationPendingNotice(cause)).toBe(
        `Wallet saved; daemon registration pending: ${message.replace(/\.$/, "")}.${tail}`,
      );
    } finally {
      cleanup();
    }
  }
});
