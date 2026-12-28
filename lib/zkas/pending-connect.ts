import type { NetworkType } from "@/lib/network-type";

/**
 * A ZKas daemon setup the user confirmed, saved before the browser's
 * permission prompt. Chrome closes the popup to show that prompt, which ends
 * the click that asked; the next popup finishes the setup from this record.
 */
export type PendingZKasConnect = {
  id: string;
  daemonUrl: string;
  indexUrl: string;
  origins: string[];
  walletId: string | undefined;
  accountIndex: number | undefined;
  /** The stored sources when the user confirmed; a change means another window set them. */
  expectedDaemon: string | null;
  expectedIndex: string | null;
  networkId: NetworkType;
  createdAt: number;
};

export const ZKAS_PENDING_CONNECT_KEY = "local:zkas-pending-connect";
export const ZKAS_CONNECT_LOCK = "kastle:zkas-connect";
export const ZKAS_PENDING_CONNECT_TTL_MS = 30 * 60 * 1000;

export const isPendingZKasConnectExpired = (
  pending: PendingZKasConnect,
  now = Date.now(),
) =>
  !(now >= pending.createdAt) ||
  now - pending.createdAt > ZKAS_PENDING_CONNECT_TTL_MS;

/**
 * Saves a new record and returns it at once, with `saved` settling when the
 * write does (false if it failed). Not async: a click handler calls it right
 * before the permission request, and must not await before that request.
 */
export function startPendingZKasConnect(
  fields: Omit<PendingZKasConnect, "id" | "createdAt">,
): { pending: PendingZKasConnect; saved: Promise<boolean> } {
  const pending = { ...fields, id: crypto.randomUUID(), createdAt: Date.now() };
  let saved: Promise<boolean>;
  try {
    saved = storage.setItem(ZKAS_PENDING_CONNECT_KEY, pending).then(
      () => true,
      () => false,
    );
  } catch {
    saved = Promise.resolve(false);
  }
  return { pending, saved };
}

export async function readPendingZKasConnect() {
  return storage.getItem<PendingZKasConnect>(ZKAS_PENDING_CONNECT_KEY);
}

/** Removes the record if it is still the one with `id`. */
export async function clearPendingZKasConnect(id: string) {
  const current = await readPendingZKasConnect();
  if (current?.id === id) await storage.removeItem(ZKAS_PENDING_CONNECT_KEY);
}

export async function withZKasConnectLock<T>(
  operation: () => Promise<T>,
): Promise<T> {
  if (!navigator.locks)
    throw new Error("ZKas setup locking is unavailable in this browser");
  return navigator.locks.request(ZKAS_CONNECT_LOCK, operation);
}
