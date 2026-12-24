import Header from "@/components/GeneralHeader";
import { Erc721TransferFormData } from "@/components/screens/Erc721Transfer";
import { useNavigate } from "react-router-dom";
import { useFormContext } from "react-hook-form";
import { Address, formatEther, Hex } from "viem";
import useEvmAddress from "@/hooks/evm/useEvmAddress";
import { encodeFunctionData, erc721Abi, isAddress } from "viem";
import useFeeEstimate from "@/hooks/evm/useFeeEstimate";
import signImage from "@/assets/images/sign.png";
import useErc721Info from "@/hooks/evm/useErc721Info";
import { formatUsdAmount, formatToken, textEllipsis } from "@/lib/utils";
import useCurrencyValue from "@/hooks/useCurrencyValue";
import useKaspaPrice from "@/hooks/useKaspaPrice";
import { useState } from "react";
import { ALL_SUPPORTED_EVM_L2_CHAINS } from "@/lib/layer2";
import { createPublicClient, http, hexToNumber } from "viem";
import useEvmHotWalletSigner from "@/hooks/wallet/useEvmHotWalletSigner";
import useEvmKasBalance from "@/hooks/evm/useEvmKasBalance";
import { sendEvmTransaction } from "@/lib/ethereum/transaction";

type Erc721TransferHotWalletConfirmProps = {
  chainId: Hex;
  contractAddress: Address;
  tokenId: string;
  setOutTxs: (txs: string[]) => void;
  onNext: () => void;
  onBack: () => void;
  onFail: () => void;
};

export default function Erc721TransferHotWalletConfirm({
  chainId,
  contractAddress,
  tokenId,
  setOutTxs,
  onNext,
  onBack,
  onFail,
}: Erc721TransferHotWalletConfirmProps) {
  const navigate = useNavigate();
  const sender = useEvmAddress();
  const signer = useEvmHotWalletSigner();
  const [isSigning, setIsSigning] = useState(false);
  const { data: balanceData } = useEvmKasBalance(chainId);

  const onClose = () => {
    navigate("/dashboard");
  };
  const { watch } = useFormContext<Erc721TransferFormData>();
  const { address } = watch();
  const { data } = useErc721Info(chainId, contractAddress, tokenId);
  const payload =
    address && isAddress(address ?? "") && sender
      ? {
          account: sender,
          to: contractAddress,
          data: encodeFunctionData({
            abi: erc721Abi,
            functionName: "safeTransferFrom",
            args: [sender, address as Address, BigInt(tokenId)],
          }),
        }
      : undefined;

  const { data: estimatedFee, error: estimatedFeeError } = useFeeEstimate(
    chainId,
    payload,
  );
  const feeInKas = formatToken(parseFloat(formatEther(estimatedFee ?? 0n)));
  const kaspaPrice = useKaspaPrice().kaspaPrice;
  const { amount: feesCurrency, code: feesCurrencyCode } = useCurrencyValue(
    estimatedFee ? parseFloat(feeInKas) * kaspaPrice : 0,
  );

  const selectedChain = ALL_SUPPORTED_EVM_L2_CHAINS.find(
    (chain) => chain.id === hexToNumber(chainId),
  );

  const ethClient = createPublicClient({
    chain: selectedChain,
    transport: http(),
  });
  const onConfirm = async () => {
    if (
      isSigning ||
      !payload ||
      !sender ||
      !signer ||
      estimatedFee === undefined ||
      balanceData === undefined
    )
      return;
    setIsSigning(true);

    try {
      const gas = await ethClient.estimateGas({
        account: sender,
        to: payload.to,
        data: payload.data,
      });

      const txId = await sendEvmTransaction({
        ethClient,
        signer,
        sender,
        to: payload.to,
        gas,
        chainId,
        data: payload.data,
      });

      setOutTxs([txId]);
      onNext();
    } catch (error) {
      onFail();
    } finally {
      setIsSigning(false);
    }
  };

  const showName = textEllipsis(data?.metadata?.name ?? "Empty Name");
  const isInsufficientFunds =
    estimatedFee !== undefined &&
    balanceData !== undefined &&
    (balanceData.rawBalance < estimatedFee || balanceData.rawBalance === 0n);

  return (
    <>
      <Header title="Confirm" onClose={onClose} onBack={onBack} />

      <div className="flex h-full flex-col gap-2">
        <img
          alt="castle"
          className="aspect-[686/240] w-full max-w-[343px] self-center"
          src={signImage}
        />

        {/* Recipient */}
        <div className="flex flex-col gap-2 rounded-lg border border-daintree-700 bg-daintree-800 p-4">
          <div className="flex gap-1 text-base font-medium">
            <span>Transfer</span>
            <span className="text-icy-blue-400">{showName}</span>
            <span>from</span>
          </div>
          <span className="break-all text-xs text-daintree-400">{sender}</span>
        </div>
        <div className="flex flex-col gap-2 rounded-lg border border-daintree-700 bg-daintree-800 p-4">
          <span className="text-base font-medium">To</span>
          <span className="break-all text-xs text-daintree-400">{address}</span>
        </div>
        <div className="flex justify-between gap-2 rounded-lg border border-daintree-700 bg-daintree-800 p-4">
          <span className="text-base font-medium">Fee</span>
          <div className="flex flex-col items-end break-all">
            <span className="text-base font-medium text-white">
              {feeInKas} KAS
            </span>
            <span className="text-xs text-daintree-400">
              {formatUsdAmount(feesCurrency, feesCurrencyCode)}
            </span>
          </div>
        </div>

        <div className="mt-auto">
          {isInsufficientFunds && (
            <div className="text-center text-sm text-red-500">
              Insufficient funds to cover transaction fee.
            </div>
          )}
          {estimatedFeeError && (
            <div className="text-center text-sm text-red-500">
              Failed to simulate transaction and estimate fee. Please try again.
            </div>
          )}
        </div>
        <button
          onClick={onConfirm}
          className="mt-auto flex w-full items-center justify-center gap-2 rounded-full bg-icy-blue-400 py-4 text-base font-medium text-white transition-colors hover:bg-icy-blue-600 disabled:cursor-not-allowed disabled:bg-icy-blue-800"
          // Either undefined means the funds check above did not run: the
          // estimate is still in flight, or the balance was never read.
          disabled={
            isSigning ||
            isInsufficientFunds ||
            !!estimatedFeeError ||
            estimatedFee === undefined ||
            balanceData === undefined
          }
        >
          Confirm
        </button>
      </div>
    </>
  );
}
