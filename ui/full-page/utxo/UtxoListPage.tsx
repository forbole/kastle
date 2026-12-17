import { useEffect, useMemo, useState } from "react";
import Button from "@/ui/general/Button";
import PageHeader from "@/ui/general/PageHeader";
import SelectByAmountPopover, {
  parseAmount,
  toSompi,
} from "@/ui/full-page/utxo/SelectByAmountPopover";
import SortPopover, { type UtxoSort } from "@/ui/full-page/utxo/SortPopover";
import UtxoAddressGroup from "@/ui/full-page/utxo/UtxoAddressGroup";
import UtxoBanner from "@/ui/popup/utxo/UtxoBanner";
import UtxoCheckbox, {
  type UtxoCheckboxState,
} from "@/ui/full-page/utxo/UtxoCheckbox";
import UtxoPageFrame from "@/ui/full-page/utxo/UtxoPageFrame";
import UtxoRow, { type UtxoItem } from "@/ui/full-page/utxo/UtxoRow";

export interface UtxoGroup {
  /** Address as shown, with its `kaspa:` prefix. */
  addressLabel: string;
  utxoCount: number;
  /** Group total as shown, e.g. "321,151.70 KAS". */
  totalLabel: string;
  utxos: UtxoItem[];
}

export interface UtxoListPageProps {
  accountName: string;
  groups: UtxoGroup[];
  /** Wallet-wide count and total as shown in the "Total:" row. */
  totalUtxoCount: number;
  totalLabel: string;
  /** KAS as shown, without the unit, in the user's decimals, e.g. "31.20". Used in the footer and the Select by amount preview. */
  formatKas: (kas: number) => string;
  /** Fiat as shown, with its symbol and the user's currency, e.g. "≈ $6.24". Used in the footer. */
  formatFiat: (kas: number) => string;
  /** Small UTXOs the banner offers to combine; the data layer counts them. */
  smallUtxoCount: number;
  initialSelectedIds?: string[];
  /** Sort the list starts with. Pass the last `onSortChange` value back so the order survives Review then Back. */
  initialSort?: UtxoSort;
  onClose?: () => void;
  /** Banner "Combine": only reports it. The data layer picks the small UTXOs and opens Review. */
  onCombineSmall?: () => void;
  /** Banner info button. */
  onInfo?: () => void;
  onReview?: (selectedIds: string[]) => void;
  /** Reports the current sort, so the parent can pass it back as `initialSort`. */
  onSortChange?: (sort: UtxoSort) => void;
  onSelectByAmount?: (amount: string) => void;
}

/** Display order inside one address group; the input array is not changed. */
function sortUtxos(utxos: UtxoItem[], sort: UtxoSort): UtxoItem[] {
  const key = (u: UtxoItem) =>
    sort === "newest" || sort === "oldest" ? u.dateValue : u.amountValue;
  const isAscending = sort === "oldest" || sort === "smallest";
  return [...utxos].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    // A value that is not a finite number sorts last, never into a NaN compare.
    if (!Number.isFinite(ka)) return Number.isFinite(kb) ? 1 : 0;
    if (!Number.isFinite(kb)) return -1;
    return isAscending ? ka - kb : kb - ka;
  });
}

function stateOf(selected: number, available: number): UtxoCheckboxState {
  if (selected === 0) return "unchecked";
  return selected === available ? "checked" : "indeterminate";
}

/**
 * Full-tab coin list: select, select all, group select, shift-click range.
 * Selection lives here; nothing is fetched or sent. Sorting is display order
 * of the rows passed in, applied inside each address group and also reported
 * through onSortChange.
 */
export default function UtxoListPage({
  accountName,
  groups,
  totalUtxoCount,
  totalLabel,
  formatKas,
  formatFiat,
  smallUtxoCount,
  initialSelectedIds = [],
  initialSort = "newest",
  onClose,
  onCombineSmall,
  onInfo,
  onReview,
  onSortChange,
  onSelectByAmount,
}: UtxoListPageProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(initialSelectedIds),
  );
  const [lastClickedId, setLastClickedId] = useState<string | null>(null);
  const [sort, setSort] = useState<UtxoSort>(initialSort);
  const [openPopover, setOpenPopover] = useState<"sort" | "amount" | null>(
    null,
  );
  const [amount, setAmount] = useState("");

  // Sorted once per data or sort change, not once per render.
  const sortedGroups = useMemo(
    () => groups.map((g) => ({ group: g, rows: sortUtxos(g.utxos, sort) })),
    [groups, sort],
  );
  // Rows in the order shown, so shift-click ranges follow what is on screen.
  const available = useMemo(
    () => sortedGroups.flatMap((g) => g.rows).filter((u) => !u.status),
    [sortedGroups],
  );

  // With fewer than 2 available coins there is nothing to combine, so every
  // checkbox is disabled (as in the nothing-to-combine design) and the
  // selection is empty: a leftover tick could never be cleared.
  const canSelect = available.length >= 2;

  // A ticked UTXO that stopped being available (pending, in use) leaves the
  // selection; with fewer than 2 available, the whole selection goes. The
  // guard makes the effect a no-op once nothing is stale, so it cannot loop.
  useEffect(() => {
    const availableIds = new Set(available.map((u) => u.id));
    setSelectedIds((prev) => {
      if (available.length < 2) return prev.size === 0 ? prev : new Set();
      const isStale = [...prev].some((id) => !availableIds.has(id));
      return isStale
        ? new Set([...prev].filter((id) => availableIds.has(id)))
        : prev;
    });
  }, [available]);

  // The selection as drawn, counted and sent to Review: available rows only,
  // and empty when fewer than 2 are available (correct on the first render too).
  const selected = useMemo(
    () => (canSelect ? available.filter((u) => selectedIds.has(u.id)) : []),
    [available, selectedIds, canSelect],
  );
  const selectedSet = useMemo(
    () => new Set(selected.map((u) => u.id)),
    [selected],
  );
  // Summed in whole sompi so the footer never shows float noise.
  const selectedKas =
    selected.reduce((sum, u) => sum + toSompi(u.amountValue), 0) / 1e8;

  const isEmpty = totalUtxoCount === 0;
  const isSingle = totalUtxoCount === 1;
  const hasToolbar = !isEmpty && !isSingle;

  const toggleIds = (ids: string[], isOn: boolean) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (isOn) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  const onRowToggle = (utxo: UtxoItem, isRange: boolean) => {
    const isOn = !selectedSet.has(utxo.id);
    if (isRange && lastClickedId) {
      const order = available.map((u) => u.id);
      const a = order.indexOf(lastClickedId);
      const b = order.indexOf(utxo.id);
      if (a !== -1 && b !== -1) {
        toggleIds(order.slice(Math.min(a, b), Math.max(a, b) + 1), isOn);
        setLastClickedId(utxo.id);
        return;
      }
    }
    toggleIds([utxo.id], isOn);
    setLastClickedId(utxo.id);
  };

  const onGroupToggle = (group: UtxoGroup) => {
    const ids = group.utxos.filter((u) => !u.status).map((u) => u.id);
    const isAllOn = ids.every((id) => selectedSet.has(id));
    toggleIds(ids, !isAllOn);
  };

  const onSelectAll = () => {
    const ids = available.map((u) => u.id);
    toggleIds(ids, selected.length !== available.length);
  };

  // What the typed amount would select, from the rows on screen.
  const amountLimit = parseAmount(amount);
  const availableKas =
    available.reduce((sum, u) => sum + toSompi(u.amountValue), 0) / 1e8;
  const amountMatches =
    amountLimit === null
      ? []
      : available.filter((u) => toSompi(u.amountValue) < toSompi(amountLimit));
  const amountPreviewLabel = `${amountMatches.length} of ${available.length} available UTXOs · ${formatKas(
    amountMatches.reduce((sum, u) => sum + toSompi(u.amountValue), 0) / 1e8,
  )} KAS`;

  const confirmAmount = () => {
    if (amountLimit === null || toSompi(amountLimit) > toSompi(availableKas))
      return;
    if (amountMatches.length === 0) return;
    setSelectedIds(new Set(amountMatches.map((u) => u.id)));
    onSelectByAmount?.(amount);
    setOpenPopover(null);
  };

  return (
    <UtxoPageFrame>
      <PageHeader
        title="Select UTXOs"
        subtitle={accountName}
        showBack={false}
        showClose
        onClose={onClose}
        paddingX="px-8"
        paddingBottom="pb-4"
      />
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-10 pb-6">
        {hasToolbar && (
          <div className="relative flex items-start justify-between">
            <span onMouseDown={(e) => e.stopPropagation()}>
              <Button
                variant="gray"
                size="sm"
                ariaExpanded={openPopover === "amount"}
                ariaHasPopup="dialog"
                onClick={() =>
                  setOpenPopover(openPopover === "amount" ? null : "amount")
                }
              >
                Select by amount
              </Button>
            </span>
            <span onMouseDown={(e) => e.stopPropagation()}>
              <Button
                variant="gray"
                size="sm"
                ariaExpanded={openPopover === "sort"}
                ariaHasPopup="menu"
                onClick={() =>
                  setOpenPopover(openPopover === "sort" ? null : "sort")
                }
              >
                Sort
              </Button>
            </span>
            {openPopover === "amount" && (
              <div className="absolute left-0 top-full z-20 mt-2">
                <SelectByAmountPopover
                  amount={amount}
                  previewLabel={amountPreviewLabel}
                  availableKas={availableKas}
                  isConfirmDisabled={amountMatches.length === 0}
                  onAmountChange={setAmount}
                  onConfirm={confirmAmount}
                  onClose={() => setOpenPopover(null)}
                />
              </div>
            )}
            {openPopover === "sort" && (
              <div className="absolute right-0 top-full z-20 mt-2">
                <SortPopover
                  value={sort}
                  onChange={(value) => {
                    setSort(value);
                    onSortChange?.(value);
                    setOpenPopover(null);
                  }}
                  onClose={() => setOpenPopover(null)}
                />
              </div>
            )}
          </div>
        )}

        {hasToolbar && selected.length === 0 && smallUtxoCount > 0 && (
          <UtxoBanner
            smallUtxoCount={smallUtxoCount}
            onInfo={onInfo}
            onCombine={onCombineSmall}
          />
        )}

        <div className="flex items-center justify-between rounded-xl border border-daintree-700 bg-white/5 px-4 py-2.5">
          <p className="text-sm text-daintree-400">
            {hasToolbar ? (
              <>{`Total: ${totalUtxoCount} UTXOs · ${totalLabel}`}</>
            ) : (
              `${totalUtxoCount} ${isSingle ? "UTXO" : "UTXOs"}`
            )}
          </p>
          {hasToolbar && (
            <UtxoCheckbox
              state={stateOf(selected.length, available.length)}
              isDisabled={!canSelect}
              label="Select all UTXOs"
              onChange={onSelectAll}
            />
          )}
        </div>

        {isEmpty && (
          <div className="flex flex-col items-center gap-1 pt-20">
            <p className="text-base font-semibold text-white">No UTXOs yet</p>
            <p className="text-sm text-daintree-400">
              Receive KAS to see your UTXOs here.
            </p>
          </div>
        )}

        {sortedGroups.map(({ group, rows }) => {
          const groupAvailable = rows.filter((u) => !u.status);
          const groupSelectedCount = groupAvailable.filter((u) =>
            selectedSet.has(u.id),
          ).length;
          return (
            <UtxoAddressGroup
              key={group.addressLabel}
              addressLabel={group.addressLabel}
              utxoCount={group.utxoCount}
              totalLabel={group.totalLabel}
              checkboxState={stateOf(groupSelectedCount, groupAvailable.length)}
              isCheckboxDisabled={!canSelect || groupAvailable.length === 0}
              onToggleGroup={() => onGroupToggle(group)}
            >
              {rows.map((utxo) => (
                <UtxoRow
                  key={utxo.id}
                  utxo={utxo}
                  isSelected={selectedSet.has(utxo.id)}
                  isDisabled={!canSelect}
                  onToggle={(isRange) => onRowToggle(utxo, isRange)}
                />
              ))}
            </UtxoAddressGroup>
          );
        })}
      </div>

      {selected.length > 0 && (
        <div className="flex items-center gap-4 px-10 py-6">
          <div className="flex min-w-0 flex-1 flex-col gap-1 whitespace-nowrap">
            <p className="text-base font-semibold text-white">
              {selected.length === 1
                ? "1 UTXO selected"
                : `${selected.length} UTXOs selected`}
            </p>
            <p className="text-sm text-daintree-400">
              {selected.length === 1
                ? "Select at least 2 UTXOs"
                : `${formatKas(selectedKas)} KAS · ${formatFiat(selectedKas)}`}
            </p>
          </div>
          <div className="w-[220px] shrink-0">
            <Button
              size="lg"
              disabled={selected.length < 2}
              onClick={() => onReview?.(selected.map((u) => u.id))}
            >
              Review
            </Button>
          </div>
        </div>
      )}
    </UtxoPageFrame>
  );
}
