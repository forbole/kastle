/**
 * What a setup screen shows when the wallet was saved but the daemon did not
 * accept its viewing key. Kept free of imports so every setup screen, and the
 * specs that stub their neighbours, render the same copy.
 */
export function zkasRegistrationPendingNotice(cause: unknown): string {
  const retries =
    "The wallet works locally, and Kastle retries when you open ZKAS or ZKas settings.";
  if (isRateLimited(cause)) {
    const wait = retryAfterSeconds(cause);
    return `Wallet saved; daemon registration pending: the ZKas daemon limits new wallet registrations to 6 per minute for one IP address, and all wallets on the same connection share that limit. ${
      wait === undefined
        ? "Retry in a minute."
        : `Wait ${wait} second${wait === 1 ? "" : "s"} before retrying.`
    } ${retries}`;
  }
  const reason = (cause instanceof Error ? cause.message : String(cause))
    .trim()
    .replace(/\.$/, "");
  return `Wallet saved; daemon registration pending: ${reason}. ${retries}`;
}

// Read structurally rather than via `instanceof ZKasDaemonHttpError`: importing
// the client here would close an import cycle through the setup screens.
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
