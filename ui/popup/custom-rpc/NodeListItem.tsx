import { Box, Check, Minus } from "lucide-react";
import { twMerge } from "tailwind-merge";

export interface NodeListItemProps {
  name: string;
  url: string;
  /** Built-in / default node — cannot be removed. */
  isDefault?: boolean;
  selected?: boolean;
  /** Edit mode — shows a remove control (custom nodes only). */
  editMode?: boolean;
  /** Pressing the row also opens another view: shows an arrow. */
  opensView?: boolean;
  /** Drawn as a card, like a settings row. The name wraps instead of being cut. */
  card?: boolean;
  onSelect?: () => void;
  onRemove?: () => void;
}

export default function NodeListItem({
  name,
  url,
  isDefault = false,
  selected = false,
  editMode = false,
  opensView = false,
  card = false,
  onSelect,
  onRemove,
}: NodeListItemProps) {
  const canSelect = !editMode && !!onSelect;

  const badge = isDefault && (
    <span
      className={twMerge(
        "shrink-0 rounded-full bg-daintree-700 px-2 py-0.5 text-xs text-daintree-300",
        card && "mt-1 self-start bg-white/10 text-white",
      )}
    >
      Default
    </span>
  );

  return (
    <div
      onClick={canSelect ? onSelect : undefined}
      onKeyDown={
        canSelect
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect?.();
              }
            }
          : undefined
      }
      role={canSelect ? "button" : undefined}
      aria-pressed={canSelect ? selected : undefined}
      tabIndex={canSelect ? 0 : undefined}
      className={twMerge(
        "flex w-full items-center gap-3 rounded-lg py-3.5",
        card && "rounded-xl border border-daintree-700 bg-white/10 px-4",
        card && canSelect && "cursor-pointer hover:border-white",
        card && !canSelect && "opacity-60",
      )}
    >
      <div
        className={twMerge(
          "flex size-10 shrink-0 items-center justify-center rounded-full bg-icy-blue-900",
          card && "bg-daintree-700",
        )}
      >
        <Box
          size={20}
          className={card ? "text-daintree-200" : "text-daintree-400"}
          strokeWidth={2}
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
        <div className="flex items-center gap-2">
          <span
            className={twMerge(
              "text-sm font-semibold text-white",
              card ? "min-w-0 break-words" : "truncate",
            )}
          >
            {name}
          </span>
          {!card && badge}
        </div>
        {/* On the lighter card fill, daintree-400 falls under 4.5:1. */}
        <span
          className={twMerge(
            "truncate text-xs text-daintree-400",
            card && "text-daintree-300",
          )}
        >
          {url}
        </span>
        {card && badge}
      </div>
      {editMode ? (
        !isDefault && (
          <button
            type="button"
            aria-label={`Remove ${name}`}
            onClick={onRemove}
            className="flex size-4 shrink-0 items-center justify-center rounded-full bg-red-500"
          >
            <Minus
              size={10}
              aria-hidden="true"
              className="text-white"
              strokeWidth={3}
            />
          </button>
        )
      ) : (
        <>
          {selected ? (
            <div className="flex size-4 shrink-0 items-center justify-center rounded-full bg-icy-blue-400">
              <Check size={10} className="text-white" strokeWidth={3} />
            </div>
          ) : (
            <div
              className={twMerge(
                "size-4 shrink-0 rounded-full border border-daintree-700",
                card && "border-daintree-400",
              )}
            />
          )}
          {/* An option like the others, so it keeps its radio mark; the
              arrow says it also opens a view. */}
          {opensView && (
            <i
              aria-hidden="true"
              className="hn hn-angle-right shrink-0 text-xl text-white"
            />
          )}
        </>
      )}
    </div>
  );
}
