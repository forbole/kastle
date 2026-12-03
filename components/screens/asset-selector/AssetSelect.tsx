import { useTokenListByAddress } from "@/hooks/kasplex/useTokenListByAddress";
import { applyDecimal } from "@/lib/krc20.ts";
import Krc20SelectItem from "./Krc20SelectItem";
import kasIcon from "@/assets/images/network-logos/kaspa.svg";
import zkasIcon from "@/assets/images/network-logos/zkas.svg";
import { formatToken } from "@/lib/utils.ts";
import { useNavigate } from "react-router-dom";
import EvmKasSelectItems from "./EvmKasSelectItems";
import Header from "@/components/GeneralHeader";
import useErc20Assets from "@/hooks/evm/useErc20Assets";
import Erc20SelectItem from "./Erc20SelectItem";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import useKaspaBalance from "@/hooks/wallet/useKaspaBalance";
import useAnalytics from "@/hooks/useAnalytics";
import useKcc20Tokens from "@/lib/kcc20/useKcc20Tokens";
import { useFeatureFlags } from "@/hooks/useFeatureFlags.ts";
import Kcc20SelectItem, { SendableKcc20Token } from "./Kcc20SelectItem";
import { matchesKcc20Search } from "./kcc20Search";
import { useSettings } from "@/hooks/useSettings";
import {
  erc20RowHideId,
  hiddenTokensKey,
  kcc20RowHideId,
  krc20RowHideId,
  useVisibleTokens,
} from "@/lib/hidden-tokens";

export default function AssetSelect() {
  const navigate = useNavigate();
  const { account } = useWalletManager();
  const { emitSendInitiated } = useAnalytics();
  const [searchQuery, setSearchQuery] = useState("");
  const kasAddress = account?.address;
  const kasBalance = useKaspaBalance(kasAddress) ?? 0;
  const hasSearchQuery = searchQuery === "";
  const isKasShown =
    hasSearchQuery || "kas".startsWith(searchQuery.toLowerCase());

  // Tokens hidden on the dashboard are hidden here too (same key, same ids);
  // native KAS has no hide id, so the picker always reaches it.
  const [settings] = useSettings();
  const hiddenKey = hiddenTokensKey(settings?.networkId, kasAddress);
  const { items: tokenListItems } = useVisibleTokens(
    hiddenKey,
    useTokenListByAddress(kasAddress ?? undefined),
    krc20RowHideId,
  );
  const { assets: allErc20Assets } = useErc20Assets();
  const { items: assets = [] } = useVisibleTokens(
    hiddenKey,
    allErc20Assets,
    erc20RowHideId,
  );

  const filteredErc20Assets = assets.filter((asset) =>
    hasSearchQuery
      ? true
      : asset.symbol.toLowerCase().startsWith(searchQuery.toLowerCase()),
  );
  const tokens = tokenListItems
    ?.filter((token) =>
      hasSearchQuery
        ? true
        : token.id.toLowerCase().startsWith(searchQuery.toLowerCase()),
    )
    .sort((a, b) => {
      const { toFloat: aToFloat } = applyDecimal(a.dec);
      const { toFloat: bToFloat } = applyDecimal(b.dec);

      return (
        bToFloat(parseInt(b.balance, 10)) - aToFloat(parseInt(a.balance, 10))
      );
    });

  // Same source and kill switch as the dashboard rows; the hook skips networks KRON does not serve.
  const { isKcc20Enabled } = useFeatureFlags();
  const { data: allKcc20TokenItems, isLoading: isKcc20Loading } =
    useKcc20Tokens(isKcc20Enabled ? kasAddress : undefined);
  const { items: kcc20TokenItems } = useVisibleTokens(
    hiddenKey,
    allKcc20TokenItems,
    kcc20RowHideId,
  );
  // Only verified, ADDRESS-owned pieces are sendable: other rows would land on "cannot be sent".
  const kcc20Tokens = kcc20TokenItems
    ?.filter(
      (token): token is SendableKcc20Token =>
        token.meta?.decimals !== undefined && token.spendable > 0n,
    )
    .filter((token) => matchesKcc20Search(token, searchQuery));

  return (
    <div className="flex h-full w-full flex-col">
      <div className="px-4 pt-4">
        <Header
          title="Select Asset"
          onClose={() => navigate("/dashboard")}
          onBack={() => navigate("/dashboard")}
        />
        <div className="relative flex items-center pb-4">
          <div className="pointer-events-none absolute start-0 flex items-center ps-4 leading-none text-daintree-400 peer-disabled:pointer-events-none peer-disabled:opacity-50">
            <i className="hn hn-search text-base font-medium"></i>
          </div>

          <input
            type="text"
            className="block w-full rounded-lg border-daintree-700 bg-daintree-800 py-3 pe-4 ps-10 text-sm text-white placeholder-daintree-400 focus:border-daintree-700 focus:ring-daintree-700 disabled:pointer-events-none disabled:opacity-50"
            placeholder="Search token"
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="thin-scrollbar mb-4 mr-1 flex flex-1 flex-col overflow-y-scroll pl-4 pr-3">
        {/* KAS */}
        {isKasShown && (
          <button
            type="button"
            className="flex items-center justify-between rounded-lg px-3 py-2 text-base font-medium text-daintree-200 hover:bg-daintree-800"
            onClick={() => {
              emitSendInitiated({ type: "KAS", id: "KAS" });
              navigate("/kas/send");
            }}
          >
            <div className="flex items-center gap-3">
              <img
                alt="castle"
                className="h-10 w-10 rounded-full"
                src={kasIcon}
              />
              <div className="flex flex-col items-start">
                <span>KAS</span>
              </div>
            </div>
            <span>{formatToken(kasBalance)}</span>
          </button>
        )}

        {/* EVM KAS */}
        {(hasSearchQuery || "zkas".startsWith(searchQuery.toLowerCase())) && (
          <button
            type="button"
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-base font-medium text-daintree-200 hover:bg-daintree-800"
            onClick={() => navigate("/zkas/send")}
          >
            <img alt="ZKas" className="h-10 w-10" src={zkasIcon} />
            <span>ZKAS</span>
          </button>
        )}

        {/* EVM KAS */}
        {isKasShown && <EvmKasSelectItems />}

        {/* ERC20 Assets */}
        {filteredErc20Assets.map((asset) => (
          <Erc20SelectItem
            key={`${asset.chainId}-${asset.address}`}
            asset={asset}
          />
        ))}

        {tokens
          ?.filter((token) => parseFloat(token.balance) > 0)
          .map((token) => <Krc20SelectItem key={token.id} token={token} />)}

        {kcc20Tokens?.map((token) => (
          <Kcc20SelectItem
            key={`${token.covenantId}:${token.extensionCommitment ?? ""}`}
            token={token}
          />
        ))}

        {!isKasShown &&
          !isKcc20Loading &&
          tokens?.length === 0 &&
          !kcc20Tokens?.length &&
          filteredErc20Assets.length === 0 && (
            <span className="text-center text-base font-medium text-daintree-400">
              No result found
            </span>
          )}
      </div>
    </div>
  );
}
