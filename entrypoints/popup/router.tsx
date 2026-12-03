import Kcc20Send from "@/components/send/kcc20-send/Kcc20Send";
import Kcc20Asset, { Kcc20AssetPending } from "@/components/screens/Kcc20Asset";
import type { ReactNode } from "react";
import {
  createHashRouter,
  LoaderFunctionArgs,
  Link,
  Navigate,
  Outlet,
  redirect,
} from "react-router-dom";
import PopupLayout from "@/components/layouts/PopupLayout.tsx";
import KasSend from "@/components/send/kas-send/KasSend";
import ConnectConfirm from "@/components/screens/browser-api/ConnectConfirm";
import SignAndBroadcastTxConfirm from "@/components/screens/browser-api/kaspa/SignAndBroadcastTxConfirm";
import Dashboard from "@/components/screens/Dashboard";
import Settings from "@/components/screens/Settings.tsx";
import Onboarding from "@/components/screens/Onboarding.tsx";
import AddWallet from "@/components/screens/AddWallet.tsx";
import ImportRecoveryPhrase from "@/components/screens/full-pages/ImportRecoveryPhrase";
import ImportRecoveryPhraseWithPassphrase from "@/components/screens/full-pages/ImportRecoveryPhraseWithPassphrase";
import ImportPrivateKey from "@/components/screens/full-pages/ImportPrivateKey";
import ResetWallet from "@/components/screens/ResetWallet.tsx";
import FullscreenLayout from "@/components/layouts/FullscreenLayout.tsx";
import RecoveryPhraseManageAccounts from "@/components/screens/full-pages/RecoveryPhraseManageAccounts";
import RenameAccount from "@/components/screens/RenameAccount.tsx";
import ConnectedApps from "@/components/screens/ConnectedApps";
import RemoveWallet from "@/components/screens/RemoveWallet.tsx";
import AccountsImported from "@/components/screens/full-pages/AccountsImported";
import { getKeyringStatus } from "@/hooks/useKeyring.ts";
import ImportLedger from "@/components/screens/full-pages/ledger/ImportLedger";
import LedgerManageAccounts from "@/components/screens/full-pages/ledger/LedgerManageAccounts";
import WalletLockedAlert from "@/components/screens/full-pages/WalletLockedAlert";
import init from "@/wasm/core/kaspa";
import kaspaModule from "@/assets/kaspa_bg.wasm?url";
import { KaspaPriceProvider } from "@/contexts/KaspaPriceContext.tsx";
import { RpcClientProvider } from "@/contexts/RpcClientContext.tsx";
import { SettingsProvider } from "@/contexts/SettingsContext.tsx";
import { WalletManagerProvider } from "@/contexts/WalletManagerContext.tsx";
import RootLayout from "@/components/layouts/RootLayout.tsx";
import WalletUnlock from "@/components/screens/WalletUnlock.tsx";
import DevMode from "@/components/screens/DevMode.tsx";
import LegacyFeatures from "@/components/screens/LegacyFeatures.tsx";
import DeployToken from "@/components/screens/full-pages/DeployToken.tsx";
import Krc20Transfer from "@/components/send/krc20-send/Krc20Transfer";
import MintToken from "@/components/screens/full-pages/MintToken.tsx";
import TokenAsset from "@/components/screens/KRC20Asset";
import KasAsset from "@/components/screens/KasAsset.tsx";
import AssetSearch from "@/components/screens/AssetSearch";
import ManageAssets from "@/components/screens/ManageAssets";
import SignTxConfirm from "@/components/screens/browser-api/kaspa/SignTxConfirm";
import ConfirmMint from "@/components/screens/full-pages/ConfirmMint.tsx";
import MintingToken from "@/components/screens/full-pages/MintingToken.tsx";
import OptimizeFunds from "@/components/screens/full-pages/OptimizeFunds.tsx";
import { TokenOperationFailed } from "@/components/screens/full-pages/TokenOperationFailed.tsx";
import { TokenOperationSuccess } from "@/components/screens/full-pages/TokenOperationSuccess.tsx";
import ConfirmDeploy from "@/components/screens/full-pages/ConfirmDeploy.tsx";
import DeployingToken from "@/components/screens/full-pages/DeployingToken.tsx";
import { RecentAddressesProvider } from "@/contexts/RecentAddressesContext.tsx";
import KNSAsset from "@/components/screens/KNSAsset";
import DotkAsset from "@/components/screens/DotkAsset";
import DotkTransfer from "@/components/dotk-transfer/DotkTransfer";
import INSAsset from "@/components/screens/INSAsset";
import InsSetTarget from "@/components/screens/InsSetTarget";
import InsTransfer from "@/components/screens/InsTransfer";
import KRC721 from "@/components/screens/KRC721";
import OnboardingSuccess from "@/components/onboarding/OnboardingSuccess.tsx";
import ChangePassword from "@/components/screens/ChangePassword.tsx";
import EthereumSignMessageConfirm from "@/components/screens/browser-api/ethereum/EthereumSignMessageConfirm";
import EthereumSendTransactionConfirm from "@/components/screens/browser-api/ethereum/EthereumSendTransactionConfirm";
import BrowserAPILayout from "@/components/layouts/BrowserAPILayout";
import SignMessageConfirm from "@/components/screens/browser-api/kaspa/SignMessageConfirm";
import KNSTransfer from "@/components/screens/KNSTransfer.tsx";
import { KNSRecentTransferProvider } from "@/contexts/KNSRecentTransfer.tsx";
import { KRC721RecentTransferProvider } from "@/contexts/KRC721RecentTransfer.tsx";
import KRC721Transfer from "@/components/screens/KRC721Transfer.tsx";
import SwitchKaspaNetwork from "@/components/screens/browser-api/kaspa/SwitchKaspaNetwork";
import EthereumSignTypedDataV4 from "@/components/screens/browser-api/ethereum/EthereumSignTypedDataV4";
import KNSTextAsset from "@/components/screens/KNSTextAsset.tsx";
import SwitchEthereumNetwork from "@/components/screens/browser-api/ethereum/SwitchEthereumNetwork";
import EvmWatchAssetConfirm from "@/components/screens/browser-api/ethereum/EvmWatchAssetConfirm";
import Erc20Asset from "@/components/screens/Erc20Asset";
import { EVMAssetsProvider } from "@/contexts/EvmAssets";
import EvmKasAsset from "@/components/screens/EvmKasAsset";
import { Krc20Send } from "@/components/send/krc20-send/Krc20Send";
import EvmKasSend from "@/components/send/evm/evm-kas-send/EvmKasSend";
import Erc20Send from "@/components/send/evm/erc20-send/Erc20Send";
import SelectAddress from "@/components/screens/receive-addresses/SelectAddress";
import KaspaReceiveAddress from "@/components/screens/receive-addresses/KaspaReceiveAddress";
import EvmReceiveAddress from "@/components/screens/receive-addresses/EvmReceiveAddress";
import AssetSelect from "@/components/screens/asset-selector/AssetSelect";
import Swap from "@/components/screens/Swap";
import Bridge from "@/components/screens/Bridge";
import MigrationGuide from "@/components/screens/MigrationGuide";
import Activity from "@/components/screens/Activity";
import { useFeatureFlags } from "@/hooks/useFeatureFlags";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import CommitRevealConfirm from "@/components/screens/browser-api/kaspa/CommitRevealConfirm";
import ShowWalletSecret from "@/components/screens/full-pages/show-wallet-secret/ShowWalletSecret";
import { KeyringStatusCheckerProvider } from "@/contexts/KeyringStatusChecker";
import { PostHogWrapperProvider } from "@/contexts/PostHogWrapperProvider.tsx";
import Erc721 from "@/components/screens/ERC721";
import Erc721Transfer from "@/components/screens/Erc721Transfer";
import ZKasAsset from "@/components/screens/zkas/ZKasAsset";
import ZKasReceive from "@/components/screens/zkas/ZKasReceive";
import ZKasSend from "@/components/screens/zkas/ZKasSend";
import ZKasSettings from "@/components/screens/zkas/ZKasSettings";
import ZKasConnect from "@/components/screens/browser-api/zkas/ZKasConnect";
import ZKasDappSend from "@/components/screens/browser-api/zkas/ZKasDappSend";
import ZKasHistoryGrant from "@/components/screens/browser-api/zkas/ZKasHistoryGrant";
import ZKasDirectAction from "@/components/screens/browser-api/zkas/ZKasDirectAction";
import { useState, type ReactNode } from "react";
import { useSettings } from "@/hooks/useSettings";
import {
  getVisibleWalletNetworks,
  isZKasActive,
  ZKAS_EXPERIMENTAL_KEY,
  ZKAS_MAINNET,
} from "@/lib/wallet-network";
import useStorageState from "@/hooks/useStorageState";
import { SideMenu } from "@/components/side-menu/SideMenu";

function ChooseKaspaWallet() {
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

function WalletDashboard() {
  const [settings, , isLoading] = useSettings();
  const [enabled, , gateLoading] = useStorageState<boolean | null>(
    ZKAS_EXPERIMENTAL_KEY,
    null,
  );
  const { walletSettings } = useWalletManager();
  if (isLoading || gateLoading) return null;
  if (isZKasActive(settings, enabled)) return <ZKasAsset />;
  const selectedWallet = walletSettings?.wallets.find(
    (wallet) => wallet.id === walletSettings.selectedWalletId,
  );
  return selectedWallet?.type === "zkasSeed" ? (
    <ChooseKaspaWallet />
  ) : (
    <Dashboard />
  );
}

function ZKasOnly({ children }: { children: ReactNode }) {
  const [settings, , isLoading] = useSettings();
  const [enabled, , gateLoading] = useStorageState<boolean | null>(
    ZKAS_EXPERIMENTAL_KEY,
    null,
  );
  if (isLoading || gateLoading) return null;
  return isZKasActive(settings, enabled) ? (
    children
  ) : (
    <Navigate to="/dashboard" replace />
  );
}

function ZKasAvailable({ children }: { children: ReactNode }) {
  const [settings, , isLoading] = useSettings();
  const [enabled, , gateLoading] = useStorageState<boolean | null>(
    ZKAS_EXPERIMENTAL_KEY,
    null,
  );
  if (isLoading || gateLoading) return null;
  return settings &&
    getVisibleWalletNetworks(settings, enabled).includes(ZKAS_MAINNET) ? (
    children
  ) : (
    <Navigate to="/dashboard" replace />
  );
}

const loadKaspaWasm = async () => {
  await init({ module_or_path: kaspaModule });
  return null;
};

export const forceOnboarding = async () => {
  const url = new URL(browser.runtime.getURL("/popup.html"));
  const [tab] = await browser.tabs.query({
    url: url.toString(),
  });
  const previousTabId = tab?.id;

  if (previousTabId) {
    await chrome.tabs.update(previousTabId, { active: true });
    window.close();
  } else {
    url.hash = `/onboarding`;
    await browser.tabs.create({ url: url.toString() });
  }
};

const keyringGuard = async ({ request }: LoaderFunctionArgs) => {
  const keyringStatusResponse = await getKeyringStatus();

  if (!keyringStatusResponse.isInitialized) {
    await forceOnboarding();
    return null;
  }

  if (!keyringStatusResponse.isUnlocked) {
    const url = new URL(request.url);
    url.searchParams.set("redirect", url.pathname);
    url.pathname = "/unlock";

    return redirect(url.toString());
  }

  return null;
};

const browserAPIKeyringGuard = async ({ request }: LoaderFunctionArgs) => {
  const keyringStatusResponse = await getKeyringStatus();

  if (!keyringStatusResponse.isUnlocked) {
    const urlParams = new URLSearchParams(window.location.search);
    const url = new URL(request.url);
    url.searchParams.set("redirect", url.pathname);

    for (const param of urlParams.entries()) {
      url.searchParams.set(param[0], param[1]);
    }

    url.pathname = "/browser-api/unlock";

    return redirect(url.toString());
  }

  return null;
};

const fullPageKeyringGuard = async ({ request }: LoaderFunctionArgs) => {
  const keyringStatusResponse = await getKeyringStatus();

  if (
    !keyringStatusResponse.isUnlocked ||
    !keyringStatusResponse.isInitialized
  ) {
    const url = new URL(request.url);
    url.searchParams.set("redirect", url.pathname);
    url.pathname = "/wallet-locked-alert";

    return redirect(url.toString());
  }

  return null;
};

const SwapRoute = () => {
  const { isSwapEnabled } = useFeatureFlags();
  const { wallet, isWalletSettingsLoading } = useWalletManager();
  if (isWalletSettingsLoading) return null;
  return isSwapEnabled && wallet?.type !== "ledger" ? (
    <Swap />
  ) : (
    <Navigate to="/dashboard" replace />
  );
};

// Also gates the migration guide, which is only reachable from Bridge.
const BridgeRoute = ({ children = <Bridge /> }: { children?: ReactNode }) => {
  const { isBridgeEnabled } = useFeatureFlags();
  const { wallet, isWalletSettingsLoading } = useWalletManager();
  if (isWalletSettingsLoading) return null;
  return isBridgeEnabled && wallet?.type !== "ledger" ? (
    children
  ) : (
    <Navigate to="/dashboard" replace />
  );
};

const DotkRoute = () => {
  const { isDotkEnabled } = useFeatureFlags();
  return isDotkEnabled ? <DotkAsset /> : <Navigate to="/dashboard" replace />;
};

const Kcc20Route = ({
  children,
  pending = null,
}: {
  children: ReactNode;
  // Shown while the guard waits.
  pending?: ReactNode;
}) => {
  const { isKcc20Enabled, isKcc20Loading } = useFeatureFlags();
  const { wallet, isWalletSettingsLoading } = useWalletManager();
  if (isWalletSettingsLoading || isKcc20Loading) return <>{pending}</>;
  // Ledger cannot sign v1 covenant transactions.
  return isKcc20Enabled && wallet?.type !== "ledger" ? (
    <>{children}</>
  ) : (
    <Navigate to="/dashboard" replace />
  );
};

const ActivityRoute = () => {
  const { isActivityEnabled, isActivityLoading } = useFeatureFlags();
  if (isActivityLoading) return null;
  return isActivityEnabled ? (
    <Activity />
  ) : (
    <Navigate to="/dashboard" replace />
  );
};

export const router = createHashRouter([
  {
    element: <RootLayout />,
    children: [
      {
        element: (
          <KaspaPriceProvider>
            <SettingsProvider>
              <RecentAddressesProvider>
                <RpcClientProvider>
                  <KeyringStatusCheckerProvider>
                    <WalletManagerProvider>
                      <EVMAssetsProvider>
                        <PostHogWrapperProvider>
                          <Outlet />
                        </PostHogWrapperProvider>
                      </EVMAssetsProvider>
                    </WalletManagerProvider>
                  </KeyringStatusCheckerProvider>
                </RpcClientProvider>
              </RecentAddressesProvider>
            </SettingsProvider>
          </KaspaPriceProvider>
        ),
        loader: loadKaspaWasm,
        children: [
          {
            path: "unlock",
            element: <WalletUnlock />,
            loader: async () => {
              const keyringStatusResponse = await getKeyringStatus();

              if (!keyringStatusResponse.isInitialized) {
                await forceOnboarding();
                return null;
              }

              return null;
            },
          },
          {
            element: <PopupLayout />,
            children: [
              {
                index: true,
                element: <Navigate to="/dashboard" replace />,
              },
              {
                element: <Outlet />,
                loader: keyringGuard,
                children: [
                  // Sending
                  { path: "asset-select", element: <AssetSelect /> },
                  { path: "swap", element: <SwapRoute /> },
                  { path: "bridge", element: <BridgeRoute /> },
                  {
                    path: "migration-guide",
                    element: (
                      <BridgeRoute>
                        <MigrationGuide />
                      </BridgeRoute>
                    ),
                  },
                  { path: "activity", element: <ActivityRoute /> },
                  { path: "token-transfer", element: <Krc20Transfer /> },
                  { path: "kas/send", element: <KasSend /> },
                  {
                    path: "zkas/send",
                    element: (
                      <ZKasOnly>
                        <ZKasSend />
                      </ZKasOnly>
                    ),
                  },
                  { path: "krc20/send/:tick", element: <Krc20Send /> },
                  {
                    path: "kcc20/:covenantId",
                    element: (
                      <Kcc20Route pending={<Kcc20AssetPending />}>
                        <Kcc20Asset />
                      </Kcc20Route>
                    ),
                  },
                  {
                    path: "kcc20/send/:covenantId",
                    element: (
                      <Kcc20Route>
                        <Kcc20Send />
                      </Kcc20Route>
                    ),
                  },
                  { path: "evm-kas/send/:chainId", element: <EvmKasSend /> },
                  {
                    path: "erc20/send/:chainId/:tokenId",
                    element: <Erc20Send />,
                  },

                  {
                    path: "kns-transfer/:assetId",
                    element: (
                      <KNSRecentTransferProvider>
                        <KNSTransfer />
                      </KNSRecentTransferProvider>
                    ),
                  },
                  {
                    path: "/krc721-transfer/:tick/:tokenId",
                    element: (
                      <KRC721RecentTransferProvider>
                        <KRC721Transfer />
                      </KRC721RecentTransferProvider>
                    ),
                  },
                  {
                    path: "receive/select-address",
                    element: <SelectAddress />,
                  },
                  { path: "receive/kaspa", element: <KaspaReceiveAddress /> },
                  {
                    path: "receive/zkas",
                    element: (
                      <ZKasAvailable>
                        <ZKasReceive />
                      </ZKasAvailable>
                    ),
                  },
                  {
                    path: "receive/evm/:chainId",
                    element: <EvmReceiveAddress />,
                  },
                  { path: "settings", element: <Settings /> },
                  {
                    path: "zkas/settings",
                    element: (
                      <ZKasAvailable>
                        <ZKasSettings />
                      </ZKasAvailable>
                    ),
                  },
                  {
                    path: "connected-apps",
                    element: <ConnectedApps />,
                  },
                  {
                    path: "legacy-features",
                    element: <LegacyFeatures />,
                  },
                  {
                    path: "dev-mode",
                    element: <DevMode />,
                  },
                  { path: "dashboard", element: <WalletDashboard /> },
                  { path: "asset-search", element: <AssetSearch /> },
                  { path: "manage-assets", element: <ManageAssets /> },
                  { path: "add-wallet", element: <AddWallet /> },
                  {
                    path: "rename-account/:walletId/:accountIndex",
                    element: <RenameAccount />,
                  },
                  {
                    path: "remove-wallet/:walletId",
                    element: <RemoveWallet />,
                  },
                  {
                    path: "change-password",
                    element: <ChangePassword />,
                  },
                  {
                    path: "token-asset/:ticker",
                    element: <TokenAsset />,
                  },
                  {
                    path: "kns/:assetId",
                    element: (
                      <KNSRecentTransferProvider>
                        <KNSAsset />
                      </KNSRecentTransferProvider>
                    ),
                  },
                  {
                    path: "ins/:name",
                    element: <INSAsset />,
                  },
                  {
                    path: "dotk/:name",
                    element: <DotkRoute />,
                  },
                  {
                    path: "dotk/:name/transfer",
                    element: <DotkTransfer />,
                  },
                  {
                    path: "ins/:name/set-target",
                    element: <InsSetTarget />,
                  },
                  {
                    path: "ins/:name/transfer",
                    element: <InsTransfer />,
                  },
                  {
                    path: "kns-text/:assetId",
                    element: (
                      <KNSRecentTransferProvider>
                        <KNSTextAsset />
                      </KNSRecentTransferProvider>
                    ),
                  },
                  {
                    path: "krc721/:tick/:tokenId",
                    element: (
                      <KRC721RecentTransferProvider>
                        <KRC721 />
                      </KRC721RecentTransferProvider>
                    ),
                  },
                  {
                    path: "kas-asset",
                    element: <KasAsset />,
                  },
                  {
                    path: "zkas-asset",
                    element: (
                      <ZKasOnly>
                        <Navigate to="/dashboard" replace />
                      </ZKasOnly>
                    ),
                  },

                  {
                    path: "erc20-asset/:chainId/:address",
                    element: <Erc20Asset />,
                  },
                  {
                    path: "evm-asset/:chainId",
                    element: <EvmKasAsset />,
                  },
                  {
                    path: "erc721/:chainId/:contractAddress/:tokenId",
                    element: <Erc721 />,
                  },
                  {
                    path: "erc721/:chainId/:contractAddress/:tokenId/transfer",
                    element: <Erc721Transfer />,
                  },
                ],
              },

              {
                element: <BrowserAPILayout />,
                children: [
                  {
                    path: "browser-api/unlock",
                    element: <WalletUnlock />,
                  },
                  {
                    element: <Outlet />,
                    loader: browserAPIKeyringGuard,
                    children: [
                      // Kaspa BrowserAPI routes
                      { path: "connect", element: <ConnectConfirm /> },
                      { path: "zkas-connect", element: <ZKasConnect /> },
                      { path: "zkas-send", element: <ZKasDappSend /> },
                      {
                        path: "sign-and-broadcast-tx",
                        element: <SignAndBroadcastTxConfirm />,
                      },
                      {
                        path: "sign-tx",
                        element: <SignTxConfirm />,
                      },
                      {
                        path: "sign-message",
                        element: <SignMessageConfirm />,
                      },
                      {
                        path: "/kaspa/switch-network",
                        element: <SwitchKaspaNetwork />,
                      },
                      {
                        path: "kaspa/commit-reveal",
                        element: <CommitRevealConfirm />,
                      },

                      // Ethereum BrowserAPI routes
                      {
                        path: "ethereum/sign-message",
                        element: <EthereumSignMessageConfirm />,
                      },
                      {
                        path: "ethereum/sign-typed-data-v4",
                        element: <EthereumSignTypedDataV4 />,
                      },
                      {
                        path: "ethereum/send-transaction",
                        element: <EthereumSendTransactionConfirm />,
                      },
                      {
                        path: "ethereum/switch-network",
                        element: <SwitchEthereumNetwork />,
                      },
                      {
                        path: "ethereum/watch-asset",
                        element: <EvmWatchAssetConfirm />,
                      },
                    ],
                  },
                ],
              },

              {
                path: "zkas-history-grant",
                element: <ZKasHistoryGrant />,
                loader: browserAPIKeyringGuard,
              },
              {
                path: "zkas-direct-action",
                element: <ZKasDirectAction />,
                loader: browserAPIKeyringGuard,
              },

              { path: "password-lost", element: <ResetWallet /> },
              {
                // Catch all unknown routes
                path: "*",
                element: <Navigate to="/dashboard" replace />,
              },
            ],
          },
          {
            element: <FullscreenLayout listenKeyring />,
            children: [
              {
                path: "wallet-locked-alert",
                element: <WalletLockedAlert />,
              },
              {
                path: "onboarding-success/:method",
                element: <OnboardingSuccess />,
              },
            ],
          },
          {
            element: <FullscreenLayout />,
            children: [
              {
                path: "onboarding",
                element: <Onboarding />,
              },
            ],
          },
          {
            element: <FullscreenLayout />,
            children: [
              {
                path: "manage-accounts/recovery-phrase/:walletId/:action",
                element: <RecoveryPhraseManageAccounts />,
              },
              {
                path: "manage-accounts/ledger/:walletId/:action",
                element: <LedgerManageAccounts />,
              },
              {
                path: "import-recovery-phrase",
                element: <ImportRecoveryPhrase />,
              },
              {
                path: "import-recovery-phrase-with-passphrase",
                element: <ImportRecoveryPhraseWithPassphrase />,
              },
              { path: "import-private-key", element: <ImportPrivateKey /> },
              {
                path: "import-zkas-seed",
                element: <Navigate to="/import-private-key" replace />,
              },
              {
                path: "show-wallet-secret/:walletId/:type",
                element: <ShowWalletSecret />,
              },
              {
                path: "accounts-imported",
                element: <AccountsImported />,
              },
              {
                path: "import-ledger",
                element: <ImportLedger />,
              },
              {
                path: "deploy-token",
                element: <DeployToken />,
              },
              {
                path: "confirm-deploy",
                element: <ConfirmDeploy />,
              },
              {
                path: "deploying-token",
                element: <DeployingToken />,
              },
              {
                path: "mint-token",
                element: <MintToken />,
              },
              {
                path: "confirm-mint",
                element: <ConfirmMint />,
              },
              {
                path: "minting-token",
                element: <MintingToken />,
              },
              {
                path: "optimize-funds",
                element: <OptimizeFunds />,
              },
              {
                path: "token-operation-failed",
                element: <TokenOperationFailed />,
              },
              {
                path: "token-operation-success",
                element: <TokenOperationSuccess />,
              },
            ],
            loader: fullPageKeyringGuard,
          },
        ],
      },
    ],
  },
]);
