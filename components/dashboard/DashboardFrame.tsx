import React, { ReactNode, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, EyeOff, Lock, Settings, type LucideIcon } from "lucide-react";
import { twMerge } from "tailwind-merge";
import { SideMenu } from "@/components/side-menu/SideMenu.tsx";
import BackupWarning from "@/components/dashboard/BackupWarning";
import useKeyring from "@/hooks/useKeyring.ts";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import { useSettings } from "@/hooks/useSettings";

/** A dashboard action: round icon over its label. */
export function DashboardAction({
  icon: Icon,
  label,
  onClick,
  disabled,
  pending,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** Pulses while what it needs is still loading. */
  pending?: boolean;
}) {
  return (
    <button
      type="button"
      className="flex flex-col items-center gap-2"
      onClick={onClick}
      disabled={disabled}
    >
      <div
        className={twMerge(
          "flex h-[46px] w-[46px] items-center justify-center rounded-full bg-white/10",
          pending && "animate-pulse",
        )}
      >
        <Icon
          size={20}
          className={disabled ? "text-daintree-600" : "text-white"}
        />
      </div>
      <span className="text-daintree-400">{label}</span>
    </button>
  );
}

/**
 * The wallet dashboard's chrome, shared by Kaspa and ZKas: backup warning,
 * side menu, account chip, settings and lock, the balance eye, the action
 * row and the tab row. The dashboard fills the slots for the active network;
 * `balance` (headline and the line under it) renders right under the eye.
 */
export default function DashboardFrame<Tab extends string>({
  addresses,
  search,
  banner,
  balance,
  actions,
  tabs,
  activeTab,
  onTabChange,
  tabsAside,
  children,
  bottomNav,
}: {
  /** Right half of the account chip (copy / addresses menu). */
  addresses?: ReactNode;
  /** Header button before Settings. */
  search?: ReactNode;
  /** Full-width strip under the header. */
  banner?: ReactNode;
  /** Headline balance and the line under it. */
  balance: ReactNode;
  actions: ReactNode;
  tabs: readonly Tab[];
  activeTab: Tab;
  onTabChange: (tab: Tab) => void;
  /** Right end of the tab row: a dropdown anchors to this edge. */
  tabsAside?: ReactNode;
  /** The active tab's content. */
  children: ReactNode;
  bottomNav?: ReactNode;
}) {
  const { keyringLock } = useKeyring();
  const navigate = useNavigate();
  const [settings, setSettings] = useSettings();
  const { account } = useWalletManager();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
  const segments = Array.from(segmenter.segment(account?.name ?? ""));
  const shortAccountName =
    segments.length > 1
      ? `${segments[0]?.segment}${segments[segments.length - 1]?.segment}`
      : segments[0]?.segment;

  const showBalance = !settings?.hideBalances;
  const toggleBalance = () =>
    setSettings((prevSettings) => ({
      ...prevSettings,
      hideBalances: !prevSettings.hideBalances,
    }));

  return (
    <div className="flex h-full flex-col">
      <div className="no-scrollbar relative flex w-full flex-1 flex-col overflow-y-scroll px-3">
        <BackupWarning />

        {/* Side Menu */}
        <SideMenu isOpen={isMenuOpen} onClose={() => setIsMenuOpen(false)} />

        {/* Header */}
        <div className="flex w-full items-center justify-between gap-4 py-4">
          <div className="relative flex cursor-pointer rounded-lg font-semibold">
            <div
              className={
                addresses
                  ? "flex flex-1 items-center space-x-2 rounded-l-lg border border-gray-500 p-2 hover:border-white"
                  : "flex flex-1 items-center space-x-2 rounded-lg border border-gray-500 p-2 hover:border-white"
              }
              onClick={() => setIsMenuOpen(true)}
            >
              <span className="flex size-6 items-center justify-center rounded-lg bg-daintree-400 text-white">
                {shortAccountName}
              </span>
              <span className="text-base text-white">{account?.name}</span>
            </div>
            {addresses}
          </div>

          <div className="flex">
            {search}
            <button
              className="flex size-[46px] items-center justify-center text-white"
              onClick={() => navigate("/settings")}
            >
              <Settings size={20} />
            </button>
            <button
              className="flex size-[46px] items-center justify-center text-white"
              onClick={async () => {
                await keyringLock();
                navigate("/unlock");
              }}
            >
              <Lock size={20} />
            </button>
          </div>
        </div>
        {banner}

        {/* Content */}
        <div className="flex flex-col items-center gap-3">
          {/* Balance Display */}
          <div className="flex flex-col items-center py-3">
            <button onClick={() => toggleBalance()} className="mx-auto p-4">
              {showBalance ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>

            {balance}
          </div>

          {/* Action Buttons */}
          <div className="flex w-full justify-center gap-5 text-sm text-daintree-400">
            {actions}
          </div>

          {/* Tabs */}
          <div className="flex w-full flex-col gap-2 text-lg">
            <div className="flex items-center font-semibold">
              {tabs.map((tab, index) => (
                <span
                  key={index}
                  className={twMerge(
                    "cursor-pointer border-b-2 px-3 py-2",
                    activeTab === tab
                      ? "border-cyan-500 text-cyan-500"
                      : "border-[#203C49]",
                  )}
                  onClick={() => onTabChange(tab)}
                >
                  {tab}
                </span>
              ))}
              {tabsAside}
            </div>

            {/* Tab Content */}
            {children}
          </div>
        </div>
      </div>
      {bottomNav}
    </div>
  );
}
