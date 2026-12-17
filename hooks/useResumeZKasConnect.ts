import { useEffect, useRef } from "react";
import toast from "@/components/Toast";
import { useSettings } from "@/hooks/useSettings";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import useZKasDaemonSetup from "@/hooks/useZKasDaemonSetup";
import {
  clearPendingZKasConnect,
  isPendingZKasConnectExpired,
  readPendingZKasConnect,
} from "@/lib/zkas/pending-connect";
import { zkasRegistrationPendingNotice } from "@/lib/zkas/registration-notice";

export const ZKAS_RESUME_DENIED =
  "ZKas wasn't turned on: Kastle didn't get browser permission. Choose ZKas Mainnet in Settings to try again.";
export const ZKAS_RESUME_FINISHING = "Finishing ZKas setup…";

const reason = (cause: unknown) =>
  (cause instanceof Error ? cause.message : String(cause))
    .trim()
    .replace(/\.$/, "");

// One resume per record per popup, whichever screen mounts first.
const resuming = new Set<string>();

/**
 * Finishes a ZKas setup the user confirmed in a popup that the browser's
 * permission prompt then closed (Chrome does). Renders nothing. With no
 * pending record it only reads that one storage key: no permission check,
 * no message to the background.
 */
export default function useResumeZKasConnect() {
  const [settings, , isSettingsLoading] = useSettings();
  const { walletSettings } = useWalletManager();
  const { finish } = useZKasDaemonSetup();
  const checked = useRef(false);
  const ready = !isSettingsLoading && !!settings && !!walletSettings;

  useEffect(() => {
    if (!ready || checked.current) return;
    checked.current = true;
    void (async () => {
      const pending = await readPendingZKasConnect();
      if (!pending || resuming.has(pending.id)) return;
      resuming.add(pending.id);
      try {
        if (isPendingZKasConnectExpired(pending)) {
          await clearPendingZKasConnect(pending.id);
          toast.error(
            "ZKas wasn't turned on: the setup expired. Nothing was saved. Choose ZKas Mainnet in Settings to try again.",
          );
          return;
        }
        // Needs no click: it only asks whether the prompt was allowed.
        const granted = await browser.permissions
          .contains({ origins: pending.origins })
          .catch(() => false);
        if (!granted) {
          await clearPendingZKasConnect(pending.id);
          toast.error(ZKAS_RESUME_DENIED);
          return;
        }
        toast.info(ZKAS_RESUME_FINISHING);
        const { failure, skipped } = await finish(pending.id);
        if (skipped) return;
        if (failure?.stage === "register")
          toast.info(
            zkasRegistrationPendingNotice(
              failure.cause,
              pending.daemonUrl,
              "ZKas is on; daemon registration pending",
            ),
          );
        else if (failure)
          toast.error(
            failure.cause instanceof Error
              ? failure.cause.message
              : String(failure.cause),
          );
      } catch (cause) {
        toast.error(
          `ZKas wasn't turned on: ${reason(cause)}. Nothing was saved.`,
        );
      } finally {
        resuming.delete(pending.id);
      }
    })();
  }, [ready]);
}
