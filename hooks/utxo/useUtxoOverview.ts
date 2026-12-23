import { useEffect, useRef, useState } from "react";
import useRpcClientStateful from "@/hooks/useRpcClientStateful";
import {
  BALANCE_SETTLE_MS,
  useAccountUtxos,
} from "@/hooks/utxo/useAccountUtxos";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import { errorText } from "@/lib/optimize-logs";
import {
  computeUtxoOverview,
  isOverviewFresh,
  overviewExpiresIn,
  readUtxoOverviewCache,
  type UtxoOverview,
  writeUtxoOverviewCache,
} from "@/lib/utxo/overview";

const RETRY_MS = 30_000;

/**
 * What Home shows of the account's UTXOs, undefined until known. The stored
 * overview shows first; the node is asked only when the balance is another one,
 * or the overview is old. It gets old while it shows too: UTXOs in use become
 * available again, and no balance changes then.
 */
export function useUtxoOverview(): UtxoOverview | undefined {
  const { account, kaspaBalances } = useWalletManager();
  const { networkId, isConnected } = useRpcClientStateful();
  // never on its own: only the effect below reads the node
  const utxos = useAccountUtxos({ paused: true });
  const latest = useRef(utxos);
  latest.current = utxos;

  const address = account?.address;
  const balance = address ? kaspaBalances[address] : undefined;
  const key = `${networkId}:${address}`;
  const [known, setKnown] = useState<{ key: string; overview: UtxoOverview }>();
  const seen = useRef<{ key: string; balance: number }>();

  useEffect(() => {
    if (!networkId || !address) return;
    let isStale = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const refreshWhenOld = (overview: UtxoOverview) => {
      timer = setTimeout(
        () => void refresh(overview.balance),
        overviewExpiresIn(overview, Date.now()),
      );
    };

    const refresh = async (at: number) => {
      try {
        const { readFresh, addresses } = latest.current;
        const fresh = await readFresh();
        const overview = await computeUtxoOverview({
          ...fresh,
          address,
          accountAddresses: addresses,
          networkId,
          balance: at,
          now: Date.now(),
        });
        if (isStale) return;
        setKnown({ key, overview });
        await writeUtxoOverviewCache(networkId, address, overview);
        if (!isStale) refreshWhenOld(overview);
      } catch (error) {
        console.warn("No UTXO overview", errorText(error));
        if (!isStale) timer = setTimeout(() => void refresh(at), RETRY_MS);
      }
    };

    void (async () => {
      const stored = await readUtxoOverviewCache(networkId, address).catch(
        () => undefined,
      );
      if (isStale) return;
      if (stored) setKnown({ key, overview: stored });
      if (!isConnected || balance === undefined) return;
      const hasChanged =
        seen.current?.key === key && seen.current.balance !== balance;
      seen.current = { key, balance };
      if (stored && isOverviewFresh(stored, balance, Date.now())) {
        return refreshWhenOld(stored);
      }
      timer = setTimeout(
        () => void refresh(balance),
        hasChanged ? BALANCE_SETTLE_MS : 0,
      );
    })();

    return () => {
      isStale = true;
      clearTimeout(timer);
    };
  }, [networkId, address, balance, isConnected, utxos.addresses]);

  return known?.key === key ? known.overview : undefined;
}
