import { useEffect, useRef } from "react";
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

/** Single-select sort menu. Position it under its button from the parent. */
export default function SortPopover({
  value,
  onChange,
  onClose,
}: SortPopoverProps) {
  const ref = useRef<HTMLDivElement>(null);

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

  return (
    <div
      ref={ref}
      role="listbox"
      aria-label="Sort by"
      className="flex w-[200px] flex-col rounded-xl border border-daintree-700 bg-daintree-800 p-2 shadow-xl"
    >
      <p className="px-3 py-1.5 text-xs text-daintree-400">Sort by</p>
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="option"
          aria-selected={o.value === value}
          onClick={() => onChange?.(o.value)}
          className={twMerge(
            "flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-white hover:bg-white/10",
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
  );
}
