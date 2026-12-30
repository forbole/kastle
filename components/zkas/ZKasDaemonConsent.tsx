import { useEffect, useState } from "react";
import { TermsSheet } from "@/components/swap-bridge/ui";
import toast from "@/components/Toast";
import { HostedDaemonConsentTerms } from "@/components/zkas/HostedDaemonTerms";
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
 * picked with no daemon configured. Two steps: the terms, then what the
 * browser is about to ask. Continue on step 2 connects with the hosted
 * defaults: if anything fails before the switch is saved, the sheet stays
 * open with the reason; once saved, it closes and reports what is pending.
 */
export default function ZKasDaemonConsent({
  onAccept,
  onCancel,
  onUseOwnService,
  onDone,
}: {
  /** The terms were accepted; connecting is still to come. */
  onAccept?: () => void;
  onCancel: () => void;
  /** Leaves for the service settings without accepting the hosted terms. */
  onUseOwnService?: () => void;
  onDone: () => void;
}) {
  const { connect } = useZKasDaemonSetup();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [ready, setReady] = useState(false);

  // Step 2's Continue sits where step 1's was. Keep it off briefly, so a
  // double-click cannot open the browser prompt before step 2 is read.
  useEffect(() => {
    if (!asking) {
      setReady(false);
      return;
    }
    const timer = setTimeout(() => setReady(true), 500);
    return () => clearTimeout(timer);
  }, [asking]);

  const accept = () => {
    onAccept?.();
    setAsking(true);
  };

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
          ? "Kastle needs browser permission to connect. Press Continue to try again."
          : `ZKas wallet service not connected: ${reason(cause)}. Nothing was saved.`,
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
      title={asking ? "Allow Kastle to connect" : "ZKas Terms & Conditions"}
      agreement={asking ? undefined : "I have read and agree to these terms."}
      checkboxLabel="Agree to the ZKas terms"
      confirmLabel="Continue"
      confirmDisabled={asking && !ready}
      error={error}
      busy={busy}
      busyLabel="Connecting…"
      compact
      cancelOnOutsideClick
      onCancel={onCancel}
      onBack={
        asking
          ? () => {
              setError("");
              setAsking(false);
            }
          : undefined
      }
      // confirm() must run straight from this click: no await on the way.
      onConfirm={asking ? () => void confirm() : accept}
    >
      {asking ? (
        <div className="flex flex-col gap-4 pb-4 text-sm text-daintree-300">
          <p>Your browser will ask to let Kastle connect to these two sites.</p>
          <ul
            aria-label="Sites Kastle will reach"
            className="divide-y divide-daintree-700 rounded-xl border border-daintree-700"
          >
            {[
              [
                daemonHost,
                "Shows your balance and past transactions, prepares payments",
              ],
              [indexHost, "Used for message history access"],
            ].map(([host, purpose]) => (
              <li key={host} className="px-4 py-3">
                <p className="break-all font-semibold text-white">{host}</p>
                <p className="mt-0.5 text-daintree-400">{purpose}</p>
              </li>
            ))}
          </ul>
          <p>
            Choose Allow in the browser window. If Kastle closes, open it again
            to finish.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4 pb-1 text-sm text-daintree-400">
          <p>
            ZKas is a privacy (shielded) network. To show your balance and
            prepare payments, Kastle shares each ZKas wallet’s viewing key with{" "}
            {daemonHost}.
          </p>
          <HostedDaemonConsentTerms />
          {/* Before anything is shared: leaves this sheet for the service
              settings, where another service can be set. */}
          {onUseOwnService && (
            <button
              type="button"
              disabled={busy}
              onClick={onUseOwnService}
              className="-my-1 -ml-3 h-9 self-start rounded-full px-3 text-sm font-semibold text-icy-blue-400 hover:bg-white/5 disabled:opacity-40"
            >
              Use my own service
            </button>
          )}
        </div>
      )}
    </TermsSheet>
  );
}
