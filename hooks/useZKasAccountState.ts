import { useEffect, useState } from "react";
import { formatZkasAmount } from "@/lib/zkas/amount";
import {
  clearZKasPaymentRecord,
  getZKasHistory,
  getZKasPaymentRecord,
  getZKasPublicAccount,
  getZKasState,
} from "@/lib/zkas/popup-client";
import type { ZKasHistory } from "@/lib/zkas/client";
import type { ZKasPaymentRecord } from "@/lib/zkas/payment-journal";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import { useSettings } from "@/hooks/useSettings";

export const ZKAS_HISTORY_UNSUPPORTED =
  "The connected ZKas daemon does not provide transaction history.";

/**
 * The selected ZKas account as the ZKAS screens show it: address, shielded
 * balance, a status line, the payment-recovery record and (on request) recent
 * history. Reloads when the wallet, account, network or daemon changes, and
 * on `reload()`. With `enabled` false it stays idle and calls nothing.
 */
export default function useZKasAccountState({
  history: withHistory,
  enabled = true,
}: {
  history: boolean;
  enabled?: boolean;
}) {
  const { walletSettings } = useWalletManager();
  const [settings] = useSettings();
  const [address, setAddress] = useState("");
  const [balance, setBalance] = useState<string>();
  const [balanceSompi, setBalanceSompi] = useState<bigint>();
  const [message, setMessage] = useState("Loading shielded account…");
  const [ready, setReady] = useState(false);
  const [history, setHistory] = useState<ZKasHistory>();
  const [historyError, setHistoryError] = useState("");
  const [paymentRecord, setPaymentRecord] =
    useState<ZKasPaymentRecord | null>();
  const [paymentError, setPaymentError] = useState("");
  const [loading, setLoading] = useState(true);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    let active = true;
    setAddress("");
    setBalance(undefined);
    setBalanceSompi(undefined);
    setReady(false);
    setHistory(undefined);
    setHistoryError("");
    setPaymentRecord(undefined);
    setPaymentError("");
    setMessage(enabled ? "Loading shielded account…" : "");
    setLoading(enabled);
    if (!enabled) return;
    const load = async () => {
      try {
        const account = await getZKasPublicAccount();
        if (!active) return;
        setAddress(account.address);
        if (account.network !== "mainnet") {
          setMessage(
            "Testnet receive only: the pinned signer cannot authorize testnet payments.",
          );
        }
        try {
          const record = await getZKasPaymentRecord();
          if (!active) return;
          if (
            record &&
            (record.selection.walletId !== account.walletId ||
              record.selection.accountIndex !== account.accountIndex ||
              record.selection.network !== account.network)
          ) {
            throw new Error(
              "Selected ZKas account changed. Refresh this screen.",
            );
          }
          setPaymentRecord(record);
        } catch (cause) {
          if (active)
            setPaymentError(
              cause instanceof Error
                ? cause.message
                : "Unable to load payment recovery state",
            );
        }
        try {
          const state = await getZKasState(account);
          if (!active) return;
          setBalance(formatZkasAmount(state.balanceSompi));
          setBalanceSompi(state.balanceSompi);
          if (state.missingHistory)
            setMessage("Wallet history is incomplete. Balance is not final.");
          else if (!state.synced)
            setMessage("ZKas is still syncing. Balance is not final.");
          else if (account.network === "mainnet") {
            setMessage("Shielded balance synced");
            setReady(true);
          }
          if (!withHistory) return;
          try {
            const recent = await getZKasHistory(account);
            if (active) setHistory(recent);
          } catch (cause) {
            if (active)
              setHistoryError(
                cause instanceof Error &&
                  /ZKas daemon returned HTTP (404|501)$/.test(cause.message)
                  ? ZKAS_HISTORY_UNSUPPORTED
                  : cause instanceof Error
                    ? cause.message
                    : "Unable to load ZKas history",
              );
          }
        } catch (error) {
          if (active)
            setMessage(
              error instanceof Error
                ? error.message
                : "Unable to read ZKas balance",
            );
        }
      } catch (error) {
        if (active)
          setMessage(
            error instanceof Error
              ? error.message
              : "Unable to load ZKas account",
          );
      }
    };
    void load().finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [
    walletSettings?.selectedWalletId,
    walletSettings?.selectedAccountIndex,
    settings?.networkId,
    settings?.activeChain,
    settings?.preview,
    // By value: every settings write hands back a fresh object.
    JSON.stringify(settings?.zkasDaemonUrls),
    withHistory,
    enabled,
    generation,
  ]);

  const clearPayment = async () => {
    if (
      !paymentRecord ||
      !window.confirm(
        "I checked ZKas history and understand this payment may have been broadcast. Clear the warning and allow another send?",
      )
    )
      return;
    try {
      await clearZKasPaymentRecord(paymentRecord);
      setPaymentRecord(null);
      setPaymentError("");
    } catch (cause) {
      setPaymentError(
        cause instanceof Error
          ? cause.message
          : "Unable to clear payment warning",
      );
    }
  };

  return {
    address,
    balance,
    balanceSompi,
    message,
    ready,
    history,
    historyError,
    paymentRecord,
    paymentError,
    clearPayment,
    reload: () => setGeneration((value) => value + 1),
    loading,
  };
}
