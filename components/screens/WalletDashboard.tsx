import { useState } from "react";
import { Link } from "react-router-dom";
import Dashboard from "@/components/screens/Dashboard";
import { SideMenu } from "@/components/side-menu/SideMenu";
import { useSettings } from "@/hooks/useSettings";
import useStorageState from "@/hooks/useStorageState";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import useResumeZKasConnect from "@/hooks/useResumeZKasConnect";
import { isZKasActive, ZKAS_EXPERIMENTAL_KEY } from "@/lib/wallet-network";

export function ChooseKaspaWallet() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex h-full flex-col gap-5 bg-icy-blue-950 p-5 text-white">
      <SideMenu isOpen={open} onClose={() => setOpen(false)} />
      <h1 className="text-xl font-bold">Choose a Kaspa wallet</h1>
      <p className="text-sm text-daintree-200">
        The selected spending-seed wallet is available on ZKas Mainnet. Choose a
        recovery phrase, private key, or Ledger wallet for Kaspa.
      </p>
      <button
        type="button"
        className="rounded-full bg-icy-blue-400 p-4 font-semibold"
        onClick={() => setOpen(true)}
      >
        Open wallet switcher
      </button>
      <Link
        to="/add-wallet"
        className="rounded-full border border-daintree-700 p-4 text-center font-semibold"
      >
        Import a Kaspa wallet
      </Link>
      <Link
        to="/settings"
        className="rounded-full border border-daintree-700 p-4 text-center font-semibold"
      >
        Network settings
      </Link>
    </div>
  );
}

/**
 * /dashboard: the one dashboard on Kaspa and on ZKas Mainnet. The same element
 * in both, so a network switch is a prop change, not a remount. Waits for the
 * settings, the experimental flag and the wallet, so nothing loads twice.
 */
export default function WalletDashboard() {
  // A ZKas setup the permission prompt interrupted finishes here.
  useResumeZKasConnect();
  const [settings, , isLoading] = useSettings();
  const [enabled, , gateLoading] = useStorageState<boolean | null>(
    ZKAS_EXPERIMENTAL_KEY,
    null,
  );
  const { walletSettings, isWalletSettingsLoading } = useWalletManager();
  if (isLoading || gateLoading || isWalletSettingsLoading) return null;
  const zkas = isZKasActive(settings, enabled);
  const selectedWallet = walletSettings?.wallets.find(
    (wallet) => wallet.id === walletSettings.selectedWalletId,
  );
  // A spending seed has no Kaspa keys: on Kaspa it picks another wallet.
  if (!zkas && selectedWallet?.type === "zkasSeed")
    return <ChooseKaspaWallet />;
  return <Dashboard zkas={zkas} />;
}
