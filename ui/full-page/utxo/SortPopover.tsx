import { useEffect, useId, useRef } from "react";
import { Check } from "lucide-react";
import { twMerge } from "tailwind-merge";

export type UtxoSort = "newest" | "oldest" | "smallest" | "largest";

const OPTIONS: { value: UtxoSort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "smallest", label: "Smallest" },
  { value: "largest", label: "Largest" },
];

export interface SortPopoverProps {
  value: UtxoSort;
  /** Applies at once; the page closes the popover too. */
  onChange?: (value: UtxoSort) => void;
  /** Outside click or Escape. */
  onClose?: () => void;
}

/**
 * Single-select sort menu. Position it under its button from the parent.
 * Focus lands on the current option; Up / Down / Home / End move it.
 */
export default function SortPopover({
  value,
  onChange,
  onClose,
}: SortPopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const titleId = useId();

  // Focus moves to the current option on open and back to where it was on close,
  // unless the user already moved it to another control.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const current = OPTIONS.findIndex((o) => o.value === value);
    itemRefs.current[Math.max(current, 0)]?.focus();
    return () => {
      const active = document.activeElement;
      if (!active || active === document.body) previous?.focus?.();
    };
    // Open only; later value changes close the popover.
  }, []);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose?.();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose?.();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const moveFocus = (e: React.KeyboardEvent, index: number) => {
    const last = OPTIONS.length - 1;
    let next: number | null = null;
    if (e.key === "ArrowDown") next = index === last ? 0 : index + 1;
    if (e.key === "ArrowUp") next = index === 0 ? last : index - 1;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = last;
    if (next === null) return;
    e.preventDefault();
    itemRefs.current[next]?.focus();
  };

  return (
    <div
      ref={ref}
      className="flex w-[200px] flex-col rounded-xl border border-daintree-700 bg-daintree-800 p-2"
    >
      <p id={titleId} className="px-3 py-1.5 text-xs text-daintree-400">
        Sort by
      </p>
      <div role="menu" aria-labelledby={titleId} className="flex flex-col">
        {OPTIONS.map((o, i) => (
          <button
            key={o.value}
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            type="button"
            role="menuitemradio"
            aria-checked={o.value === value}
            tabIndex={o.value === value ? 0 : -1}
            onClick={() => onChange?.(o.value)}
            onKeyDown={(e) => moveFocus(e, i)}
            className={twMerge(
              "flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-white hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-icy-blue-400",
              o.value === value && "bg-white/10",
            )}
          >
            {o.label}
            {o.value === value && (
              <Check aria-hidden="true" className="size-4 text-icy-blue-400" />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
