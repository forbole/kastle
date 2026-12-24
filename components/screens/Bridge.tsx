import React, { useMemo, useState } from "react";
import useSWR from "swr";
import { useNavigate } from "react-router-dom";
import {
  Hex,
  PublicClient,
  createPublicClient,
  encodeFunctionData,
  formatEther,
  formatUnits,
  http,
  numberToHex,
  parseEther,
  stringToHex,
} from "viem";
import GeneralHeader from "@/components/GeneralHeader";
import toast from "@/components/Toast";
import {
  AmountInput,
  BottomSheet,
  ConfirmButton,
  PairArrow,
  ProviderRow,
  QuoteRow,
  SheetToken,
  Skeleton,
  TermsGate,
  TokenPill,
  TokenSheet,
  formatAmount,
  formatUsd,
  rpcErrorCode,
} from "@/components/swap-bridge/ui";
import { buildDiagnosticReport, DiagnosticReport } from "@/lib/diagnostics";
import BottomNav, { ActivityHeaderButton } from "@/components/BottomNav";
import kaspaIcon from "@/assets/images/network-logos/kaspa.svg";
import { NetworkType } from "@/contexts/SettingsContext";
import useEvmAddress from "@/hooks/evm/useEvmAddress";
import useEvmKasBalance from "@/hooks/evm/useEvmKasBalance";
import useFeeEstimateByGas from "@/hooks/evm/useFeeEstimateByGas";
import { useKasFeeEstimate } from "@/hooks/useKasFeeEstimate";
import useKaspaPrice from "@/hooks/useKaspaPrice";
import useAnalytics from "@/hooks/useAnalytics";
import { useKcc20Migration } from "@/hooks/useKcc20Migration";
import { migrationRowUrl } from "@/lib/kcc20/migration";
import useEvmHotWalletSigner from "@/hooks/wallet/useEvmHotWalletSigner";
import useKaspaBalance from "@/hooks/wallet/useKaspaBalance";
import useKaspaHotWalletSigner from "@/hooks/wallet/useKaspaHotWalletSigner";
import useWalletManager from "@/hooks/wallet/useWalletManager";
import {
  BRIDGE_ROUTES,
  BRIDGE_TOKEN_NAME,
  BridgeChain,
  BridgeDirection,
  IGRA_ENTRY_ADDRESS,
  KASPLEX_BRIDGE_CONTRACT,
  KASTLE_FEE_ADDRESS,
  KURVE_ENTRY_ADDRESS,
  KURVE_SERVICE_FEE,
  KASPLEX_EXIT_FEE_RATE,
  bridgeDirectionsFrom,
  igraEntryPayload,
  validateKasToIgra,
  validateKasToKasplex,
} from "@/lib/bridge/bridge";
import {
  EXIT_GATE_MESSAGES,
  computeContractFeeWei,
  computeMaxExitKas,
  evaluateExitGate,
  mapExitRevertToMessage,
  readExitGateValues,
  validateKaspaPayoutAddress,
  validateKurveExitAmount,
} from "@/lib/bridge/exit-liquidity";
import {
  FEE_COLLECTOR_BRIDGE_ABI,
  KAT_IGRA_FEE_COLLECTOR_BRIDGE_ADDRESS,
} from "@/lib/bridge/fee-collector";
import {
  IGRA_EXIT_BRIDGE_ABI,
  IGRA_EXIT_BRIDGE_MAINNET,
  IGRA_KAS_VAULT_MAINNET,
} from "@/lib/bridge/igra-exit-abi";
import { KASPLEX_BRIDGE_ABI } from "@/lib/bridge/kurve-abi";
import { trackKurveBridge } from "@/lib/bridge/kurve-local-history";
import { BRIDGE_SUBMITTED_MESSAGE } from "@/lib/bridge/messages";
import { mineIgraEntry } from "@/lib/bridge/igra-entry";
import {
  igraMainnet,
  igraTestnet,
  kasplexMainnet,
  kasplexTestnet,
} from "@/lib/layer2";
import { sendEvmTransaction } from "@/lib/ethereum/transaction";
import { bridgeReceived, l1BridgeSplit } from "@/lib/swap-bridge-quote";
import { createTransactions, kaspaToSompi } from "@/wasm/core/kaspa";
import { signAndSubmitBatch } from "@/lib/wallet/transaction-batch";

// Display-only gas for the fee row; the send path estimates for real.
const EVM_BRIDGE_GAS = 150_000n;
const REVERSE: Record<BridgeDirection, BridgeDirection> = {
  "kas-igra": "igra-kas",
  "igra-kas": "kas-igra",
  "kas-kasplex": "kasplex-kas",
  "kasplex-kas": "kas-kasplex",
};
const CHAIN_LABEL: Record<BridgeChain, string> = {
  kaspa: "Kaspa",
  kasplex: "Kasplex",
  igra: "Igra",
};

const TOOLTIPS = {
  provider: {
    title: "Provider",
    body: "The bridge that handles your cross-chain transfer and ensures the funds are delivered to the destination chain.",
  },
  minReceived: {
    title: "Min Received",
    body: "The estimated minimum amount you'll receive on the destination chain after bridge fees are deducted.",
    footer:
      "The actual amount may vary slightly depending on network conditions.",
  },
  estTime: {
    title: "Est. Time",
    body: "The estimated time for your assets to arrive on the destination chain.",
    footer:
      "Timing may vary depending on network congestion and confirmation speed.",
  },
};

export default function Bridge() {
  const { rpcClient, networkId } = useRpcClientStateful();
  const isMainnet = (networkId ?? NetworkType.Mainnet) === NetworkType.Mainnet;
  const net = isMainnet ? "mainnet" : "testnet";
  const { account, wallet } = useWalletManager();
  const evmAddress = useEvmAddress();
  const evmSigner = useEvmHotWalletSigner();
  const kaspaSigner = useKaspaHotWalletSigner();
  const { kaspaPrice } = useKaspaPrice();
  const { emitBridgeCompleted } = useAnalytics();
  const navigate = useNavigate();
  // The migrate row shows only for a wallet holding a payload-listed KRC-20.
  const migration = useKcc20Migration({
    address: account?.address,
    isMainnet,
  });
  const migrationUrl = migrationRowUrl(migration);

  const evmChains = {
    kasplex: isMainnet ? kasplexMainnet : kasplexTestnet,
    igra: isMainnet ? igraMainnet : igraTestnet,
  };
  const chainImage = (c: BridgeChain) =>
    c === "kaspa" ? kaspaIcon : evmChains[c].icon;
  const hexOf = (c: "kasplex" | "igra") => numberToHex(evmChains[c].id) as Hex;

  const [picked, setDirection] = useState<BridgeDirection>("kas-igra");
  // A mainnet-only route picked before switching to testnet falls back.
  const direction =
    !isMainnet && BRIDGE_ROUTES[picked].mainnetOnly ? "kas-igra" : picked;
  const route = BRIDGE_ROUTES[direction];
  const [amount, setAmount] = useState("");
  const [sheet, setSheet] = useState<"token" | "to" | "provider" | "fee">();
  const [sheetChain, setSheetChain] = useState<BridgeChain>(route.from);
  const [submitting, setSubmitting] = useState(false);
  // the last failed submit's "Copy logs"; null: scrubbing failed, no control
  const [report, setReport] = useState<DiagnosticReport | null>();

  const kaspaBalance = useKaspaBalance(account?.address);
  const { data: kasplexBalance } = useEvmKasBalance(hexOf("kasplex"));
  const { data: igraBalance } = useEvmKasBalance(hexOf("igra"));
  const balanceOf = (c: BridgeChain) =>
    c === "kaspa"
      ? kaspaBalance
      : c === "kasplex"
        ? kasplexBalance && Number(kasplexBalance.balance)
        : igraBalance && Number(igraBalance.balance);
  const balance = balanceOf(route.from);

  const { fee: l1FeeSompi } = useKasFeeEstimate({ extraOutputCount: 1 });
  const evmFrom = route.from === "kaspa" ? undefined : route.from;
  const { data: evmFeeWei } = useFeeEstimateByGas(
    evmFrom ? EVM_BRIDGE_GAS : undefined,
    evmFrom ? hexOf(evmFrom) : undefined,
  );
  const networkFee =
    route.from === "kaspa"
      ? l1FeeSompi !== undefined
        ? l1FeeSompi / 1e8
        : undefined
      : evmFeeWei !== undefined
        ? Number(formatEther(evmFeeWei))
        : undefined;

  const igraClient = useMemo(
    () =>
      createPublicClient({
        chain: igraMainnet,
        transport: http(),
      }) as unknown as PublicClient,
    [],
  );
  // igra-kas limits and fees live on-chain.
  const { data: exitParams } = useSWR(
    direction === "igra-kas" ? "igraExitParams" : null,
    async () => {
      const read = (functionName: string) =>
        igraClient.readContract({
          address: IGRA_EXIT_BRIDGE_MAINNET,
          abi: IGRA_EXIT_BRIDGE_ABI,
          functionName,
        } as Parameters<PublicClient["readContract"]>[0]) as Promise<bigint>;
      const [feeRate, feePercentBps, minFeeFloor, minExit, maxExit] =
        await Promise.all([
          igraClient
            .readContract({
              address: KAT_IGRA_FEE_COLLECTOR_BRIDGE_ADDRESS,
              abi: FEE_COLLECTOR_BRIDGE_ABI,
              functionName: "feeRate",
            })
            .catch(() => 75n),
          read("feePercentBps"),
          read("MIN_FEE_FLOOR"),
          read("MIN_EXIT_AMOUNT"),
          read("maxExitAmount"),
        ]);
      return { feeRate, feePercentBps, minFeeFloor, minExit, maxExit };
    },
    { refreshInterval: 30_000 },
  );

  const amountNum = Number(amount) || 0;
  const igraExit = (() => {
    if (!exitParams || amountNum <= 0) return undefined;
    let grossWei: bigint;
    try {
      grossWei = parseEther(amount);
    } catch {
      // "1." or >18 decimals: parseEther throws on a string Number accepts.
      return undefined;
    }
    const netWei = (grossWei * (10_000n - exitParams.feeRate)) / 10_000n;
    const upstreamFeeWei = computeContractFeeWei(
      netWei,
      exitParams.feePercentBps,
      exitParams.minFeeFloor,
    );
    return {
      feeRateBps: Number(exitParams.feeRate),
      upstreamFeeKas: Number(formatEther(upstreamFeeWei)),
    };
  })();
  const received =
    amountNum > 0 ? bridgeReceived(direction, amountNum, igraExit) : undefined;

  const fees = (() => {
    if (amountNum <= 0) return undefined;
    switch (direction) {
      case "kas-igra":
        return { bridge: 0, kastle: l1BridgeSplit(amountNum).kastleFee };
      case "kas-kasplex":
        return {
          bridge: KURVE_SERVICE_FEE,
          kastle: l1BridgeSplit(amountNum).kastleFee,
        };
      case "kasplex-kas":
        return { bridge: amountNum * KASPLEX_EXIT_FEE_RATE, kastle: 0 };
      case "igra-kas":
        return igraExit
          ? {
              bridge: igraExit.upstreamFeeKas,
              kastle: (amountNum * igraExit.feeRateBps) / 10_000,
            }
          : undefined;
    }
  })();
  const fromSymbol = BRIDGE_TOKEN_NAME[route.from];
  const toSymbol = BRIDGE_TOKEN_NAME[route.to];

  const error = (() => {
    if (wallet?.type === "ledger")
      return "Ledger doesn’t support bridge currently.";
    if (amountNum <= 0 || balance === undefined || networkFee === undefined)
      return undefined;
    const ctx = { balance, networkFee, isMainnet };
    switch (direction) {
      case "kas-igra":
        return validateKasToIgra(amountNum, ctx);
      case "kas-kasplex":
        return validateKasToKasplex(amountNum, ctx);
      case "kasplex-kas":
      case "igra-kas": {
        if (direction === "kasplex-kas") {
          const min = validateKurveExitAmount(amountNum);
          if (min) return min;
        } else if (exitParams) {
          const rate = Number(exitParams.feeRate) / 10_000;
          const minNet = Number(
            formatEther(
              exitParams.minExit > exitParams.minFeeFloor
                ? exitParams.minExit
                : exitParams.minFeeFloor,
            ),
          );
          const minGross = Math.ceil((minNet / (1 - rate)) * 100) / 100;
          if (amountNum < minGross)
            return `Oh, minimum bridge amount is ${minGross} ${fromSymbol}`;
        }
        if (amountNum > balance) return "Oh, you don't have enough funds";
        if (amountNum + networkFee > balance)
          return `Oh, you need ${fromSymbol} for the network fees`;
        if (direction === "igra-kas" && exitParams) {
          const max = computeMaxExitKas({
            balanceKas: balance,
            capHeadroomKas: null,
            maxExitAmountKas: Number(formatEther(exitParams.maxExit)),
            feeRateBps: Number(exitParams.feeRate),
          });
          if (amountNum > max)
            return `Oh, bridge supports exits up to ${formatAmount(max, 2)} ${fromSymbol}`;
        }
        return undefined;
      }
    }
  })();

  const bridgeL1 = async () => {
    if (!rpcClient || !networkId || !account || !kaspaSigner || !evmAddress)
      throw new Error("Wallet not ready");
    const { entries } = await rpcClient.getUtxosByAddresses([account.address]);
    const { kastleFee } = l1BridgeSplit(amountNum);
    const feeSompi = kaspaToSompi(kastleFee.toFixed(8));
    const amountSompi = kaspaToSompi(amount);
    if (!feeSompi || !amountSompi) throw new Error("Invalid amount");
    const entrySompi = amountSompi - feeSompi;
    const isIgra = direction === "kas-igra";
    const payload = isIgra
      ? igraEntryPayload(evmAddress, entrySompi)
      : stringToHex(evmAddress).slice(2);
    const { transactions } = await createTransactions({
      entries,
      outputs: [
        {
          address: (isIgra ? IGRA_ENTRY_ADDRESS : KURVE_ENTRY_ADDRESS)[net],
          amount: entrySompi,
        },
        { address: KASTLE_FEE_ADDRESS[net], amount: feeSompi },
      ],
      priorityFee: 0n,
      changeAddress: account.address,
      networkId,
      payload,
    });
    if (!isIgra) {
      // The payment is the last transaction of the batch.
      const ids = await signAndSubmitBatch(
        transactions,
        kaspaSigner,
        rpcClient,
      );
      // Register in KAT's Kurve registry + local backup so the deposit shows
      // in Activity. Fire-and-forget; registry chain ids are mainnet-only.
      if (isMainnet)
        void trackKurveBridge(
          {
            mechanism: "kas-kurve",
            direction: "l1-to-l2",
            originChainId: 0, // Kaspa L1 (KAT chain-id table)
            destChainId: kasplexMainnet.id,
            originTxHash: ids[ids.length - 1],
            sender: account.address,
            recipient: evmAddress,
            tokenSymbol: "KAS",
            tokenAddress: null,
            // What actually enters the vault (Kastle fee is a separate output).
            amount: formatUnits(entrySompi, 8),
          },
          Date.now(),
        );
      return;
    }
    if (transactions.length !== 1)
      throw new Error("IGRA bridge amount exceeds single-transaction limit");
    const mined = mineIgraEntry(
      transactions[0].serializeToSafeJSON(),
      payload,
      isMainnet,
    );
    const signed = await kaspaSigner.signTx(mined);
    signed.finalize();
    // Signatures are not part of the id; fail closed if that ever changes,
    // an entry without the prefix is never credited.
    if (signed.id !== mined.id) throw new Error("IGRA entry id changed");
    await rpcClient.submitTransaction({
      transaction: signed,
      allowOrphan: false,
    });
  };

  const bridgeL2 = async () => {
    if (!evmSigner || !evmAddress || !account || !evmFrom)
      throw new Error("Wallet not ready");
    const chain = evmChains[evmFrom];
    const client = createPublicClient({
      chain,
      transport: http(),
    }) as unknown as PublicClient;
    const value = parseEther(amount);
    let to: Hex;
    let data: Hex;
    if (direction === "kasplex-kas") {
      to = KASPLEX_BRIDGE_CONTRACT[net];
      data = encodeFunctionData({
        abi: KASPLEX_BRIDGE_ABI,
        functionName: "lockForBridge",
        args: [stringToHex(account.address)],
      });
    } else {
      // The exit gate reads mainnet contracts; never sign it on testnet.
      if (!isMainnet) throw new Error("Igra exit is mainnet-only");
      const addressError = validateKaspaPayoutAddress(account.address);
      if (addressError) throw new Error(addressError);
      let feeRate: bigint;
      try {
        feeRate = await client.readContract({
          address: KAT_IGRA_FEE_COLLECTOR_BRIDGE_ADDRESS,
          abi: FEE_COLLECTOR_BRIDGE_ABI,
          functionName: "feeRate",
        });
      } catch {
        throw new Error(EXIT_GATE_MESSAGES.unavailable);
      }
      const gate = evaluateExitGate(
        await readExitGateValues({
          client,
          bridgeAddress: IGRA_EXIT_BRIDGE_MAINNET,
          netWei: (value * (10_000n - feeRate)) / 10_000n,
          getVaultBalanceSompi: async () =>
            (
              await rpcClient!.getBalanceByAddress({
                address: IGRA_KAS_VAULT_MAINNET,
              })
            ).balance,
        }),
      );
      if (!gate.ok) throw new Error(gate.message);
      if (gate.notice) toast.info(gate.notice);
      to = KAT_IGRA_FEE_COLLECTOR_BRIDGE_ADDRESS;
      data = encodeFunctionData({
        abi: FEE_COLLECTOR_BRIDGE_ABI,
        functionName: "bridgeToL1",
        args: [account.address],
      });
    }
    const gas = await client.estimateGas({
      account: evmAddress,
      to,
      data,
      value,
    });
    const txId = await sendEvmTransaction({
      ethClient: client,
      signer: evmSigner,
      sender: evmAddress,
      to,
      valueInWei: value,
      gas: (gas * 12n) / 10n,
      chainId: chain.id,
      data,
    });
    // Kurve exit: same registry + local backup as the deposit above.
    if (direction === "kasplex-kas" && isMainnet)
      void trackKurveBridge(
        {
          mechanism: "kas-kurve",
          direction: "l2-to-l1",
          originChainId: chain.id,
          destChainId: 0, // Kaspa L1 (KAT chain-id table)
          originTxHash: txId,
          sender: evmAddress,
          recipient: account.address,
          tokenSymbol: "KAS",
          tokenAddress: null,
          amount: formatEther(value),
        },
        Date.now(),
      );
  };

  const onConfirm = async () => {
    const chainOf = (c: BridgeChain) =>
      c === "kaspa" ? ("l1" as const) : evmChains[c].id;
    const kastleFee = fees?.kastle ?? 0;
    const tracked = {
      from: chainOf(route.from),
      to: chainOf(route.to),
      sender: route.from === "kaspa" ? account?.address : evmAddress,
      value_native: amountNum,
      native_asset: fromSymbol,
      ...(kaspaPrice > 0 && { value_usd: amountNum * kaspaPrice }),
    };
    setSubmitting(true);
    setReport(undefined);
    toast.info(
      `Bridging ${fromSymbol} on ${CHAIN_LABEL[route.from]} to ${CHAIN_LABEL[route.to]}`,
    );
    try {
      await (route.from === "kaspa" ? bridgeL1() : bridgeL2());
      toast.success(BRIDGE_SUBMITTED_MESSAGE);
      emitBridgeCompleted({
        ...tracked,
        status: "success",
        ...(kastleFee > 0 && { fee_amount: kastleFee, fee_asset: fromSymbol }),
      });
      setAmount("");
    } catch (e) {
      console.error(e);
      toast.error(
        mapExitRevertToMessage(e) ??
          (e instanceof Error &&
          (Object.values(EXIT_GATE_MESSAGES) as string[]).includes(e.message)
            ? e.message
            : "Bridge failed. Please try again."),
      );
      emitBridgeCompleted({ ...tracked, status: "failed" });
      setReport(
        buildDiagnosticReport("bridge", e, () => ({
          direction,
          code: rpcErrorCode(e),
          extensionVersion: browser.runtime.getManifest().version,
          walletType: wallet?.type,
        })),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const sheetTokens: SheetToken[] = (
    ["kaspa", "kasplex", "igra"] as BridgeChain[]
  )
    // The "from" sheet only lists what can actually be spent.
    .filter((c) => (balanceOf(c) ?? 0) > 0)
    .map((c) => {
      const b = balanceOf(c);
      return {
        key: c,
        chain: c,
        symbol: BRIDGE_TOKEN_NAME[c],
        chainImage: chainImage(c),
        balance: b === undefined ? undefined : formatAmount(b, 8),
        disabled: bridgeDirectionsFrom(c, isMainnet).length === 0,
      };
    });
  // Reachable destinations from the current source, one per chain.
  const toTokens: SheetToken[] = [];
  for (const d of bridgeDirectionsFrom(route.from, isMainnet)) {
    const r = BRIDGE_ROUTES[d];
    if (toTokens.some((t) => t.chain === r.to)) continue;
    toTokens.push({
      key: d,
      chain: r.to,
      symbol: BRIDGE_TOKEN_NAME[r.to],
      chainImage: chainImage(r.to),
    });
  }
  const reverse = REVERSE[direction];
  const canFlip = bridgeDirectionsFrom(route.to, isMainnet).includes(reverse);
  const loadingQuote = direction === "igra-kas" && !exitParams;

  return (
    <div className="flex h-full flex-col">
      <div className="relative shrink-0 px-4 pt-4">
        <GeneralHeader
          title="Bridge"
          showClose={false}
          titleClassName="text-gray-200"
        />
        <ActivityHeaderButton type="bridge" />
      </div>
      <div className="no-scrollbar flex flex-1 flex-col gap-2 overflow-y-auto px-4">
        <div className="mb-4 flex items-center justify-between">
          <TokenPill
            symbol={fromSymbol}
            chainImage={chainImage(route.from)}
            onClick={() => {
              setSheetChain(route.from);
              setSheet("token");
            }}
          />
          <PairArrow />
          <TokenPill
            symbol={toSymbol}
            chainImage={chainImage(route.to)}
            onClick={() => {
              setSheetChain(route.to);
              setSheet("to");
            }}
          />
        </div>

        <AmountInput
          value={amount}
          onChange={setAmount}
          symbol={fromSymbol}
          chainImage={chainImage(route.from)}
          // Nothing typed, or no KAS price yet: no fiat line, never "$0".
          usd={
            amountNum * kaspaPrice > 0
              ? formatUsd(amountNum * kaspaPrice)
              : undefined
          }
          onFlip={() => {
            setDirection(reverse);
            setAmount("");
          }}
          flipDisabled={!canFlip}
        />

        {/* The network-fee error keeps the card: its Est. Fee row explains it. */}
        {amountNum > 0 &&
          (!error ||
            error === `Oh, you need ${fromSymbol} for the network fees`) && (
            <div className="shrink-0 overflow-hidden rounded-xl border border-daintree-700 bg-daintree-800">
              <QuoteRow label="Min Received" tooltip={TOOLTIPS.minReceived}>
                {received === undefined ? (
                  <Skeleton />
                ) : (
                  <span className="flex flex-col items-end">
                    ~ {formatAmount(Math.max(received, 0))} {toSymbol}
                    {/* No KAS price yet: no line, never "$0.00". */}
                    {kaspaPrice > 0 && (
                      <span className="text-xs text-daintree-400">
                        (≈ {formatUsd(Math.max(received, 0) * kaspaPrice)} USD)
                      </span>
                    )}
                  </span>
                )}
              </QuoteRow>
              <QuoteRow
                label="Provider"
                tooltip={TOOLTIPS.provider}
                onClick={() => setSheet("provider")}
              >
                <img
                  src={route.logo}
                  alt=""
                  className="size-[26px] rounded-full"
                />
                {route.provider}
              </QuoteRow>
              <QuoteRow
                label="Est. Fee"
                onClick={() => setSheet("fee")}
                noChevron
                infoOpensRow
              >
                {fees === undefined || networkFee === undefined ? (
                  <Skeleton />
                ) : (
                  `${formatAmount(fees.bridge + fees.kastle + networkFee)} ${fromSymbol}`
                )}
              </QuoteRow>
              <QuoteRow label="Est. Time" tooltip={TOOLTIPS.estTime}>
                {route.estTime}
              </QuoteRow>
              {(route.from === "kaspa" || direction === "igra-kas") && (
                <p className="flex items-center gap-2 border-t border-daintree-700 px-4 py-3 text-xs font-medium text-daintree-400">
                  <i className="hn hn-info-circle text-base" />
                  {route.from === "kaspa"
                    ? "Quote includes 0.2 $KAS + 0.75% Kastle Fee"
                    : "Quote includes 0.75% Kastle Fee"}
                </p>
              )}
            </div>
          )}

        {/* KRC-20 → KCC-20 migration runs on Kat Bridge, signed through window.kastle. */}
        {migrationUrl && (
          <button
            type="button"
            className="flex shrink-0 items-center justify-between gap-2 rounded-xl border border-daintree-700 bg-daintree-800 px-4 py-3 text-left text-sm"
            onClick={() => navigate("/migration-guide")}
          >
            <span className="flex min-w-0 flex-col">
              <span className="font-medium text-white">
                Migrate tokens to KCC-20
              </span>
              <span className="text-xs text-daintree-400">
                How to move on KAT Bridge
              </span>
            </span>
            <i className="hn hn-angle-right text-xs text-white" />
          </button>
        )}
      </div>
      <ConfirmButton
        error={error}
        report={report}
        balance={
          balance === undefined
            ? undefined
            : `${formatAmount(balance)} ${fromSymbol}`
        }
        onMax={
          balance !== undefined && networkFee !== undefined
            ? () => {
                let text: string;
                if (route.from === "kaspa") {
                  const max = Math.max(balance - networkFee, 0);
                  text = max.toFixed(8);
                } else {
                  // Exact wei, truncated (not rounded) so amount + fee <= balance.
                  // `balance` is a formatUnits string: exact for live and cached reads.
                  const raw = (
                    route.from === "kasplex" ? kasplexBalance : igraBalance
                  )?.balance;
                  let wei =
                    raw === undefined || evmFeeWei === undefined
                      ? 0n
                      : parseEther(String(raw)) - evmFeeWei;
                  if (direction === "igra-kas" && exitParams) {
                    const cap = computeMaxExitKas({
                      balanceKas: balance,
                      capHeadroomKas: null,
                      maxExitAmountKas: Number(formatEther(exitParams.maxExit)),
                      feeRateBps: Number(exitParams.feeRate),
                    });
                    const capWei = parseEther(cap.toFixed(18));
                    if (capWei < wei) wei = capWei;
                  }
                  const [whole, frac = ""] = formatEther(
                    wei > 0n ? wei : 0n,
                  ).split(".");
                  text = `${whole}.${frac.padEnd(8, "0").slice(0, 8)}`;
                }
                setAmount(text.replace(/\.?0+$/, "") || "0");
              }
            : undefined
        }
        disabled={
          !!error ||
          // `error` cannot judge the amount without a balance.
          balance === undefined ||
          amountNum <= 0 ||
          received === undefined ||
          loadingQuote ||
          networkFee === undefined
        }
        loading={submitting}
        onClick={onConfirm}
      />
      <BottomNav />
      <TermsGate kind="Bridge" />

      <TokenSheet
        open={sheet === "token"}
        onClose={() => setSheet(undefined)}
        chains={(["kaspa", "kasplex", "igra"] as BridgeChain[]).map((c) => ({
          key: c,
          label: CHAIN_LABEL[c],
          image: chainImage(c),
        }))}
        chain={sheetChain}
        onChain={(c) => setSheetChain(c as BridgeChain)}
        tokens={sheetTokens}
        onSelect={(t) => {
          const from = t.chain as BridgeChain;
          if (from !== route.from)
            setDirection(bridgeDirectionsFrom(from, isMainnet)[0]);
          setAmount("");
        }}
        recentKey="local:bridge_recent_tokens"
      />

      <TokenSheet
        open={sheet === "to"}
        onClose={() => setSheet(undefined)}
        chains={toTokens.map((t) => ({
          key: t.chain,
          label: CHAIN_LABEL[t.chain as BridgeChain],
          image: chainImage(t.chain as BridgeChain),
        }))}
        chain={sheetChain}
        onChain={(c) => setSheetChain(c as BridgeChain)}
        tokens={toTokens}
        onSelect={(t) => setDirection(t.key as BridgeDirection)}
        recentKey="local:bridge_recent_to_tokens"
      />

      <BottomSheet
        title="Select Provider"
        open={sheet === "provider"}
        onClose={() => setSheet(undefined)}
        tall
      >
        {bridgeDirectionsFrom(route.from, isMainnet)
          .filter((d) => BRIDGE_ROUTES[d].to === route.to)
          .map((d) => {
            const r = BRIDGE_ROUTES[d];
            return (
              <ProviderRow
                key={d}
                image={r.logo}
                name={r.provider}
                subtitle={`${BRIDGE_TOKEN_NAME[r.to]} on ${CHAIN_LABEL[r.to]} · ${r.estTime}`}
                selected={d === direction}
                onClick={() => {
                  setDirection(d);
                  setSheet(undefined);
                }}
              />
            );
          })}
      </BottomSheet>

      <BottomSheet
        title="Est. Fee"
        subtitle="The estimated total cost for this transaction"
        open={sheet === "fee"}
        onClose={() => setSheet(undefined)}
      >
        {[
          { label: "Bridge fees", value: fees?.bridge },
          { label: "Network fees", value: networkFee },
          {
            label: "Kastle fees",
            value: fees?.kastle,
            note:
              route.from === "kaspa"
                ? "Quote includes 0.2 $KAS + 0.75% Kastle Fee"
                : direction === "igra-kas"
                  ? "Quote includes 0.75% Kastle Fee"
                  : undefined,
          },
        ].map(({ label, value, note }) => (
          <div
            key={label}
            className="flex flex-col gap-1 rounded-lg px-3 py-2 text-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-semibold text-white">{label}</span>
              <span className="flex-none whitespace-nowrap text-white">
                {value === undefined
                  ? "-"
                  : `${formatAmount(value)} ${fromSymbol}`}
              </span>
            </div>
            {note && <span className="text-xs text-daintree-400">{note}</span>}
          </div>
        ))}
      </BottomSheet>
    </div>
  );
}
