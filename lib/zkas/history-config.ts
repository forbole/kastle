import type { Settings } from "@/contexts/SettingsContext";
import type { ZKasNetwork } from "./client";

// The hosted v1 wallet daemon. The name predates base paths: the value is the
// daemon base URL that every `/api/...` route joins onto.
export const DEFAULT_ZKAS_DAEMON_ORIGIN = "https://wallet.zkas.info/daemon";
export const DEFAULT_ZKAS_HISTORY_INDEX_ORIGIN =
  "https://matjam.mooncake.space";

export const ZKAS_MAINNET_GENESIS =
  "b63f7fe8e50402af34790265e299bb1ba63e943b91a59a670e5971b7a9e84e6f";

const BASE_PATH_SEGMENT = /^[A-Za-z0-9_~-][A-Za-z0-9._~-]*$/;

/**
 * A daemon may sit under a base path (`https://host/daemon`). Each segment is
 * plain unreserved characters, there is no trailing slash, and the path never
 * ends in `/api`, because the client appends `/api/...` itself.
 */
function isDaemonBasePath(pathname: string): boolean {
  const segments = pathname.slice(1).split("/");
  return (
    segments.every((segment) => BASE_PATH_SEGMENT.test(segment)) &&
    segments[segments.length - 1].toLowerCase() !== "api"
  );
}

function canonicalHistoryOrigin(value: string, allowBasePath = false): string {
  if (typeof value !== "string" || value.length > 256) {
    throw new Error("Invalid configured history origin");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid configured history origin");
  }
  const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  const port = Number(url.port);
  const root = url.pathname === "/";
  if (
    value !== (root ? url.origin : `${url.origin}${url.pathname}`) ||
    url.username ||
    url.password ||
    (!root && !(allowBasePath && isDaemonBasePath(url.pathname))) ||
    url.search ||
    url.hash ||
    !(
      url.protocol === "https:" ||
      (url.protocol === "http:" &&
        loopback &&
        /^[1-9][0-9]{0,4}$/.test(url.port) &&
        port <= 65535 &&
        port !== 80)
    )
  ) {
    throw new Error("Invalid configured history origin");
  }
  return value;
}

export function requireHistoryIndexOrigin(settings: Settings): string {
  const value = settings.zkasHistoryIndexUrls?.mainnet;
  return canonicalHistoryIndexOrigin(
    value === undefined ? DEFAULT_ZKAS_HISTORY_INDEX_ORIGIN : value,
  );
}

export function effectiveZKasDaemonOrigin(
  settings: Settings,
  network: ZKasNetwork = "mainnet",
): string {
  const value = settings.zkasDaemonUrls?.[network];
  if (value === undefined && network !== "mainnet")
    throw new Error("Add a ZKas wallet daemon before using this network");
  return canonicalHistoryDaemonOrigin(
    value === undefined ? DEFAULT_ZKAS_DAEMON_ORIGIN : value,
  );
}

export function effectiveZKasSource(settings: Settings): {
  daemonUrl: string;
  indexUrl: string;
} {
  return {
    daemonUrl: effectiveZKasDaemonOrigin(settings),
    indexUrl: requireHistoryIndexOrigin(settings),
  };
}

export function canonicalHistoryIndexOrigin(value: string): string {
  return canonicalHistoryOrigin(value);
}

export function canonicalHistoryDaemonOrigin(value: string): string {
  return canonicalHistoryOrigin(value, true);
}

export function historyIndexHostPattern(value: string): string {
  const url = new URL(canonicalHistoryOrigin(value));
  return `${url.protocol}//${url.hostname}/*`;
}

export function assertHistoryGenesis(value: string): void {
  if (value !== ZKAS_MAINNET_GENESIS) {
    throw new Error("History network genesis changed");
  }
}
