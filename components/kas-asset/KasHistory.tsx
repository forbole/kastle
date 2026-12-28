import { useEffect, useState } from "react";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import useKasTxHistory from "@/hooks/useKasTxHistory";
import useRpcClientStateful from "@/hooks/useRpcClientStateful";
import useKaspaPrice from "@/hooks/useKaspaPrice";
import { NetworkType } from "@/contexts/SettingsContext";
import { toHistoryRecord } from "@/lib/history/from-kas";
import { errorText } from "@/lib/optimize-logs";
import {
  asCombineHistoryRecord,
  type CombineRecord,
  combineRowExtras,
  readCombineRecords,
  watchCombineRecords,
} from "@/lib/utxo/combine-history";
import { HistoryList } from "@/ui/popup/history/HistoryList";
import { historyDetailExtras } from "@/ui/popup/history/detailExtras";
import kasIcon from "@/assets/images/network-logos/kaspa.svg";

// Native KAS: the Kaspa mark is both the token and its chain; one tx per row.
const KAS_ROW_EXTRAS = {
  logo: kasIcon,
  chainBadge: kasIcon,
  txCount: 1,
  isSymbolHidden: true,
};

export default function KasHistory() {
  const { account } = useWalletManager();
  const address = account?.address;
  const { networkId } = useRpcClientStateful();
  const { kaspaPrice } = useKaspaPrice();
  const network = networkId ?? NetworkType.Mainnet;
  const {
    txs,
    error,
    isLoading,
    isLoadingMore,
    hasNextPage,
    loadMore,
    mutate,
  } = useKasTxHistory(address);

  // The chain shows a combine as a transfer to oneself: this wallet's own list
  // of what it sent names it.
  const [combines, setCombines] = useState<ReadonlyMap<string, CombineRecord>>(
    new Map(),
  );
  // `txs` is a new list every render
  const newest = txs[0]?.txHash;
  useEffect(() => {
    if (!address) return;
    let isStale = false;
    const read = () =>
      void readCombineRecords(network, address).then(
        (records) => {
          if (isStale) return;
          setCombines(new Map(records.map((record) => [record.txid, record])));
        },
        // console breadcrumbs reach Sentry: scrubbed
        (error: unknown) =>
          console.warn("Could not read the combines", errorText(error)),
      );
    read();
    // the full tab can record a combine after the history already shows it
    const unwatch = watchCombineRecords(read);
    return () => {
      isStale = true;
      unwatch();
    };
  }, [network, address, newest]);

  // The shell has no top margin of its own; KasAsset renders this bare in the tab.
  return (
    <div className="mt-4 flex flex-col items-stretch gap-2">
      <HistoryList
        key={address}
        records={
          address
            ? txs.map((tx) => {
                const record = toHistoryRecord(tx, address, {
                  network,
                  usdPrice: kaspaPrice,
                });
                const combine = combines.get(tx.txHash);
                return combine
                  ? asCombineHistoryRecord(record, combine, kaspaPrice)
                  : record;
              })
            : []
        }
        isLoading={isLoading}
        isLoadingMore={!!isLoadingMore}
        error={error ?? null}
        hasMore={!!hasNextPage}
        onLoadMore={loadMore}
        onRetry={() => mutate()}
        getRowExtras={({ txid }) => {
          const combine = txid ? combines.get(txid) : undefined;
          return combine
            ? { ...KAS_ROW_EXTRAS, ...combineRowExtras(combine) }
            : KAS_ROW_EXTRAS;
        }}
        getDetailExtras={historyDetailExtras}
      />
    </div>
  );
}
