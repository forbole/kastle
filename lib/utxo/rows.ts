import type { IUtxoEntry } from "@/wasm/core/kaspa";
import {
  classifyUtxoEntry,
  outpointKey,
  ownScriptSet,
  type UtxoStatus,
} from "@/lib/consolidate";
import { sompiToKas, utxoDateLabel } from "@/lib/utxo/format";
import type { UtxoGroup } from "@/ui/full-page/utxo/UtxoListPage";
import { shortAddress } from "@/ui/popup/history/format";

/** 1 KAS. A UTXO below it is "small"; exactly 1 KAS is not. */
export const SMALL_UTXO_SOMPI = 100_000_000n;

export type AccountUtxo = {
  /** Its outpoint key. */
  id: string;
  entry: IUtxoEntry;
  address: string;
  amount: bigint;
  daa: bigint;
  status: Exclude<UtxoStatus, "unsupported">;
};

/**
 * The UTXOs the user sees: everything the account's keys can sign. Token state
 * and other keys' UTXOs are only counted, in `unsupportedCount`.
 */
export function toAccountUtxos(
  entries: readonly IUtxoEntry[],
  {
    accountAddresses,
    networkId,
    virtualDaaScore,
    inUse,
  }: {
    accountAddresses: readonly string[];
    networkId: string;
    virtualDaaScore?: bigint;
    inUse?: readonly string[];
  },
): { rows: AccountUtxo[]; unsupportedCount: number } {
  const context = {
    ownScripts: ownScriptSet(accountAddresses),
    networkId,
    virtualDaaScore,
    inUse: new Set(inUse),
  };
  const rows: AccountUtxo[] = [];
  let unsupportedCount = 0;
  for (const entry of entries) {
    const status = classifyUtxoEntry(entry, context);
    if (status === "unsupported") {
      unsupportedCount++;
      continue;
    }
    rows.push({
      id: outpointKey(entry.outpoint),
      entry,
      address: String(entry.address),
      amount: BigInt(entry.amount),
      daa: BigInt(entry.blockDaaScore),
      status,
    });
  }
  return { rows, unsupportedCount };
}

/** The set the banner and the popup combine: what a send from `address` pays for. */
export function smallAvailable(
  rows: readonly AccountUtxo[],
  address: string,
): AccountUtxo[] {
  return rows.filter(
    (row) =>
      row.status === "available" &&
      row.address === address &&
      row.amount < SMALL_UTXO_SOMPI,
  );
}

export const totalSompi = (rows: readonly AccountUtxo[]) =>
  rows.reduce((sum, row) => sum + row.amount, 0n);

/** Labels are the list's React keys too, so two addresses never share one. */
function addressLabels(addresses: readonly string[]): Map<string, string> {
  const longer = (address: string) => {
    const start = address.indexOf(":") + 1;
    return `${address.slice(0, start + 10)}…${address.slice(-10)}`;
  };
  const isShared = (cut: (a: string) => string, address: string) =>
    addresses.filter((other) => cut(other) === cut(address)).length > 1;
  return new Map(
    addresses.map((address) => {
      const cut = [shortAddress, longer].find((c) => !isShared(c, address));
      return [address, cut ? cut(address) : address];
    }),
  );
}

/** One group per address that has rows, in `order` (the account's own order). */
export function toUtxoGroups(
  rows: readonly AccountUtxo[],
  {
    formatKas,
    formatFiat,
    dateOf,
  }: {
    formatKas: (kas: number) => string;
    formatFiat: (kas: number) => string;
    dateOf: (daa: bigint) => number | undefined;
  },
  order: readonly string[],
): { groups: UtxoGroup[]; totalUtxoCount: number; totalLabel: string } {
  const label = (of: readonly AccountUtxo[]) =>
    `${formatKas(sompiToKas(totalSompi(of)))} KAS`;
  const byAddress = new Map<string, AccountUtxo[]>(
    order.map((address) => [address, []]),
  );
  for (const row of rows) {
    const own = byAddress.get(row.address);
    if (own) own.push(row);
    else byAddress.set(row.address, [row]);
  }
  const used = [...byAddress].filter(([, own]) => own.length > 0);
  const labels = addressLabels(used.map(([address]) => address));
  return {
    groups: used.map(([address, own]) => ({
      addressLabel: labels.get(address)!,
      utxoCount: own.length,
      totalLabel: label(own),
      utxos: own.map(({ id, amount, daa, status }) => {
        const kas = sompiToKas(amount);
        return {
          id,
          amount: formatKas(kas),
          amountValue: kas,
          fiat: formatFiat(kas),
          date: utxoDateLabel(dateOf(daa)),
          dateValue: Number(daa),
          status: status === "available" ? undefined : status,
        };
      }),
    })),
    totalUtxoCount: rows.length,
    totalLabel: label(rows),
  };
}
