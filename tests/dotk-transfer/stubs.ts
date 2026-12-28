// Stubs for the wallet hooks and the Registrar the dotK transfer reaches into.
// Scenario knobs: writes=1 starts with the writes flag on, submit=hold keeps
// submit pending until window.__dotkTransfer.release().
import { createContext } from "react";

export const TXID = "f".repeat(64);

type Flags = Record<string, boolean>;

declare global {
  interface Window {
    __dotkTransfer: {
      plans: { name: string; recipient: string }[];
      submits: string[];
      openedTabs: string[];
      setFlags: (next: Flags) => void;
      release?: () => void;
    };
  }
}

const query = new URLSearchParams(location.search);
const h = () => window.__dotkTransfer;

// PostHog: the real useFeatureFlags reads this one and drives the real gate.
let flags: Flags = {
  dotk_reads_enabled_extension: true,
  dotk_writes_enabled_extension: query.has("writes"),
};
const listeners = new Set<() => void>();
const postHog = {
  getFeatureFlags: () => flags,
  onFeatureFlags: (cb: () => void) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
};
export const PostHogWrapperContext = createContext({ postHog });

window.__dotkTransfer = {
  plans: [],
  submits: [],
  openedTabs: [],
  setFlags: (next) => {
    flags = { ...flags, ...next };
    listeners.forEach((cb) => cb());
  },
};

// Registrar
export function makeRegistrar() {
  return {
    planTransfer: async (name: string, recipient: string) => {
      h().plans.push({ name, recipient });
      return {
        recipient,
        fee: 20_000n,
        cards: { subnamesDropped: [], swept: 0 },
      };
    },
    submit: async (plan: { recipient: string }) => {
      h().submits.push(plan.recipient);
      if (query.get("submit") === "hold")
        await new Promise<void>((r) => (h().release = r));
      return TXID;
    },
  };
}

// Wallet, network and prices
const account = { address: "kaspa:qowner", publicKeys: [] };
export function useWalletManager() {
  return { account, wallet: { type: "mnemonic" } };
}
export function useKaspaHotWalletSigner() {
  return {};
}
export function useRpcClientStateful() {
  return { rpcClient: {}, networkId: "mainnet" };
}
export function useRecentAddresses() {
  return { recentAddresses: [], addRecentAddress: async () => {} };
}
export function useKaspaPrice() {
  return { kaspaPrice: 0.1 };
}
export function useCurrencyValue(usd: number) {
  return { amount: usd, code: "USD" };
}
export function useAnalytics() {
  return { emitSendCompleted: () => {} };
}
export function useResolveRecipient() {
  return async (input: string) => ({ address: input });
}

export const explorerTxLinks = { mainnet: "https://explorer.kaspa.org/txs/" };

// Extension plumbing
(window as unknown as { browser: unknown }).browser = {
  tabs: { create: ({ url }: { url: string }) => h().openedTabs.push(url) },
};
export const browser = {};
export const Method = {};
export const captureException = () => {};
export const storage = {
  getItem: async () => null,
  setItem: async () => {},
  watch: () => () => {},
  defineItem: () => ({ getValue: async () => null, watch: () => () => {} }),
};
// lib/utils maps this enum at import time.
export const SighashType = {};
