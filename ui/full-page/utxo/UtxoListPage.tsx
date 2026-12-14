import { useState } from "react";
import Button from "@/ui/general/Button";
import PageHeader from "@/ui/general/PageHeader";
import SelectByAmountPopover, {
  parseAmount,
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
  /** Fiat rate used for the footer's "≈ $" figure. Real rate comes from the data layer. */
  kasPriceUsd: number;
  /** Small UTXOs the banner offers to combine; the data layer counts them. */
  smallUtxoCount: number;
  initialSelectedIds?: string[];
  onClose?: () => void;
  /** Banner "Combine": selects the small UTXOs. */
  onCombineSmall?: () => void;
  /** Banner info button. */
  onInfo?: () => void;
  onReview?: (selectedIds: string[]) => void;
  onSortChange?: (sort: UtxoSort) => void;
  onSelectByAmount?: (amount: string) => void;
}

const formatKas = (value: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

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
  kasPriceUsd,
  smallUtxoCount,
  initialSelectedIds = [],
  onClose,
  onCombineSmall,
  onInfo,
  onReview,
  onSortChange,
  onSelectByAmount,
}: UtxoListPageProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>(initialSelectedIds);
  const [lastClickedId, setLastClickedId] = useState<string | null>(null);
  const [sort, setSort] = useState<UtxoSort>("newest");
  const [openPopover, setOpenPopover] = useState<"sort" | "amount" | null>(
    null,
  );
  const [amount, setAmount] = useState("");

  // Rows in the order shown, so shift-click ranges follow what is on screen.
  const all = groups.flatMap((g) => sortUtxos(g.utxos, sort));
  const available = all.filter((u) => !u.status);
  const selected = available.filter((u) => selectedIds.includes(u.id));
  const selectedKas = selected.reduce((sum, u) => sum + u.amountValue, 0);

  const isEmpty = totalUtxoCount === 0;
  const isSingle = totalUtxoCount === 1;
  const hasToolbar = !isEmpty && !isSingle;

  const toggleIds = (ids: string[], isOn: boolean) =>
    setSelectedIds((prev) => {
      const rest = prev.filter((id) => !ids.includes(id));
      return isOn ? [...rest, ...ids] : rest;
    });

  const onRowToggle = (utxo: UtxoItem, isRange: boolean) => {
    const isOn = !selectedIds.includes(utxo.id);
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
    const isAllOn = ids.every((id) => selectedIds.includes(id));
    toggleIds(ids, !isAllOn);
  };

  const onSelectAll = () => {
    const ids = available.map((u) => u.id);
    toggleIds(ids, selected.length !== available.length);
  };

  // What the typed amount would select, from the rows on screen.
  const amountLimit = parseAmount(amount);
  const availableKas = available.reduce((sum, u) => sum + u.amountValue, 0);
  const amountMatches =
    amountLimit === null
      ? []
      : available.filter((u) => u.amountValue < amountLimit);
  const amountPreviewLabel = `${amountMatches.length} of ${available.length} available UTXOs · ${formatKas(
    amountMatches.reduce((sum, u) => sum + u.amountValue, 0),
  )} KAS`;

  const confirmAmount = () => {
    if (amountLimit === null || amountLimit > availableKas) return;
    if (amountMatches.length === 0) return;
    setSelectedIds(amountMatches.map((u) => u.id));
    onSelectByAmount?.(amount);
    setOpenPopover(null);
  };

  // The banner offers the smallest coins first, up to the count it shows.
  const combineSmall = () => {
    const small = [...available]
      .sort((a, b) => a.amountValue - b.amountValue)
      .slice(0, smallUtxoCount);
    setSelectedIds(small.map((u) => u.id));
    onCombineSmall?.();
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
            onCombine={combineSmall}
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
              isDisabled={available.length === 0}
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

        {groups.map((group) => {
          const groupAvailable = group.utxos.filter((u) => !u.status);
          const groupSelected = groupAvailable.filter((u) =>
            selectedIds.includes(u.id),
          );
          return (
            <UtxoAddressGroup
              key={group.addressLabel}
              addressLabel={group.addressLabel}
              utxoCount={group.utxoCount}
              totalLabel={group.totalLabel}
              checkboxState={stateOf(
                groupSelected.length,
                groupAvailable.length,
              )}
              isCheckboxDisabled={groupAvailable.length === 0}
              onToggleGroup={() => onGroupToggle(group)}
            >
              {sortUtxos(group.utxos, sort).map((utxo) => (
                <UtxoRow
                  key={utxo.id}
                  utxo={utxo}
                  isSelected={selectedIds.includes(utxo.id)}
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
                : `${formatKas(selectedKas)} KAS · ≈ $${formatKas(selectedKas * kasPriceUsd)}`}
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
