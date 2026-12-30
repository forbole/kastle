import { Fragment } from "react";
import { Globe } from "lucide-react";

export interface WebsiteRowProps {
  origin: string;
  actionLabel: string;
  /** Accessible name; must contain the visible label. */
  actionName: string;
  disabled?: boolean;
  onAction: () => void;
}

export default function WebsiteRow({
  origin,
  actionLabel,
  actionName,
  disabled = false,
  onAction,
}: WebsiteRowProps) {
  return (
    <div className="flex w-full rounded-lg bg-white/5">
      <div className="flex min-h-14 min-w-0 flex-1 items-center gap-2 rounded-l-lg border border-daintree-700 py-1.5 pl-2 pr-1.5">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-daintree-700">
          <Globe size={16} aria-hidden="true" className="text-daintree-200" />
        </div>
        {/* A long address is shown in full (its end is what tells one site
            from another) and runs on from the first line, breaking at its
            hyphens and dots; inside a word only when a part is longer than
            a line. */}
        <span className="min-w-0 break-words text-sm font-semibold text-white">
          {origin.split(/(?=\.)/).map((part, index) => (
            <Fragment key={index}>
              {index > 0 && <wbr />}
              {part}
            </Fragment>
          ))}
        </span>
      </div>
      <button
        type="button"
        aria-label={actionName}
        disabled={disabled}
        onClick={onAction}
        className="-ml-px w-24 shrink-0 rounded-r-lg border border-daintree-700 px-1 text-sm font-semibold text-white hover:border-white disabled:opacity-40"
      >
        {actionLabel}
      </button>
    </div>
  );
}
