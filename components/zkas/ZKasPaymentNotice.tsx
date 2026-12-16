/**
 * The amber payment-recovery notice: the dashboard's (with Review) and the
 * ZKAS detail's (with the clear action).
 */
export default function ZKasPaymentNotice({
  notice,
  actionLabel,
  onAction,
  role,
}: {
  notice: string;
  actionLabel: string;
  onAction: () => void;
  role?: "alert";
}) {
  return (
    <div
      role={role}
      className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
    >
      <span>{notice}</span>
      <button
        type="button"
        className="flex-none font-semibold underline"
        onClick={onAction}
      >
        {actionLabel}
      </button>
    </div>
  );
}
