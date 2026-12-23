import { useNavigate } from "react-router-dom";
import { WalletInfo } from "@/contexts/WalletManagerContext.tsx";
import AccountItem, { type ZKasAccountView } from "./AccountItem";
import WalletHeader from "./WalletHeader";
import useAccountManager from "@/hooks/wallet/useAccountManager";
import useAnalytics from "@/hooks/useAnalytics";

interface RecoveryPhraseWalletItemProps {
  wallet: WalletInfo;
  onClose: () => void;
  onSelectAccount?: (walletId: string, accountIndex: number) => Promise<void>;
  /** ZKas mode: the wallet's ZKas accounts by index; only these are listed. */
  zkasAccounts?: Map<number, ZKasAccountView>;
}

export const RecoveryPhraseWalletItem = ({
  wallet,
  onClose,
  onSelectAccount,
  zkasAccounts,
}: RecoveryPhraseWalletItemProps) => {
  const navigate = useNavigate();
  const { addAccount } = useAccountManager();
  const { emitAccountCreated } = useAnalytics();

  const menuItems = [
    {
      label: "Back up recovery phrase",
      onClick: async () => {
        const url = new URL(browser.runtime.getURL("/popup.html"));
        url.hash = `/show-wallet-secret/${wallet.id}/mnemonic`;
        await browser.tabs.create({ url: url.toString() });
      },
    },
    {
      label: "Manage accounts",
      onClick: () => {
        const url = new URL(browser.runtime.getURL("/popup.html"));
        url.hash = `/manage-accounts/recovery-phrase/${wallet.id}/manage`;
        browser.tabs.create({ url: url.toString() });
      },
    },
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
                />
              ))}

            {/* Add account */}
            <button
              className="flex items-center justify-stretch gap-2 rounded-xl border border-daintree-700 bg-white/5 p-3 hover:border-white"
              onClick={async () => {
                try {
                  const address = await addAccount(wallet.id, true);
                  emitAccountCreated({ sender: address });
                } catch {
                  // ignore analytics errors
                }
              }}
            >
              <span className="flex size-9 items-center justify-center rounded-lg bg-white/5 text-white">
                <i className="hn hn-plus text-[16px]"></i>
              </span>
              <span className="flex flex-grow items-center text-left text-daintree-400">
                Create new account
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
