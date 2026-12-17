import { Info } from "lucide-react";

export interface UtxoCombineSummaryProps {
  /** Full wallet address, shown under "To your wallet". */
  walletAddress: string;
  /** Total moved, as shown, e.g. "12,482.39 KAS". */
  amountLabel: string;
  /** UTXOs in the wallet before and after the combine. */
  utxoCountBefore: number;
  utxoCountAfter: number;
  /** Est. fee as shown, e.g. "0.00023 KAS". */
  feeLabel: string;
  /** Change to the balance as shown, e.g. "-0.00023 KAS". */
  changeLabel: string;
  changeFiatLabel: string;
  /** From 2 up, the privacy line shows. */
  addressCount?: number;
}

/** What a Ledger wallet needs to sign for a combine. Set it only for a Ledger wallet. */
export interface UtxoLedgerNote {
  /** How many transactions the combine is split into. */
  transactionCount: number;
  /** How many approvals the Ledger asks for. */
  approvalCount: number;
}

/** Where a combine split into several transactions is now. */
export interface UtxoCombineProgress {
  /** The transaction in progress, counted from 1. */
  current: number;
  /** How many transactions the combine is split into. */
  total: number;
}

/** "Combining…", or "Combining (1/3)…" when there is more than one transaction. */
export function combiningText(progress?: UtxoCombineProgress): string {
  return progress && progress.total > 1
    ? `Combining (${progress.current}/${progress.total})…`
    : "Combining…";
}

/** "1 transaction · 1 approval on your Ledger", with plural forms from the counts. */
export function ledgerNoteText({
  transactionCount,
  approvalCount,
}: UtxoLedgerNote): string {
  const transactions = `${transactionCount} ${transactionCount === 1 ? "transaction" : "transactions"}`;
  const approvals = `${approvalCount} ${approvalCount === 1 ? "approval" : "approvals"}`;
  return `${transactions} · ${approvals} on your Ledger`;
}

function Row({
  label,
  hasInfo = false,
  value,
  note,
  isFirst = false,
}: {
  label: string;
  hasInfo?: boolean;
  value: string;
  note?: string;
  isFirst?: boolean;
}) {
  return (
    <div
      className={`flex min-h-12 items-center justify-between bg-daintree-800 px-4 py-3 ${
        isFirst ? "" : "border-t border-daintree-700"
      }`}
    >
      <div className="flex items-center gap-1.5">
        <p className="whitespace-nowrap text-sm font-medium text-white">
          {label}
        </p>
        {hasInfo && (
          <Info aria-hidden="true" className="size-3.5 text-daintree-400" />
        )}
      </div>
      <div className="flex flex-col items-end gap-0.5 whitespace-nowrap">
        <p className="text-sm font-medium text-white">{value}</p>
        {note && <p className="text-xs text-daintree-400">{note}</p>}
      </div>
    </div>
  );
}

/** Review body shared by the popup and full-tab combine pages: wallet card, optional privacy line, figures. */
export default function UtxoCombineSummary({
  walletAddress,
  amountLabel,
  utxoCountBefore,
  utxoCountAfter,
  feeLabel,
  changeLabel,
  changeFiatLabel,
  addressCount = 1,
}: UtxoCombineSummaryProps) {
  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex w-full flex-col rounded-xl border border-daintree-700 bg-daintree-800">
        <div className="flex items-center justify-between px-4 py-3">
          <p className="whitespace-nowrap text-sm font-medium text-white">
            To your wallet
          </p>
          <span className="rounded-full border border-icy-blue-600 px-1 py-px text-[10px] font-medium leading-4 text-icy-blue-400">
            <span className="px-0.5">Kaspa</span>
          </span>
        </div>
        <p className="break-all px-4 pb-3 text-xs leading-4 text-daintree-400">
          {walletAddress}
        </p>
      </div>
      {addressCount >= 2 && (
        <div className="flex items-center gap-2 px-1">
          <Info
            aria-hidden="true"
            className="size-4 shrink-0 text-daintree-400"
          />
          <p className="text-sm text-daintree-400">
            Combining links these addresses publicly.
          </p>
        </div>
      )}
      <div className="flex w-full flex-col overflow-hidden rounded-xl border border-daintree-700 bg-icy-blue-950">
        <Row label="Amount" value={amountLabel} isFirst />
        <Row
          label="UTXOs in wallet"
          hasInfo
          value={`${utxoCountBefore} → ${utxoCountAfter}`}
          note={`${utxoCountBefore - utxoCountAfter} fewer after this`}
        />
        <Row label="Est. Fee" hasInfo value={feeLabel} />
        <Row
          label="Change to your balance"
          hasInfo
          value={changeLabel}
          note={changeFiatLabel}
        />
      </div>
    </div>
  );
}
