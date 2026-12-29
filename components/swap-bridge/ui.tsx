import React, {
  ReactNode,
  RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";
import { twMerge } from "tailwind-merge";
import {
  AlertCircle,
  ArrowRight,
  ArrowUpDown,
  Check,
  Search,
} from "lucide-react";
import kasIcon from "@/assets/images/network-logos/kaspa.svg";
import Layer2AssetImage from "@/components/Layer2AssetImage";
import toast from "@/components/Toast";
import ClipboardCopy from "@/components/dashboard/ClipboardCopy";
import useStorageState from "@/hooks/useStorageState";
import { BaseError } from "viem";
import { formatFiatAmount } from "@/lib/utils";
import { formatAmount } from "@/lib/format-amount";
import { DiagnosticReport } from "@/lib/diagnostics";
import "/node_modules/flag-icons/css/flag-icons.min.css";

export function BottomSheet({
  title,
  subtitle,
  subtitleClassName,
  headerClassName,
  titleClassName,
  bodyClassName,
  open,
  onClose,
  children,
  footer,
  headerless,
  header,
  fixedHeight,
  tall,
  bodyRef,
}: {
  title: string;
  /** Figma 12472:58331: 14/20 Regular #7b9aaa caption directly under the title. */
  subtitle?: string;
  /** Override the caption style (Activity detail: 16px date, 8px under title). */
  subtitleClassName?: string;
  /** Override the header block / title padding (Activity detail: 16px inset). */
  headerClassName?: string;
  titleClassName?: string;
  /** Override the scrolling body (Activity detail: 16px side margin). */
  bodyClassName?: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Figma sheet footer: divider + ⓘ + 12px note. */
  footer?: string;
  /** Figma token sheet: starts with its search field, no title row. */
  headerless?: boolean;
  /** Headerless only: fixed block above the scrolling list (the search). */
  header?: ReactNode;
  /** Figma token sheet: 542px in every state. */
  fixedHeight?: boolean;
  /** Figma provider / slippage sheets: 80px bottom space. */
  tall?: boolean;
  /** The scrolling body, for a list that windows its rows against it. */
  bodyRef?: RefObject<HTMLDivElement>;
}) {
  if (!open) return null;
  return (
    <Modal
      label={title}
      onCancel={onClose}
      onBackdropClick={onClose}
      className={twMerge(
        "max-h-[542px] rounded-t-2xl border border-daintree-700 bg-daintree-800 py-4 backdrop:bg-black/50",
        fixedHeight && "h-[542px]",
        tall && "pb-20",
      )}
    >
      {!headerless && (
        <div
          className={twMerge(
            "flex flex-col gap-2 px-2 pb-2 pt-4",
            headerClassName,
          )}
        >
          {subtitle ? (
            <div className="flex flex-col">
              <h2
                className={twMerge(
                  "pl-2 text-lg font-semibold tracking-[0.09px] text-gray-200",
                  titleClassName,
                )}
              >
                {title}
              </h2>
              <p
                className={twMerge(
                  "pl-2 text-sm tracking-[0.07px] text-daintree-400",
                  subtitleClassName,
                )}
              >
                {subtitle}
              </p>
            </div>
          ) : (
            <h2
              className={twMerge(
                "pl-2 text-lg font-semibold tracking-[0.09px] text-gray-200",
                titleClassName,
              )}
            >
              {title}
            </h2>
          )}
          <div className="py-2">
            <div className="h-px w-full bg-daintree-700" />
          </div>
        </div>
      )}
      {headerless && header}
      <div
        ref={bodyRef}
        className={twMerge(
          "no-scrollbar flex min-h-0 flex-col gap-2 overflow-y-auto px-3 pb-4",
          // Figma 12500:352187: 6px row gap, list fixed at 440px with no
          // bottom padding so an 18px slice of the next row peeks.
          headerless && "max-h-[440px] gap-1.5 pb-0",
          bodyClassName,
        )}
      >
        {children}
      </div>
      {footer && (
        <>
          <div className="p-2">
            <div className="h-px w-full bg-daintree-700" />
          </div>
          <div className="px-2">
            <div className="flex gap-3 p-3">
              <i className="hn hn-info-circle pt-0.5 text-xs text-daintree-400" />
              <p className="text-xs text-daintree-400">{footer}</p>
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}

/**
 * Bottom-pinned native modal <dialog>: showModal() moves focus in, traps it
 * and makes the screen behind inert; close() hands focus back to the opener.
 * Escape fires onCancel.
 */
function Modal({
  label,
  onCancel,
  onClose,
  onBackdropClick,
  focusDialog,
  className,
  children,
}: {
  label: string;
  onCancel: () => void;
  /**
   * The browser closed the dialog by itself. Chromium lets Escape's cancel be
   * prevented once per user activation, so a second Escape closes the dialog
   * anyway. Defaults to onCancel.
   */
  onClose?: (dialog: HTMLDialogElement) => void;
  onBackdropClick?: () => void;
  /** Focus the dialog itself instead of its first focusable child. */
  focusDialog?: boolean;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const unmounting = useRef(false);
  // Layout effect: its cleanup runs while the dialog is still attached, so
  // close() can restore focus.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    unmounting.current = false;
    dialog.showModal();
    return () => {
      unmounting.current = true;
      dialog.close();
    };
  }, []);
  // showModal() focuses the first focusable child (a link, in the T&C gate).
  // A new label is a new step of the same sheet: bring focus back to it.
  useLayoutEffect(() => {
    if (focusDialog) ref.current!.focus();
  }, [focusDialog, label]);
  return (
    <dialog
      ref={ref}
      tabIndex={focusDialog ? -1 : undefined}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        // A cancel that cannot be prevented is followed by close; see onClose.
        if (e.cancelable) onCancel();
      }}
      onClose={(e) => {
        const dialog = e.currentTarget;
        // Our own close() on unmount, or a close the dialog has since reopened
        // from (StrictMode remounts it).
        if (unmounting.current || dialog.open) return;
        if (onClose) onClose(dialog);
        else onCancel();
      }}
      onClick={(e) => {
        // Backdrop clicks target the dialog itself, above the sheet.
        if (
          e.target === e.currentTarget &&
          e.clientY < e.currentTarget.getBoundingClientRect().top
        )
          onBackdropClick?.();
      }}
      className={twMerge(
        "m-0 mt-auto w-full max-w-full flex-col text-inherit open:flex focus:outline-none",
        className,
      )}
    >
      {children}
    </dialog>
  );
}

export type Tooltip = { title: string; body: string; footer?: string };

/** A quote-card row; the info icon opens its explanation as a sheet. */
export function QuoteRow({
  label,
  tooltip,
  onClick,
  noChevron,
  infoOpensRow,
  children,
}: {
  label: string;
  tooltip?: Tooltip;
  onClick?: () => void;
  /** Figma: rows like Est. Fee show no › on the value. */
  noChevron?: boolean;
  /** Show the ⓘ and let it fire `onClick` (no explanation sheet). */
  infoOpensRow?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-center justify-between gap-2 border-t border-daintree-700 px-4 py-3 text-sm first:border-t-0">
      <button
        type="button"
        className="flex min-w-0 items-center gap-2 text-left font-medium text-white"
        onClick={() => (tooltip ? setOpen(true) : infoOpensRow && onClick?.())}
      >
        {label}
        {(tooltip || infoOpensRow) && (
          <i className="hn hn-info-circle text-base" />
        )}
      </button>
      {onClick ? (
        <button
          type="button"
          className="flex flex-none items-center gap-1 whitespace-nowrap text-white"
          onClick={onClick}
        >
          {children}
          {!noChevron && <i className="hn hn-angle-right text-xs" />}
        </button>
      ) : (
        <div className="flex flex-none items-center gap-1 whitespace-nowrap text-white">
          {children}
        </div>
      )}
      {tooltip && (
        <BottomSheet
          title={tooltip.title}
          open={open}
          onClose={() => setOpen(false)}
          footer={tooltip.footer}
        >
          <p className="px-3 py-2 text-sm text-white">{tooltip.body}</p>
        </BottomSheet>
      )}
    </div>
  );
}

export const Skeleton = () => (
  <span className="h-4 w-20 animate-pulse rounded-lg bg-daintree-700" />
);

/** The arrow between the two token pills (Figma: 20px icon in a 46px slot). */
export const PairArrow = () => (
  <span className="flex size-[46px] flex-none items-center justify-center">
    <ArrowRight size={20} strokeWidth={1.5} className="text-daintree-400" />
  </span>
);

export function TokenPill({
  symbol,
  tokenImage,
  chainImage,
  onClick,
  hug,
}: {
  symbol: string;
  tokenImage?: string;
  chainImage?: string;
  onClick?: () => void;
  /** Size to the content instead of filling the row. */
  hug?: boolean;
}) {
  return (
    <button
      type="button"
      className={twMerge(
        "flex h-[46px] min-w-0 items-center justify-center gap-2 rounded-full bg-white/10 px-3 text-white",
        !hug && "flex-1",
      )}
      onClick={onClick}
    >
      {/* mr: the 12px chain badge overhangs the 20px token by 7px */}
      {/* Badge drawn here, not via Layer2AssetImage: its border colour is fixed
          to the sheet's #102832, and this badge's must match the pill —
          white/10 over the page bg #051d27 = solid #1e343d. */}
      <span className="relative mr-[7px] flex">
        <img
          src={tokenImage ?? kasIcon}
          alt=""
          onError={(e) => (e.currentTarget.src = kasIcon)}
          className="size-5 rounded-full object-cover"
        />
        <img
          src={chainImage ?? kasIcon}
          alt=""
          className="absolute -right-[7px] bottom-0 size-3 rounded-full border border-[#1e343d] bg-[#1e343d] object-cover"
        />
      </span>
      <span className="truncate text-base font-medium">{symbol}</span>
      <i className="hn hn-angle-down flex-none text-xl" />
    </button>
  );
}

/** Figma "Amount Info": centered digit + logo + ticker, fiat below, flip right-aligned. */
export function AmountInput({
  value,
  onChange,
  symbol,
  tokenImage,
  chainImage,
  usd,
  onFlip,
  flipDisabled,
}: {
  value: string;
  onChange: (v: string) => void;
  symbol: string;
  tokenImage?: string;
  chainImage?: string;
  usd?: string;
  onFlip: () => void;
  flipDisabled?: boolean;
}) {
  // Figma "Amount length variants": 36 / 30 / 24 / 20px at ~12 / 14 / 17 / 21 chars.
  const textSize =
    value.length > 17
      ? "text-xl"
      : value.length > 14
        ? "text-2xl"
        : value.length > 12
          ? "text-3xl"
          : "text-4xl";
  // Fiat line follows the amount's steps: 16 / 14 / 13 / 12px, 12px floor.
  const usdSize =
    value.length > 17
      ? "text-xs"
      : value.length > 14
        ? "text-[13px]"
        : value.length > 12
          ? "text-sm"
          : "text-base";
  // A "." is about half a digit wide; counting it as a full `ch` left a gap
  // between the number and the token icon.
  const widthCh = Math.max(
    value.replace(".", "").length + (value.includes(".") ? 0.5 : 0),
    1,
  );
  return (
    <div className="flex flex-col items-center pt-2">
      <div className="flex max-w-full items-center justify-center gap-2.5">
        <input
          inputMode="decimal"
          placeholder="0"
          value={value}
          onChange={(e) => {
            const v = e.target.value.replace(",", ".");
            if (/^\d*\.?\d*$/.test(v)) onChange(v);
          }}
          // ponytail: ch-width hugs the digits; swap for `field-sizing: content` once Firefox ships it
          style={{ width: `${widthCh}ch` }}
          className={twMerge(
            "min-w-0 border-none bg-transparent p-0 text-center font-semibold text-white placeholder:text-white focus:ring-0",
            textSize,
          )}
        />
        {symbol && (
          <div className="flex flex-none items-center gap-2 pt-0.5">
            <div className="relative">
              <img
                src={tokenImage ?? kasIcon}
                alt={symbol}
                onError={(e) => (e.currentTarget.src = kasIcon)}
                className="size-10 rounded-full object-cover"
              />
              <img
                src={chainImage ?? kasIcon}
                alt=""
                className="absolute bottom-0 left-[30px] size-4 rounded-full border-2 border-icy-blue-950 bg-black object-cover"
              />
            </div>
            <span className="text-xl font-semibold text-daintree-300">
              {symbol}
            </span>
          </div>
        )}
      </div>
      {usd && (
        <div
          className={twMerge(
            "mt-3 flex max-w-full items-center text-daintree-300",
            usdSize,
          )}
        >
          <span className="min-w-0 truncate">{usd}</span>
          <span
            className={twMerge(
              "flex flex-none items-center gap-1.5 px-2 py-1.5 font-medium",
              usdSize === "text-base" && "text-sm",
            )}
          >
            <span className="fi fi-us fis rounded-full" />
            USD
          </span>
        </div>
      )}
      <div className="flex w-full justify-end">
        <button
          type="button"
          aria-label="Flip"
          disabled={flipDisabled}
          onClick={onFlip}
          className="flex size-[38px] items-center justify-center rounded-full bg-white/10 disabled:opacity-40"
        >
          <ArrowUpDown size={16} strokeWidth={1.5} className="text-white" />
        </button>
      </div>
    </div>
  );
}

/** The node's JSON-RPC code, wherever viem wrapped it; off viem, undefined. */
export const rpcErrorCode = (e: unknown) =>
  e instanceof BaseError
    ? (
        e.walk((c) => typeof (c as { code?: unknown }).code === "number") as {
          code?: number;
        } | null
      )?.code
    : undefined;

/** Figma 13024:157027 bottom (pinned): error → Balance row (+ Max) → Confirm, 12px apart. */
export function ConfirmButton({
  error,
  report,
  warning,
  balance,
  onMax,
  disabled,
  loading,
  onClick,
  label = "Confirm",
}: {
  error?: string;
  /** The last failed submit's, built from the thrown value; null: no control. */
  report?: DiagnosticReport | null;
  /** Shown verbatim above the button; never gates it. */
  warning?: string;
  /** Pre-formatted, with symbol, e.g. "2,000.24 KAS". */
  balance?: string;
  onMax?: () => void;
  disabled: boolean;
  loading: boolean;
  onClick: () => void;
  label?: string;
}) {
  return (
    <div className="flex flex-none flex-col gap-3 bg-icy-blue-950 pb-3 pt-2">
      {error && (
        <p className="flex items-center justify-center gap-2 px-4 text-center text-sm font-medium text-red-500">
          <AlertCircle size={16} className="flex-none" />
          {error}
        </p>
      )}
      {report && (
        <ClipboardCopy
          textToCopy={JSON.stringify(report)}
          className="mx-auto flex min-h-[44px] cursor-pointer items-center gap-2 px-4"
        >
          <span className="text-sm font-semibold text-icy-blue-400">
            Copy logs
          </span>
        </ClipboardCopy>
      )}
      {balance !== undefined && (
        <div className="flex items-center gap-3 bg-[#061e28] px-4 py-2 text-sm">
          <p className="flex min-w-0 flex-1 gap-2">
            <span className="font-semibold text-white">Balance</span>
            <span className="truncate text-white">{balance}</span>
          </p>
          {onMax && (
            <button
              type="button"
              onClick={onMax}
              className="h-[38px] rounded-lg bg-white/10 px-3 text-[15px] font-semibold text-white"
            >
              Max
            </button>
          )}
        </div>
      )}
      {warning && (
        <div className="mx-4 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
          <i className="hn hn-info-circle text-base leading-none" />
          <span>{warning}</span>
        </div>
      )}
      <div className="px-4">
        <button
          type="button"
          className="flex w-full items-center justify-center gap-2 rounded-full bg-icy-blue-400 px-4 py-3.5 text-[15px] font-semibold text-white hover:bg-icy-blue-600 disabled:bg-daintree-800 disabled:text-daintree-600"
          disabled={disabled || loading}
          onClick={onClick}
        >
          {loading && (
            <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
          )}
          {label}
        </button>
      </div>
    </div>
  );
}

/** Figma provider row: plain row, 40px logo, outline badge, checkbox on the right. */
export function ProviderRow({
  image,
  name,
  subtitle,
  selected,
  recommended,
  disabled,
  onClick,
}: {
  image?: string;
  name: string;
  /** Absent when there is no rate line: the row draws the name alone. */
  subtitle?: string;
  selected: boolean;
  recommended?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex items-center gap-3 rounded-lg px-3 py-2 text-left disabled:opacity-40"
    >
      <img src={image} alt="" className="size-10 flex-none rounded-full" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-sm font-semibold text-white">{name}</span>
        {subtitle && (
          <span className="text-xs text-daintree-400">{subtitle}</span>
        )}
      </div>
      {recommended && (
        <span className="rounded-full border border-icy-blue-600 px-[3px] py-px text-[10px] font-medium leading-4 text-icy-blue-400">
          <span className="px-[2.5px]">Recommended</span>
        </span>
      )}
      <span
        role="checkbox"
        aria-checked={selected}
        className={twMerge(
          "flex size-4 flex-none items-center justify-center rounded border",
          selected
            ? "border-icy-blue-400 bg-icy-blue-400"
            : "border-daintree-700",
        )}
      >
        {selected && <Check size={14} className="text-white" />}
      </span>
    </button>
  );
}

// TermsSheet spacing. "regular" is the Figma sheet the Swap and Bridge gates
// show; "compact" trims the padding so a long block of terms, the checkbox,
// an error and the buttons all fit the 375 × 600 popup without scrolling,
// with room left for text that wraps wider (Linux sets 12 px text ~3 % wider).
const TERMS_SHEET_LAYOUT = {
  regular: {
    dialog:
      "max-h-full rounded-t-2xl border border-daintree-700 bg-daintree-800 py-4 drop-shadow-lg backdrop:bg-transparent",
    header: "px-2 pb-2 pt-4",
    divider: "py-2",
    body: "no-scrollbar min-h-0 overflow-y-auto px-6 pt-2",
    agreement:
      "flex items-center justify-between gap-2 px-6 pb-10 pt-2 text-sm text-white",
    error: "flex items-center gap-2 px-6 pb-2 text-sm font-medium text-red-500",
    actions: "flex items-center gap-3 px-4 pb-6 pt-3",
    cancel:
      "rounded-lg px-5 py-[22px] text-[15px] font-semibold text-daintree-400",
  },
  compact: {
    dialog:
      "max-h-full rounded-t-2xl border border-daintree-700 bg-daintree-800 pb-4 drop-shadow-lg backdrop:bg-transparent",
    header: "px-2 pb-1 pt-4",
    divider: "py-2",
    // Should a long error still crowd it, the overflow shows a scrollbar.
    body: "thin-scrollbar min-h-0 overflow-y-auto px-4 pt-2",
    agreement:
      "flex items-center justify-between gap-2 px-4 py-3 text-sm text-white",
    error: "flex items-center gap-2 px-4 pb-2 text-sm font-medium text-red-500",
    actions: "flex items-center gap-3 px-4 pt-1",
    cancel:
      "rounded-lg px-5 py-3.5 text-[15px] font-semibold text-daintree-400",
  },
};

/**
 * The T&C sheet (Figma "Dropdown Menu/bottom sheet"): title, an optional
 * scrolling block, an agree checkbox, then Cancel / Confirm. Confirm stays
 * disabled until the box is checked; while busy, nothing can be pressed.
 * A later step of the same sheet omits `agreement` (no checkbox row) and may
 * pass `onBack`; the box stays ticked because the sheet stays mounted.
 */
export function TermsSheet({
  title,
  agreement,
  checkboxLabel,
  children,
  error,
  busy,
  busyLabel,
  compact,
  confirmLabel = "Confirm",
  confirmDisabled,
  cancelOnOutsideClick,
  onCancel,
  onBack,
  onConfirm,
}: {
  title: string;
  /** The text beside the checkbox. Omit for no checkbox. */
  agreement?: ReactNode;
  /** The checkbox's accessible name. */
  checkboxLabel?: string;
  /** Scrolls above the checkbox row. */
  children?: ReactNode;
  error?: string;
  busy?: boolean;
  /** Replaces the action's label while busy. */
  busyLabel?: string;
  /** Tighter spacing, for terms that must fit the popup unscrolled. */
  compact?: boolean;
  confirmLabel?: string;
  /** Keeps the action off for a reason other than the checkbox or busy. */
  confirmDisabled?: boolean;
  /** Clicking above the sheet is Cancel too. Not while busy. */
  cancelOnOutsideClick?: boolean;
  onCancel: () => void;
  /** When set, the left button reads "Back". Escape is still Cancel. */
  onBack?: () => void;
  onConfirm: () => void;
}) {
  const [checked, setChecked] = useState(false);
  const layout = TERMS_SHEET_LAYOUT[compact ? "compact" : "regular"];
  return (
    <Modal
      label={title}
      // Escape is Cancel: the sheet must not just vanish.
      onCancel={() => {
        if (!busy) onCancel();
      }}
      // While busy the sheet stays: reopen it. Otherwise this is Cancel too.
      onClose={(dialog) => {
        if (!busy) {
          onCancel();
          return;
        }
        dialog.showModal();
        dialog.focus();
      }}
      onBackdropClick={cancelOnOutsideClick && !busy ? onCancel : undefined}
      focusDialog
      className={layout.dialog}
    >
      <div className={layout.header}>
        <h2 className="pl-2 text-lg font-semibold text-gray-200">{title}</h2>
      </div>
      <div className={layout.divider}>
        <div className="h-px w-full bg-daintree-700" />
      </div>
      {children && <div className={layout.body}>{children}</div>}
      {agreement !== undefined && (
        <div className={layout.agreement}>
          <span>{agreement}</span>
          <button
            type="button"
            role="checkbox"
            aria-checked={checked}
            aria-label={checkboxLabel}
            disabled={busy}
            onClick={() => setChecked(!checked)}
            className={twMerge(
              "flex size-4 flex-none items-center justify-center rounded border",
              checked
                ? "border-icy-blue-400 bg-icy-blue-400"
                : "border-daintree-400",
            )}
          >
            {checked && <Check size={14} className="text-white" />}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className={layout.error}>
          <AlertCircle size={16} className="flex-none" />
          {error}
        </p>
      )}
      <div className={layout.actions}>
        <button
          type="button"
          disabled={busy}
          className={layout.cancel}
          onClick={onBack ?? onCancel}
        >
          {onBack ? "Back" : "Cancel"}
        </button>
        <button
          // A new title is a new step: a held Enter must not carry over.
          key={title}
          type="button"
          disabled={
            (agreement !== undefined && !checked) || busy || confirmDisabled
          }
          onClick={onConfirm}
          className="flex-1 rounded-full bg-icy-blue-400 px-4 py-3.5 text-[15px] font-semibold text-white disabled:bg-icy-blue-700/30 disabled:text-white/20"
        >
          {busy && busyLabel ? busyLabel : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/** Pre-first-use T&C gate (Figma "Dropdown Menu/bottom sheet"); Cancel leaves the flow. */
export function TermsGate({ kind }: { kind: "Swap" | "Bridge" }) {
  const navigate = useNavigate();
  const [accepted, setAccepted, loading] = useStorageState(
    `local:${kind.toLowerCase()}_terms_accepted`,
    false,
  );
  if (loading || accepted) return null;
  return (
    <TermsSheet
      title={`${kind} Terms & Conditions`}
      checkboxLabel={`Agree to the ${kind} T&C`}
      agreement={
        <>
          I have read and agree to the {kind}{" "}
          <a
            href="https://kastle.cc/term-and-conditions"
            target="_blank"
            rel="noreferrer"
            className="text-icy-blue-400 underline"
          >
            T&C
          </a>
          .
        </>
      }
      onCancel={() => navigate("/dashboard")}
      onConfirm={() =>
        setAccepted(true).catch(() =>
          toast.error("Couldn't save your choice. Please try again."),
        )
      }
    />
  );
}

export type SheetToken = {
  key: string;
  chain: string;
  symbol: string;
  address?: string;
  image?: string;
  chainImage?: string;
  balance?: string;
  disabled?: boolean;
};

// Rows mounted past either edge of the list, so a Tab or a short scroll lands on a mounted row.
const OVERSCAN = 8;
// Until two rows are on screen to measure: a 40px icon row (py-2) plus the 6px gap, in the 440px list.
const EST_STRIDE = 62;
const EST_VIEWPORT = 440;

type RowWindow = { start: number; end: number; stride: number };

/**
 * The slice of `count` equal-height rows in `list` that shows in the
 * scrolling `body`, plus OVERSCAN either side. Re-read on scroll and after
 * every render (a search or tab change resizes the list and the browser
 * clamps the scroll), and stored only when the slice moves.
 */
function useRowWindow(
  count: number,
  body: RefObject<HTMLDivElement>,
  list: RefObject<HTMLDivElement>,
  open: boolean,
): RowWindow {
  const [win, setWin] = useState<RowWindow>({
    start: 0,
    end: Math.ceil(EST_VIEWPORT / EST_STRIDE) + OVERSCAN,
    stride: EST_STRIDE,
  });
  const measure = useCallback(() => {
    const b = body.current;
    const l = list.current;
    if (!b || !l) return;
    setWin((prev) => {
      const rows = l.querySelectorAll(":scope > button");
      const stride =
        rows.length > 1
          ? rows[1].getBoundingClientRect().top -
              rows[0].getBoundingClientRect().top || prev.stride
          : prev.stride;
      // How far the list's top sits above the body's visible top.
      const top = Math.max(
        0,
        b.getBoundingClientRect().top - l.getBoundingClientRect().top,
      );
      const height = b.clientHeight || EST_VIEWPORT;
      const start = Math.max(0, Math.floor(top / stride) - OVERSCAN);
      const end = Math.ceil((top + height) / stride) + OVERSCAN;
      return start === prev.start && end === prev.end && stride === prev.stride
        ? prev
        : { start, end, stride };
    });
  }, [body, list]);
  useLayoutEffect(measure);
  useEffect(() => {
    const b = body.current;
    if (!open || !b) return;
    b.addEventListener("scroll", measure, { passive: true });
    return () => b.removeEventListener("scroll", measure);
  }, [open, body, measure]);
  return {
    start: Math.min(win.start, count),
    end: Math.min(win.end, count),
    stride: win.stride,
  };
}

/** Token picker: chain chips, search by symbol/address, recent picks first. */
export function TokenSheet({
  open,
  onClose,
  chains,
  chain,
  onChain,
  tokens,
  onSelect,
  recentKey,
  tabs,
}: {
  open: boolean;
  onClose: () => void;
  chains: { key: string; label: string; image?: string }[];
  chain: string;
  onChain: (key: string) => void;
  tokens: SheetToken[];
  onSelect: (token: SheetToken) => void;
  recentKey: `local:${string}`;
  /** Drawn under the chain chips (Swap's Standard/KRON tabs); `tokens` is already filtered to it. */
  tabs?: ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [recent, setRecent] = useStorageState<string[]>(recentKey, []);
  const bodyRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const q = search.trim().toLowerCase();
  const inChain = tokens.filter((t) => t.chain === chain);
  const matches = inChain.filter(
    (t) =>
      !q ||
      t.symbol.toLowerCase().includes(q) ||
      t.address?.toLowerCase().includes(q),
  );
  const recentTokens = q
    ? []
    : recent
        .map((k) => inChain.find((t) => t.key === k))
        .filter((t): t is SheetToken => !!t);

  const rows = [
    ...recentTokens,
    ...matches.filter((t) => !recentTokens.includes(t)),
  ];
  // Only the rows in view are mounted, each with its images: a list runs to
  // hundreds (180 Standard, 50 KRON). Padding stands in for the rest, so the
  // scroll height and the scrollbar stay the full list's.
  const { start, end, stride } = useRowWindow(
    rows.length,
    bodyRef,
    listRef,
    open,
  );

  const row = (t: SheetToken) => (
    <button
      key={t.key}
      type="button"
      disabled={t.disabled}
      className="flex items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-daintree-700 disabled:opacity-40"
      onClick={() => {
        // Recents are a nicety: a failed write must not block the pick.
        setRecent((prev) =>
          [t.key, ...prev.filter((k) => k !== t.key)].slice(0, 5),
        ).catch(console.error);
        onSelect(t);
        onClose();
      }}
    >
      <Layer2AssetImage
        tokenImage={t.image}
        chainImage={t.chainImage}
        tokenImageSize={40}
        // Layer2AssetImage adds 2px border per side: 16 image + border = 20 box.
        chainImageSize={16}
        chainImageBottomPosition={-2}
        chainImageRightPosition={-8}
      />
      {/* One line each, so every row has the window's stride. */}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate text-sm font-semibold text-white">
          {t.symbol}
        </span>
        {t.address && (
          <span className="text-xs text-daintree-400">
            {t.address.slice(0, 6)}…{t.address.slice(-4)}
          </span>
        )}
      </div>
      {t.balance !== undefined && (
        <span className="text-sm font-semibold text-white">{t.balance}</span>
      )}
    </button>
  );

  return (
    <BottomSheet
      title="Select Token"
      open={open}
      onClose={onClose}
      headerless
      fixedHeight
      bodyRef={bodyRef}
      header={
        <div className="px-4 pb-3">
          <div className="relative">
            <Search
              size={16}
              strokeWidth={1.5}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-daintree-400"
            />
            <input
              placeholder="Search token"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-[46px] w-full rounded-lg border border-daintree-700 bg-icy-blue-950 py-0 pl-11 pr-4 text-[15px] font-medium text-white shadow-sm placeholder:text-daintree-400 focus:border-daintree-600 focus:ring-0"
            />
          </div>
        </div>
      }
    >
      {chains.length > 1 && (
        <div className="flex gap-2 pb-2">
          {chains.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => onChain(c.key)}
              className={twMerge(
                "flex h-9 items-center gap-2 rounded-xl border bg-daintree-700 px-3 text-sm font-medium text-gray-200",
                c.key === chain ? "border-icy-blue-400" : "border-transparent",
              )}
            >
              {c.image && (
                <img src={c.image} alt="" className="size-5 rounded-full" />
              )}
              {c.label}
            </button>
          ))}
        </div>
      )}
      {tabs}
      {rows.length > 0 && (
        <div
          ref={listRef}
          className="flex flex-none flex-col gap-1.5"
          style={{
            paddingTop: start * stride,
            paddingBottom: (rows.length - end) * stride,
          }}
        >
          {rows.slice(start, end).map(row)}
        </div>
      )}
      {matches.length === 0 && (
        <p className="py-4 text-center text-sm text-daintree-400">
          No tokens found
        </p>
      )}
    </BottomSheet>
  );
}

export { formatAmount };

/** A USD amount with its "$": the activity and swap surfaces' one fiat format. */
export const formatUsd = (n: number) => formatFiatAmount(n, "USD");
