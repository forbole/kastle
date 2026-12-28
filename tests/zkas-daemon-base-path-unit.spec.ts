import { expect, test } from "@playwright/test";
import {
  canonicalHistoryDaemonOrigin,
  canonicalHistoryIndexOrigin,
  DEFAULT_ZKAS_DAEMON_ORIGIN,
} from "@/lib/zkas/history-config";
import { ZKasClient, zkasDaemonEndpoint } from "@/lib/zkas/client";

const fvk = "b".repeat(192);
const address = "zkas:dummy-address";

test("the hosted daemon with its /daemon base path is the default", () => {
  expect(DEFAULT_ZKAS_DAEMON_ORIGIN).toBe("https://wallet.zkas.info/daemon");
});

test("daemon URLs accept the root form and a base path, nothing looser", () => {
  for (const value of [
    "https://daemon.example",
    "https://wallet.zkas.info/daemon",
    "https://host.example/a/b-c_d.e~f",
    "http://localhost:8765",
    "http://localhost:8765/daemon",
    "http://127.0.0.1:9000/daemon",
  ])
    expect(canonicalHistoryDaemonOrigin(value)).toBe(value);
  for (const value of [
    "https://daemon.example/",
    "https://wallet.zkas.info/daemon/",
    "https://wallet.zkas.info/daemon/api",
    "https://wallet.zkas.info/API",
    "https://wallet.zkas.info//daemon",
    "https://wallet.zkas.info/da%20emon",
    "https://wallet.zkas.info/a/../daemon",
    "https://wallet.zkas.info/daemon?x=1",
    "https://wallet.zkas.info/daemon#x",
    "https://user:pw@wallet.zkas.info/daemon",
    "http://wallet.zkas.info/daemon",
    "http://localhost/daemon",
    "ftp://wallet.zkas.info/daemon",
  ])
    expect(() => canonicalHistoryDaemonOrigin(value), value).toThrow(
      "Invalid configured history origin",
    );
});

test("the history index stays origin-only", () => {
  expect(canonicalHistoryIndexOrigin("https://index.example")).toBe(
    "https://index.example",
  );
  expect(() => canonicalHistoryIndexOrigin("https://index.example/x")).toThrow(
    "Invalid configured history origin",
  );
});

test("every route joins onto the base once, never duplicating /api", async () => {
  expect(zkasDaemonEndpoint("https://daemon.example", "/api/status")).toBe(
    "https://daemon.example/api/status",
  );
  expect(
    zkasDaemonEndpoint("https://wallet.zkas.info/daemon", "/api/wallet/watch"),
  ).toBe("https://wallet.zkas.info/daemon/api/wallet/watch");
  expect(() =>
    zkasDaemonEndpoint("https://wallet.zkas.info/daemon/api", "/api/status"),
  ).toThrow(/without \/api/);
  expect(() =>
    zkasDaemonEndpoint("https://wallet.zkas.info/daemon", "/status"),
  ).toThrow("Invalid ZKas daemon route");

  for (const [base, prefix] of [
    ["https://daemon.example", "https://daemon.example"],
    ["https://wallet.zkas.info/daemon", "https://wallet.zkas.info/daemon"],
  ] as const) {
    const urls: string[] = [];
    const client = new ZKasClient({
      baseUrl: base,
      network: "mainnet",
      token: "c".repeat(32),
      fetch: (async (input: RequestInfo | URL) => {
        const url = String(input);
        urls.push(url);
        const path = url.slice(prefix.length);
        const body =
          path === "/api/status"
            ? {
                has_wallet: false,
                address: null,
                network: "mainnet",
                node_connected: true,
                daa_score: 1,
                synced: true,
              }
            : path === "/api/wallet/watch"
              ? { address }
              : path === "/api/wallet/balance"
                ? { balance_sompi: "1" }
                : { recoverableHistory: true, total: 0, rows: [] };
        return new Response(
          path === "/api/wallet/delete" ? null : JSON.stringify(body),
          { status: 200 },
        );
      }) as typeof fetch,
    });
    await client.state(fvk, address);
    await client.history();
    expect(await client.deleteWallet(fvk)).toBe("deleted");
    expect(urls).toEqual([
      `${prefix}/api/status`,
      `${prefix}/api/wallet/watch`,
      `${prefix}/api/wallet/balance`,
      `${prefix}/api/wallet/history?limit=30`,
      `${prefix}/api/wallet/delete`,
    ]);
    expect(urls.every((url) => !url.includes("/api/api"))).toBe(true);
  }
});
