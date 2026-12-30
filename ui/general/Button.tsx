import { twMerge } from "tailwind-merge";

export interface ButtonProps {
  children: React.ReactNode;
  variant?: "primary" | "secondary";
  /** md = 46px (bottom nav actions like "Add custom node" / "Done"); lg = 62px (form CTA like "Add"). */
  size?: "md" | "lg";
  disabled?: boolean;
  loading?: boolean;
  /** Shown beside the spinner while loading. Without it, the spinner stands alone. */
  loadingText?: string;
  onClick?: () => void;
  type?: "button" | "submit";
}

export default function Button({
  children,
  variant = "primary",
  size = "md",
  disabled = false,
  loading = false,
  loadingText,
  onClick,
  type = "button",
}: ButtonProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={twMerge(
        "flex w-full items-center justify-center rounded-full text-sm font-semibold text-white",
        size === "md" ? "h-[46px]" : "h-[62px]",
        variant === "primary" ? "bg-icy-blue-400" : "border border-white",
        (disabled || loading) && "opacity-60",
      )}
    >
      {loading ? (
        <>
          <span
            role={loadingText ? undefined : "status"}
            aria-label={loadingText ? undefined : "loading"}
            aria-hidden={loadingText ? true : undefined}
            className="inline-block size-5 animate-spin self-center rounded-full border-[3px] border-current border-t-icy-blue-200 text-icy-blue-600"
          />
          {loadingText && <span className="ml-2">{loadingText}</span>}
        </>
      ) : (
        children
      )}
    </button>
  );
}
