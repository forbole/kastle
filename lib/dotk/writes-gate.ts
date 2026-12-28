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
