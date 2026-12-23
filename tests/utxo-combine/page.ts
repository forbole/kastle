// What the specs on this harness share: its build, its server and how they
// read and drive the page.
import { expect, type Page } from "@playwright/test";
import { build } from "vite";
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { HarnessConfig, HarnessState } from "./stubs";

let base: string;
let server: http.Server | undefined;

/** Builds the harness and serves it to `open`. */
export async function startHarness(name: string) {
  const outDir = path.join(tmpdir(), `${name}-${process.pid}`);
  // vite.build sets NODE_ENV=production in this worker; keep it for React.
  const env = process.env.NODE_ENV;
  await build({
    configFile: path.resolve("tests/utxo-combine/vite.config.mjs"),
    build: { outDir },
  });
  if (env === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = env;
  const httpServer = http.createServer((req, res) => {
    const p = path.resolve(
      outDir,
      "." + decodeURIComponent((req.url ?? "/").split("?")[0]),
    );
    if (!p.startsWith(outDir + path.sep) && p !== outDir) {
      res.writeHead(403).end();
      return;
    }
    const file =
      existsSync(p) && statSync(p).isFile()
        ? p
        : path.join(outDir, "index.html");
    res.writeHead(200, {
      "content-type":
        {
          ".js": "text/javascript",
          ".css": "text/css",
          ".wasm": "application/wasm",
          ".svg": "image/svg+xml",
        }[path.extname(file)] ?? "text/html",
    });
    res.end(readFileSync(file));
  });
  await new Promise<void>((r) => httpServer.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(httpServer.address() as { port: number }).port}`;
  server = httpServer;
}
export const stopHarness = () => server?.close();

/** Opens the harness; the returned list fills with uncaught page errors. */
export async function open(page: Page, config: HarnessConfig, route = "/utxo") {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript((value) => {
    window.__utxoConfig = value;
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          (window as unknown as { __clip: string }).__clip = text;
        },
      },
    });
  }, config);
  await page.goto(`${base}/?route=${encodeURIComponent(route)}`);
  // the WASM is up and the page is mounted
  await page.waitForFunction(() => window.__utxo);
  return errors;
}

// bigints do not cross to the test: only what the tests read does
export const state = (page: Page) =>
  page.evaluate(() => {
    const { utxos, ...rest } = window.__utxo.state();
    return { ...rest, utxoCount: utxos.length };
  });
export const update = (
  page: Page,
  patch: Omit<Partial<HarnessState>, "node" | "utxos"> & {
    node?: Partial<HarnessState["node"]>;
  },
) => page.evaluate((p) => window.__utxo.update(p), patch);
export const addresses = (page: Page) =>
  page.evaluate(() => window.__utxo.addresses);
export const clipboard = (page: Page) =>
  page.evaluate(() => (window as unknown as { __clip?: string }).__clip ?? "");
export const stored = (page: Page, key: string) =>
  page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k) ?? "[]") as unknown[],
    key,
  );
export const combineRecords = (page: Page) =>
  stored(page, "local:utxo_combine_history") as Promise<
    { txid: string; combinedCount: number }[]
  >;
export const inFlight = (page: Page) =>
  stored(page, "session:utxo-in-flight") as Promise<
    { key: string; state: string }[]
  >;

export const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
/** UTXO rows showing `text`: their amount, or a status badge. */
export const rows = (page: Page, text: string | RegExp) =>
  page.getByRole("checkbox").filter({ hasText: text });
export const selectAll = (page: Page) =>
  page.getByRole("checkbox", { name: "Select all UTXOs", exact: true });
export const summary = (page: Page, label: string) =>
  page.getByText(label, { exact: true }).locator("../..");

export async function review(page: Page) {
  await expect(button(page, "Review")).toBeEnabled();
  await button(page, "Review").click();
  await expect(button(page, "Combine")).toBeEnabled();
}
export async function reviewAll(page: Page) {
  await selectAll(page).click();
  await review(page);
}
