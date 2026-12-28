import { useNavigate } from "react-router-dom";
import { WalletInfo } from "@/contexts/WalletManagerContext.tsx";
import AccountItem, { type ZKasAccountView } from "./AccountItem";
import WalletHeader from "./WalletHeader";

interface PrivateKeyWalletItemProps {
  wallet: WalletInfo;
  onClose: () => void;
  onSelectAccount?: (walletId: string, accountIndex: number) => Promise<void>;
  /**
   * ZKas mode: the wallet's ZKas accounts by index; only these are listed,
   * and the account menu also backs up the ZKas spending seed (a spending-seed
   * wallet has no private key: that item only).
   */
  zkasAccounts?: Map<number, ZKasAccountView>;
}

const MENU_ITEM =
  "flex w-full items-center gap-x-3.5 rounded-lg px-3 py-2 text-sm text-daintree-200 hover:bg-daintree-700 focus:bg-daintree-700 focus:outline-none";

export const PrivateKeyWalletItem = ({
  wallet,
  onClose,
  onSelectAccount,
  zkasAccounts,
}: PrivateKeyWalletItemProps) => {
  const navigate = useNavigate();
  const backUp = (type: "private-key" | "zkas-seed") => {
    const url = new URL(browser.runtime.getURL("/popup.html"));
    url.hash = `/show-wallet-secret/${wallet.id}/${type}`;
    browser.tabs.create({ url: url.toString() });
  };

  const menuItems = [
    {
      label: "Remove this wallet",
      onClick: () => navigate(`/remove-wallet/${wallet.id}`),
      isAlert: true,
    },
  ];

  return (
    <div className="hs-accordion-group">
      <div className="hs-accordion active flex flex-col items-stretch gap-2">
        <WalletHeader wallet={wallet} items={menuItems} />

        {/* Account item */}
        <div className="hs-accordion-content w-full overflow-hidden transition-[height] duration-300">
          <div className="flex flex-col items-stretch gap-3">
            {wallet.accounts
              .filter(
                (account) => !zkasAccounts || zkasAccounts.has(account.index),
              )
              .map((account) => (
                <AccountItem
                  key={account.index}
                  walletId={wallet.id}
                  account={account}
                  onClose={onClose}
                  onSelectAccount={onSelectAccount}
                  zkas={zkasAccounts?.get(account.index)}
                >
                  {wallet.type !== "zkasSeed" && (
                    <button
                      type="button"
                      onClick={() => backUp("private-key")}
                      className={MENU_ITEM}
                    >
                      Back up with private key
                    </button>
                  )}
                  {zkasAccounts && (
                    <button
                      type="button"
                      onClick={() => backUp("zkas-seed")}
                      className={MENU_ITEM}
                    >
                      Back up ZKas spending seed
                    </button>
                  )}
                </AccountItem>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
};
