import { twMerge } from "tailwind-merge";

export interface ButtonProps {
  children: React.ReactNode;
  /** gray = solid gray fill, for small inline actions (pair with size "sm"). */
  variant?: "primary" | "secondary" | "gray";
  /** md = 46px (bottom nav actions like "Add custom node" / "Done"); lg = 62px (form CTA like "Add"); sm = auto-width inline action with 8px radius. */
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  loading?: boolean;
  onClick?: () => void;
  type?: "button" | "submit";
  /** For a button that opens a popover or menu: whether it is open. Unset renders no attribute. */
  ariaExpanded?: boolean;
  /** For a button that opens a popover or menu: what it opens. Unset renders no attribute. */
  ariaHasPopup?: "menu" | "dialog";
}

export default function Button({
  children,
  variant = "primary",
  size = "md",
  disabled = false,
  loading = false,
  onClick,
  type = "button",
  ariaExpanded,
  ariaHasPopup,
}: ButtonProps) {
  return (
    <button
      type={type}
      aria-expanded={ariaExpanded}
      aria-haspopup={ariaHasPopup}
      onClick={onClick}
      disabled={disabled || loading}
      className={twMerge(
        "flex w-full items-center justify-center rounded-full text-sm font-semibold text-white",
        size === "md" && "h-[46px]",
        size === "lg" && "h-[62px]",
        size === "sm" &&
          "h-[38px] w-auto shrink-0 whitespace-nowrap rounded-lg px-3 text-[15px]",
        variant === "primary" && "bg-icy-blue-400",
        variant === "secondary" && "border border-white",
        variant === "gray" && "bg-daintree-500",
        (disabled || loading) && "opacity-60",
      )}
    >
      {loading ? (
        <span
          role="status"
          aria-label="loading"
          className="inline-block size-5 animate-spin self-center rounded-full border-[3px] border-current border-t-icy-blue-200 text-icy-blue-600"
        />
      ) : (
        children
      )}
    </button>
  );
}
