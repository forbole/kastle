import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Copy,
  Gavel,
  Pencil,
  Search,
} from "lucide-react";
import BottomNav from "@/components/BottomNav";
import { twMerge } from "tailwind-merge";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import { NetworkType } from "@/contexts/SettingsContext.tsx";
import { Tooltip } from "react-tooltip";
import Assets from "@/components/dashboard/Assets";
import Names from "@/components/dashboard/Names";
import NftList from "@/components/dashboard/NftList";
import KNSText from "@/components/dashboard/KNSText.tsx";
import AddressesMenu from "../dashboard/AddressesMenu";
import ManageAssetsMenu from "@/ui/popup/dashboard/ManageAssetsMenu";
import DashboardFrame, {
  DashboardAction,
} from "@/components/dashboard/DashboardFrame";
import KaspaBalance, {
  KaspaBalancePending,
} from "@/components/dashboard/KaspaBalance";
import ZKasBalance from "@/components/dashboard/ZKasBalance";
import ZKasAssetRow from "@/components/dashboard/ZKasAssetRow";
import useZKasAccountState from "@/hooks/useZKasAccountState";
import useKaspaAccount, {
  needsKaspaWallet,
  ZKAS_ONLY,
} from "@/hooks/wallet/useKaspaAccount";

// The one network banner style: testnet and ZKas Mainnet.
const BANNER = "-mx-3 bg-[#854D0E4D] px-4 py-1.5 text-center text-[#EAB308]";

/**
 * The wallet dashboard, on Kaspa and on ZKas Mainnet (`zkas`). Both share the
 * chrome; ZKas swaps the balance, the Send and Receive targets and adds the
 * ZKAS row. Kaspa data hooks mount only for a Kaspa account: a spending-seed
 * wallet's `zkas:` address never reaches a Kaspa indexer.
 */
export default function Dashboard({ zkas = false }: { zkas?: boolean }) {
  const navigate = useNavigate();
  const { networkId, isConnected } = useRpcClientStateful();
  const [settings] = useSettings();
  const { wallet } = useWalletManager();
  const kaspaAccount = useKaspaAccount();
  const {
    address: zkasAddress,
    balance: zkasBalance,
    balanceSompi: zkasBalanceSompi,
    message: zkasMessage,
    ready: zkasReady,
    paymentRecord,
    paymentError,
    reload: reloadZKas,
    loading: zkasLoading,
  } = useZKasAccountState({ history: false, enabled: zkas });
  const [isAddressesMenuOpen, setIsAddressesMenuOpen] = useState(false);

  const tabs = ["Assets", "NFT", "Names", "Text"] as const;
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]>("Assets");

  const showBalance = !settings?.hideBalances;

  const network = networkId ?? NetworkType.Mainnet;
  const isMainnet = network === NetworkType.Mainnet;

  const isLedger = wallet?.type === "ledger";
  // A spending-seed wallet holds ZKAS only: no Kaspa keys. On Kaspa the
  // context wallet is a seed one only in the commit after leaving
  // ChooseKaspaWallet, when the wallet picked is not: no seed copy then.
  const seedOnly = zkas && wallet?.type === "zkasSeed";
  // Deploy and Mint: off for Ledger and for a spending seed, each with its own tooltip.
  const kaspaOnlyGated = isLedger || seedOnly;
  const [deployHovered, setDeployHovered] = useState(false);
  const [mintHovered, setMintHovered] = useState(false);
  const deployTip = seedOnly
    ? { id: "seed-deploy", content: needsKaspaWallet("Deploy") }
    : {
        id: "deploy",
        content: "Ledger doesn’t support deploy function currently.",
      };
  const mintTip = seedOnly
    ? { id: "seed-mint", content: needsKaspaWallet("Mint") }
    : {
        id: "mint",
        content: "Ledger doesn’t support mint function currently.",
      };

  // A payment that may have been broadcast blocks another send until reviewed.
  const unresolvedPayment =
    paymentRecord !== undefined &&
    paymentRecord !== null &&
    paymentRecord.status !== "success";
  const canSendZKas =
    zkasReady && paymentRecord !== undefined && !unresolvedPayment;
  const zkasNotice = unresolvedPayment
    ? "A previous ZKas payment needs review before another send."
    : paymentError && !paymentRecord
      ? paymentError
      : "";

  // A Kaspa-only tab: its content for a Kaspa account, one line for a spending seed.
  const kaspaTab = (content: React.ReactNode) =>
    kaspaAccount ? (
      content
    ) : seedOnly ? (
      <div className="flex w-full justify-center py-6 text-sm text-daintree-400">
        {ZKAS_ONLY}
      </div>
    ) : null;

  return (
    <DashboardFrame
      addresses={
        <>
          <div
            className="flex cursor-pointer items-center rounded-r-lg border border-gray-500 hover:border-white"
            onClick={() => setIsAddressesMenuOpen(!isAddressesMenuOpen)}
          >
            <Copy size={16} className="mx-2 text-white" />
            <ChevronDown
              size={8}
              absoluteStrokeWidth
              strokeWidth={1.5}
              className="mr-2 text-daintree-400"
            />
          </div>

          {isAddressesMenuOpen && (
            <AddressesMenu onClose={() => setIsAddressesMenuOpen(false)} />
          )}
        </>
      }
      search={
        <button
          type="button"
          aria-label="Search assets"
          className="flex size-[46px] items-center justify-center text-white"
          onClick={() =>
            zkas
              ? navigate("/asset-search", { state: { zkas: true } })
              : navigate("/asset-search")
          }
        >
          <Search size={20} />
        </button>
      }
      banner={
        zkas ? (
          <div className={BANNER}>ZKas Mainnet · Experimental</div>
        ) : (
          !isMainnet && <div className={BANNER}>You’re in testnet mode</div>
        )
      }
      balance={
        zkas ? (
          <ZKasBalance
            hidden={!showBalance}
            balanceSompi={zkasBalanceSompi}
            message={zkasMessage}
            ready={zkasReady}
            loading={zkasLoading}
            notice={zkasNotice}
            onRefresh={reloadZKas}
          />
        ) : kaspaAccount ? (
          <KaspaBalance />
        ) : (
          <KaspaBalancePending />
        )
      }
      actions={
        <>
          {zkas ? (
            <>
              <DashboardAction
                icon={ArrowUp}
                label="Send"
                onClick={() => navigate("/zkas/send")}
                disabled={!canSendZKas}
                pending={zkasLoading}
              />

              <DashboardAction
                icon={ArrowDown}
                label="Receive"
                onClick={() => navigate("/receive/zkas")}
                disabled={!zkasAddress}
                pending={zkasLoading}
              />
            </>
          ) : (
            <>
              <DashboardAction
                icon={ArrowUp}
                label="Send"
                onClick={() => navigate("/asset-select")}
                disabled={!isConnected}
                pending={!isConnected}
              />

              <DashboardAction
                icon={ArrowDown}
                label="Receive"
                onClick={() => navigate("/receive/select-address")}
                disabled={!isConnected}
                pending={!isConnected}
              />
            </>
          )}

          {/* Deploy */}
          {kaspaOnlyGated && (
            <Tooltip
              id={deployTip.id}
              style={{
                backgroundColor: "#203C49",
                fontSize: "12px",
                fontWeight: 600,
                padding: "8px",
              }}
              isOpen={deployHovered}
              place="bottom"
            />
          )}
          <div
            className={twMerge(
              "flex cursor-pointer flex-col items-center gap-2",
              kaspaOnlyGated && "opacity-40",
            )}
            onClick={() => {
              if (kaspaOnlyGated) {
                return;
              }

              const url = new URL(browser.runtime.getURL("/popup.html"));
              url.hash = `/deploy-token`;

              browser.tabs.create({ url: url.toString() });
            }}
            onMouseEnter={() => {
              if (kaspaOnlyGated) setDeployHovered(true);
            }}
            onMouseLeave={() => {
              if (kaspaOnlyGated) setDeployHovered(false);
            }}
            data-tooltip-id={deployTip.id}
            data-tooltip-content={deployTip.content}
          >
            <div className="flex h-[46px] w-[46px] items-center justify-center rounded-full bg-white/10">
              <Pencil size={20} className="text-white" />
            </div>
            <span className="text-daintree-400">Deploy</span>
          </div>

          {/* Mint */}
          {kaspaOnlyGated && (
            <Tooltip
              id={mintTip.id}
              style={{
                backgroundColor: "#203C49",
                fontSize: "12px",
                fontWeight: 600,
                padding: "8px",
              }}
              isOpen={mintHovered}
              place="bottom-start"
            />
          )}
          <div
            className={twMerge(
              "flex cursor-pointer flex-col items-center gap-2",
              kaspaOnlyGated && "opacity-40",
            )}
            onClick={() => {
              if (kaspaOnlyGated) {
                return;
              }

              const url = new URL(browser.runtime.getURL("/popup.html"));
              url.hash = `/mint-token`;

              browser.tabs.create({ url: url.toString() });
            }}
            onMouseEnter={() => {
              if (kaspaOnlyGated) setMintHovered(true);
            }}
            onMouseLeave={() => {
              if (kaspaOnlyGated) setMintHovered(false);
            }}
            data-tooltip-id={mintTip.id}
            data-tooltip-content={mintTip.content}
          >
            <div className="flex h-[46px] w-[46px] items-center justify-center rounded-full bg-white/10">
              <Gavel size={20} className="text-white" />
            </div>
            <span className="text-daintree-400">Mint</span>
          </div>
        </>
      }
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      tabsAside={
        <div className="ml-auto">
          <ManageAssetsMenu
            isVisible={activeTab === "Assets" && !seedOnly}
            onManageAssets={() => navigate("/manage-assets")}
          />
        </div>
      }
      bottomNav={<BottomNav />}
    >
      {activeTab === "Assets" &&
        (zkas ? (
          <div
            className={twMerge(
              "flex flex-col items-stretch gap-2",
              !kaspaAccount && "mb-4",
            )}
          >
            <ZKasAssetRow
              noAccount={!zkasAddress && !zkasLoading}
              hidden={!showBalance}
              balance={zkasBalance}
              balanceSompi={zkasBalanceSompi}
            />
            {kaspaAccount && <Assets />}
          </div>
        ) : (
          kaspaTab(<Assets />)
        ))}
      {activeTab === "NFT" && kaspaTab(<NftList />)}
      {activeTab === "Names" && kaspaTab(<Names />)}
      {activeTab === "Text" && kaspaTab(<KNSText />)}
    </DashboardFrame>
  );
}
