import { useState } from "react";
import { TermsSheet } from "@/components/swap-bridge/ui";
import toast from "@/components/Toast";
import HostedDaemonTerms from "@/components/zkas/HostedDaemonTerms";
import useZKasDaemonSetup, {
  type ZKasDaemonSetupFailure,
} from "@/hooks/useZKasDaemonSetup";
import {
  DEFAULT_ZKAS_DAEMON_ORIGIN,
  DEFAULT_ZKAS_HISTORY_INDEX_ORIGIN,
} from "@/lib/zkas/history-config";
import { zkasRegistrationPendingNotice } from "@/lib/zkas/registration-notice";

const daemonHost = new URL(DEFAULT_ZKAS_DAEMON_ORIGIN).host;
const indexHost = new URL(DEFAULT_ZKAS_HISTORY_INDEX_ORIGIN).host;

const reason = (cause: unknown) =>
  (cause instanceof Error ? cause.message : String(cause))
    .trim()
    .replace(/\.$/, "");

/**
 * Consent for the hosted ZKas wallet service, shown when ZKas Mainnet is
 * picked with no daemon configured. Confirm connects with the hosted
 * defaults: if anything fails before the switch is saved, the sheet stays
 * open with the reason; once saved, it closes and reports what is pending.
 */
export default function ZKasDaemonConsent({
  onCancel,
  onDone,
}: {
  onCancel: () => void;
  onDone: () => void;
}) {
  const { connect } = useZKasDaemonSetup();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setError("");
    setBusy(true);
    // Called before any await: the browser's permission prompt needs the click.
    const pending = connect({
      daemonUrl: DEFAULT_ZKAS_DAEMON_ORIGIN,
      indexUrl: DEFAULT_ZKAS_HISTORY_INDEX_ORIGIN,
    });
    let failure: ZKasDaemonSetupFailure | undefined;
    try {
      ({ failure } = await pending);
    } catch (cause) {
      setError(
        cause instanceof Error && cause.name === "ZKasPermissionDenied"
          ? "Kastle needs browser permission to reach the ZKas wallet service. Nothing was changed — press Confirm to try again."
          : `Couldn't connect to the ZKas wallet service: ${reason(cause)}. Nothing was saved.`,
      );
      setBusy(false);
      return;
    }
    if (failure?.stage === "register")
      toast.info(
        zkasRegistrationPendingNotice(
          failure.cause,
          DEFAULT_ZKAS_DAEMON_ORIGIN,
          "ZKas is on; daemon registration pending",
        ),
      );
    else if (failure)
      toast.error(
        failure.cause instanceof Error
          ? failure.cause.message
          : String(failure.cause),
      );
    onDone();
  };

  return (
    <TermsSheet
      title="ZKas Terms & Conditions"
      agreement="I have read and agree to these terms."
      checkboxLabel="Agree to the ZKas terms"
      error={error}
      busy={busy}
      busyLabel="Connecting…"
      compact
      onCancel={onCancel}
      onConfirm={() => void confirm()}
    >
      <div className="flex flex-col gap-1.5 text-sm text-daintree-300">
        <p>
          ZKas is a shielded network. To show your balance and prepare payments,
          Kastle shares the viewing key of each wallet you use on ZKas with the
          wallet service at {daemonHost}. Your spending key stays in Kastle and
          payments are signed here.
        </p>
        <HostedDaemonTerms className="ml-4 list-disc space-y-0.5 text-xs" />
        <p className="text-xs text-daintree-400">
          Your browser will ask to let Kastle reach {daemonHost} and {indexHost}{" "}
          (transaction history). To use your own service instead, cancel and
          open Settings → ZKas daemon.
        </p>
      </div>
    </TermsSheet>
  );
}
