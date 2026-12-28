// dotK v1 is frozen while its names migrate to v2. Closed until the live
// `dotk_writes_enabled_extension` flag resolves to exactly `true`.
export const DOTK_WRITES_FROZEN_MESSAGE =
  "dotK writes are paused while dotK migrates to v2. Your names stay in your wallet.";

let writesEnabled = false;

export function setDotkWritesEnabled(enabled: boolean): void {
  writesEnabled = enabled === true;
}

export function areDotkWritesEnabled(): boolean {
  return writesEnabled;
}

export function assertDotkWritesEnabled(): void {
  if (!writesEnabled) throw new Error(DOTK_WRITES_FROZEN_MESSAGE);
}

/** True when e is the frozen-write refusal, direct or wrapped by the SDK Registrar's NodeError. */
export function isDotkWritesFrozenError(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  if (e.message === DOTK_WRITES_FROZEN_MESSAGE) return true;
  return (
    e.cause instanceof Error && e.cause.message === DOTK_WRITES_FROZEN_MESSAGE
  );
}
