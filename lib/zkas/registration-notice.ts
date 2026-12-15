import { DEFAULT_ZKAS_DAEMON_ORIGIN } from "./history-config";

/**
 * What a setup screen shows when the wallet was saved but the daemon did not
 * accept its viewing key. `daemonOrigin` is the daemon the screen registered
 * with: only the hosted daemon's limit is stated with numbers, because a
 * self-hosted daemon has no such limit. `lead` opens the notice: what was
 * saved before registration failed.
 */
export function zkasRegistrationPendingNotice(
  cause: unknown,
  daemonOrigin: string | undefined,
  lead = "Wallet saved; daemon registration pending",
): string {
  const retries =
    "The wallet works locally, and Kastle retries when you open ZKAS or ZKas settings.";
  if (isRateLimited(cause)) {
    const wait = retryAfterSeconds(cause);
    if (daemonOrigin === DEFAULT_ZKAS_DAEMON_ORIGIN) {
      return `${lead}: wallet.zkas.info counts wallet registrations and removals against a limit of 6 per minute per IP address, shared by every wallet on that connection and by anyone else behind the same address; over Tor the limit is 60 per minute, shared by all Tor users. ${
        wait === undefined
          ? "Retry in a minute."
          : `Wait ${formatWait(wait)} before retrying.`
      } ${retries}`;
    }
    return `${lead}: the ZKas daemon is limiting requests. ${
      wait === undefined
        ? "Retry later."
        : `It asked Kastle to wait ${formatWait(wait)} before retrying.`
    } ${retries}`;
  }
  const reason = (cause instanceof Error ? cause.message : String(cause))
    .trim()
    .replace(/\.$/, "");
  return `${lead}: ${reason}. ${retries}`;
}

// Read structurally rather than via `instanceof ZKasDaemonHttpError`: the popup
// rethrows the daemon's failure as a plain `Error` carrying `status` and
// `retryAfterSeconds` (see `internalError` in popup-client.ts), so `instanceof`
// never matches at the setup screens.
function isRateLimited(cause: unknown): boolean {
  return (
    typeof cause === "object" &&
    cause !== null &&
    (cause as { status?: unknown }).status === 429
  );
}

function retryAfterSeconds(cause: unknown): number | undefined {
  const value = (cause as { retryAfterSeconds?: unknown }).retryAfterSeconds;
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.ceil(value)
    : undefined;
}

// `Retry-After` may be up to six digits of seconds; round up to a unit people read.
function formatWait(seconds: number): string {
  if (seconds < 60) return count(seconds, "second");
  if (seconds < 3600) return count(Math.ceil(seconds / 60), "minute");
  return count(Math.ceil(seconds / 3600), "hour");
}

function count(value: number, unit: string): string {
  return `${value} ${unit}${value === 1 ? "" : "s"}`;
}
