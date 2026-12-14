import { useNavigate } from "react-router-dom";
import internalToast from "@/components/Toast.tsx";
import { v4 as uuid } from "uuid";
import useWalletImporter from "@/hooks/wallet/useWalletImporter";
import useAnalytics from "@/hooks/useAnalytics";
import AddWalletPage from "@/ui/popup/add-wallet/AddWalletPage";
import { openFullPage } from "@/lib/utils";
import { useSettings } from "@/hooks/useSettings";
import useStorageState from "@/hooks/useStorageState";
import {
  getVisibleWalletNetworks,
  isZKasActive,
  ZKAS_EXPERIMENTAL_KEY,
  ZKAS_MAINNET,
} from "@/lib/wallet-network";
import { requireZKasDaemonUrl } from "@/lib/zkas/setup";
import {
  getZKasDaemonBirthday,
  registerSelectedZKasWallet,
} from "@/lib/zkas/popup-client";
import { zkasRegistrationPendingNotice } from "@/lib/zkas/registration-notice";

export default function AddWallet() {
  const { createNewWallet } = useWalletImporter();
  const navigate = useNavigate();
  const { emitWalletCreated } = useAnalytics();
  const [settings] = useSettings();
  const [experimentalEnabled, , gateLoading] = useStorageState<boolean | null>(
    ZKAS_EXPERIMENTAL_KEY,
    null,
  );
  const zkasVisible =
    !gateLoading &&
    !!settings &&
    getVisibleWalletNetworks(settings, experimentalEnabled).includes(
      ZKAS_MAINNET,
    );

  const newWallet = async () => {
    let created = false;
    let daemonUrl: string | undefined;
    try {
      const zkasActive = isZKasActive(settings, experimentalEnabled);
      daemonUrl = zkasActive
        ? requireZKasDaemonUrl(settings, "mainnet")
        : undefined;
      const birthday = daemonUrl
        ? await getZKasDaemonBirthday(daemonUrl)
        : undefined;
      const walletId = uuid();
      const address = await createNewWallet(walletId);
      created = true;
      if (zkasActive) {
        await registerSelectedZKasWallet(
          {
            walletId,
            accountIndex: 0,
            network: "mainnet",
          },
          daemonUrl!,
          birthday,
        );
      }
      emitWalletCreated({ method: "new", sender: address ?? undefined });
      internalToast.success("Wallet has been created successfully !");
      navigate("/dashboard");
    } catch (cause) {
      if (created) {
        internalToast.error(zkasRegistrationPendingNotice(cause, daemonUrl));
        navigate("/dashboard");
      } else {
        internalToast.error(
          cause instanceof Error ? cause.message : "Failed to create wallet",
        );
      }
    }
  };

  return (
    <AddWalletPage
      options={[
        {
          label: "Create new wallet",
          description: "Create a 12-word recovery phrase",
          onClick: newWallet,
        },
        {
          label: "Import Recovery phrase",
          description: "Use a 12- or 24-word recovery phrase",
          onClick: () => openFullPage("/import-recovery-phrase"),
        },
        {
          label: "Import Private Key",
          description: "Use a private key.",
          onClick: () => openFullPage("/import-private-key"),
        },
        {
          label: "Import Ledger",
          description: "Connect a Ledger device via USB",
          onClick: () => openFullPage("/import-ledger"),
        },
      ]}
      advancedOptions={[
        ...(zkasVisible
          ? [
              {
                label: "Configure ZKas daemon credential",
                description:
                  "Save a private daemon credential before selecting a ZKas account.",
                onClick: () =>
                  navigate("/zkas/settings", {
                    state: { pairingReturn: "add-wallet" },
                  }),
              },
            ]
          : []),
        {
          label: "Import Recovery phrase with passphrase",
          description:
            "Advanced. Only if you set a passphrase when creating your wallet.",
          onClick: () =>
            openFullPage("/import-recovery-phrase-with-passphrase"),
        },
      ]}
      onBack={() => navigate(-1)}
      onClose={() => navigate("/dashboard")}
    />
  );
}
