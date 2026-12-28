/**
 * Opens the full-tab UTXO list. Without parameters an open list is focused
 * instead. A tab is never navigated: it may be in the middle of a combine.
 */
export async function openUtxoPage({
  select,
  raw = false,
}: {
  /** Goes straight to the review of the small UTXOs, or says why there is none. */
  select?: "small";
  /** With Raw Details open. */
  raw?: boolean;
} = {}): Promise<void> {
  const url = new URL(browser.runtime.getURL("/popup.html"));
  const query = new URLSearchParams({
    ...(select && { select }),
    ...(raw && { raw: "1" }),
  }).toString();
  if (!query) {
    const tabs = await browser.tabs.query({ url: url.toString() });
    url.hash = "/utxo";
    const open = tabs.find((tab) => tab.url === url.toString());
    if (open?.id !== undefined) {
      await browser.tabs.update(open.id, { active: true });
      await browser.windows.update(open.windowId, { focused: true });
      return;
    }
  }
  url.hash = query ? `/utxo?${query}` : "/utxo";
  await browser.tabs.create({ url: url.toString() });
}
