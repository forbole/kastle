/**
 * What a setup screen shows when the wallet was saved but the daemon did not
 * accept its viewing key. Kept free of imports so every setup screen, and the
 * specs that stub their neighbours, render the same copy.
 */
export function zkasRegistrationPendingNotice(cause: unknown): string {
  const reason = (cause instanceof Error ? cause.message : String(cause))
    .trim()
    .replace(/\.$/, "");
  return `Wallet saved; daemon registration pending: ${reason}. The wallet works locally, and Kastle retries when you open ZKAS or ZKas settings.`;
}
