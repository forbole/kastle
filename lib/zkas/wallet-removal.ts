/**
 * Wallets whose viewing keys are being deleted from ZKas daemons, and the
 * watch registrations still in flight for each wallet. Background memory
 * only: a restart clears it, which is safe once the local wallet is gone.
 * Wallet IDs are random, so a removed wallet's marker is never cleared.
 */
export class ZKasWalletRemovals {
  private readonly removing = new Set<string>();
  private readonly watches = new Map<string, Set<Promise<unknown>>>();

  assertNotRemoving(walletId: string): void {
    if (this.removing.has(walletId))
      throw new Error(
        "This wallet is being removed, so it cannot be registered with a ZKas daemon",
      );
  }

  /** Sends a watch registration, unless the wallet is being removed. */
  watch<T>(walletId: string, send: () => Promise<T>): Promise<T> {
    this.assertNotRemoving(walletId);
    const pending = send();
    const inFlight = this.watches.get(walletId) ?? new Set();
    this.watches.set(walletId, inFlight);
    inFlight.add(pending);
    const settled = () => {
      inFlight.delete(pending);
      if (inFlight.size === 0 && this.watches.get(walletId) === inFlight)
        this.watches.delete(walletId);
    };
    pending.then(settled, settled);
    return pending;
  }

  /**
   * Refuses every later registration for the wallet, then waits up to
   * `timeoutMs` for the ones already sent. False if one is still pending, or
   * ended without an answer from the daemon (a timeout or network error leaves
   * the request possibly still landing there).
   */
  async begin(walletId: string, timeoutMs: number): Promise<boolean> {
    this.removing.add(walletId);
    const inFlight = [...(this.watches.get(walletId) ?? [])];
    if (inFlight.length === 0) return true;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        Promise.all(
          inFlight.map((watch) => watch.then(() => true, answeredByDaemon)),
        ).then((drained) => drained.every(Boolean)),
        new Promise<boolean>((resolve) => {
          timeout = setTimeout(() => resolve(false), timeoutMs);
        }),
      ]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }
}

/**
 * True for a definite HTTP answer from the daemon: `ZKasDaemonHttpError`, or
 * the same `status` shape. Read structurally, as `registration-notice.ts` does.
 */
function answeredByDaemon(cause: unknown): boolean {
  const status =
    typeof cause === "object" && cause !== null
      ? (cause as { status?: unknown }).status
      : undefined;
  return (
    typeof status === "number" &&
    Number.isInteger(status) &&
    status >= 100 &&
    status <= 599
  );
}

export const zkasWalletRemovals = new ZKasWalletRemovals();
