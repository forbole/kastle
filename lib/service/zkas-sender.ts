// The reply when the background refuses a send because of its sender: the check
// runs before any payment exists, so nothing was sent. The popup matches this
// text to offer the recovery actions; never use it once a payment may exist.
export const ZKAS_SEND_WINDOW_REJECTED =
  "Payment not sent. Open Send from your ZKAS wallet.";

export function isTrustedZKasSender(
  sender: { id?: string; url?: string },
  extensionId: string,
  extensionUrl: string,
): boolean {
  if (sender.id !== extensionId || !sender.url) return false;
  try {
    const source = new URL(sender.url);
    const extension = new URL(extensionUrl);
    return (
      source.protocol === extension.protocol && source.host === extension.host
    );
  } catch {
    return false;
  }
}
