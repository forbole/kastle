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
import {
  formatCurrency,
  formatHoldingUsd,
  symbolForCurrencyCode,
} from "@/lib/utils.ts";
import { twMerge } from "tailwind-merge";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import { NetworkType } from "@/contexts/SettingsContext.tsx";
import { Tooltip } from "react-tooltip";
import Assets from "@/components/dashboard/Assets";
import Names from "@/components/dashboard/Names";
import NftList from "@/components/dashboard/NftList";
import useTotalBalance from "@/hooks/kasplex/useTotalBalance";
import useCurrencyValue from "@/hooks/useCurrencyValue.ts";
import usePortfolioPerformance from "@/hooks/usePortfolioPerformance";
import HoverTooltip from "../HoverTooltip";
import KNSText from "@/components/dashboard/KNSText.tsx";
import AddressesMenu from "../dashboard/AddressesMenu";
import ManageAssetsMenu from "@/ui/popup/dashboard/ManageAssetsMenu";
import DashboardFrame, {
  DashboardAction,
} from "@/components/dashboard/DashboardFrame";

export default function Dashboard() {
  const navigate = useNavigate();
  const { networkId, isConnected } = useRpcClientStateful();
  const [settings] = useSettings();
  const totalBalance = useTotalBalance();
  const { amount: totalBalanceCurrency, code: currencyCode } =
    useCurrencyValue(totalBalance);
  const { wallet } = useWalletManager();
  const [isAddressesMenuOpen, setIsAddressesMenuOpen] = useState(false);

  const tabs = ["Assets", "NFT", "Names", "Text"] as const;
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]>("Assets");

  const showBalance = !settings?.hideBalances;
  const totalBalanceFormatted = formatHoldingUsd(
    totalBalanceCurrency,
    currencyCode,
  );

  const { performance, performanceInPercent } = usePortfolioPerformance();

  const network = networkId ?? NetworkType.Mainnet;
  const isMainnet = network === NetworkType.Mainnet;

  const isLedger = wallet?.type === "ledger";
  const [deployHovered, setDeployHovered] = useState(false);
  const [mintHovered, setMintHovered] = useState(false);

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
          onClick={() => navigate("/asset-search")}
        >
          <Search size={20} />
        </button>
      }
      banner={
        !isMainnet && (
          <div className="-mx-3 bg-[#854D0E4D] px-4 py-1.5 text-center text-[#EAB308]">
            You’re in testnet mode
          </div>
        )
      }
      headline={
        totalBalanceFormatted === undefined ? (
          <div className="mx-auto h-[54px] w-[160px] animate-pulse self-center rounded-xl bg-daintree-700" />
        ) : (
          <div className="relative flex items-center">
            <span className="text-center text-4xl font-semibold text-white">
              {showBalance
                ? totalBalanceFormatted
                : `${symbolForCurrencyCode(currencyCode)}*****`}
            </span>
          </div>
        )
      }
      subline={
        /* Performance */
        <div className="min-h-[44px] pt-2">
          {showBalance && (
            <HoverTooltip
              id="performance"
              text={"Your wallet’s total value change over the past 24 hours."}
              tooltipWidth="292px"
              place="bottom"
              style={{
                fontSize: "14px",
                lineBreak: "normal",
                textAlign: "center",
              }}
            >
              <div
                className={twMerge(
                  "flex items-center gap-2 text-sm font-medium",
                  performance < 0 ? "text-[#EF4444]" : "text-[#14B8A6]",
                )}
              >
                <span className="min-w-[60px] text-right">
                  {performance >= 0 ? "+" : "-"}{" "}
                  {formatCurrency(Math.abs(performance), currencyCode)}{" "}
                </span>
                <span
                  className={twMerge(
                    "min-w-[60px] rounded-md px-1.5 py-1",
                    performance < 0 ? "bg-[#991B1B4D]/30" : "bg-[#115E594D]/30",
                  )}
                >
                  {performance >= 0 && "+"}
                  {performanceInPercent}%
                </span>
              </div>
            </HoverTooltip>
          )}
        </div>
      }
      actions={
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

          {/* Deploy */}
          {isLedger && (
            <Tooltip
              id="deploy"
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
              isLedger && "opacity-40",
            )}
            onClick={() => {
              if (isLedger) {
                return;
              }

              const url = new URL(browser.runtime.getURL("/popup.html"));
              url.hash = `/deploy-token`;

              browser.tabs.create({ url: url.toString() });
            }}
            onMouseEnter={() => {
              if (isLedger) setDeployHovered(true);
            }}
            onMouseLeave={() => {
              if (isLedger) setDeployHovered(false);
            }}
            data-tooltip-id="deploy"
            data-tooltip-content="Ledger doesn’t support deploy function currently."
          >
            <div className="flex h-[46px] w-[46px] items-center justify-center rounded-full bg-white/10">
              <Pencil size={20} className="text-white" />
            </div>
            <span className="text-daintree-400">Deploy</span>
          </div>

          {/* Mint */}
          {isLedger && (
            <Tooltip
              id="mint"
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
              isLedger && "opacity-40",
            )}
            onClick={() => {
              if (isLedger) {
                return;
              }

              const url = new URL(browser.runtime.getURL("/popup.html"));
              url.hash = `/mint-token`;

              browser.tabs.create({ url: url.toString() });
            }}
            onMouseEnter={() => {
              if (isLedger) setMintHovered(true);
            }}
            onMouseLeave={() => {
              if (isLedger) setMintHovered(false);
            }}
            data-tooltip-id="mint"
            data-tooltip-content="Ledger doesn’t support mint function currently."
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
            isVisible={activeTab === "Assets"}
            onManageAssets={() => navigate("/manage-assets")}
          />
        </div>
      }
      bottomNav={<BottomNav />}
    >
      {activeTab === "Assets" && <Assets />}
      {activeTab === "NFT" && <NftList />}
      {activeTab === "Names" && <Names />}
      {activeTab === "Text" && <KNSText />}
    </DashboardFrame>
  );
}
