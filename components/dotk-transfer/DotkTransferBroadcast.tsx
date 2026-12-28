import { useEffect } from "react";
import { captureException } from "@sentry/react";
import { useFormContext } from "react-hook-form";
import Header from "@/components/GeneralHeader.tsx";
import carriageImage from "@/assets/images/carriage.png";
import useRecentAddresses from "@/hooks/useRecentAddresses.ts";
import {
  areDotkWritesEnabled,
  DOTK_WRITES_FROZEN_MESSAGE,
  isDotkWritesFrozenError,
} from "@/lib/dotk/writes-gate";
import type {
  DotkTransferFormData,
  DotkTransferPlan,
} from "@/components/dotk-transfer/DotkTransfer.tsx";

interface DotkTransferBroadcastProps {
  planned: DotkTransferPlan;
  setOutTxs: (value: string[] | undefined) => void;
  onFail: (message?: string) => void;
  onSuccess: () => void;
}

export default function DotkTransferBroadcast({
  planned,
  setOutTxs,
  onFail,
  onSuccess,
}: DotkTransferBroadcastProps) {
  const calledOnce = useRef(false);
  const { addRecentAddress } = useRecentAddresses();
  const { watch } = useFormContext<DotkTransferFormData>();
  const { address, domain } = watch();

  const broadcastOperation = async () => {
    // The flag can flip after the plan was made.
    if (!areDotkWritesEnabled()) {
      onFail(DOTK_WRITES_FROZEN_MESSAGE);
      return;
    }

    try {
      // The plan already carries the recipient; the form address is only for
      // the recent-addresses list.
      const txId = await planned.registrar.submit(planned.plan);
      setOutTxs([txId]);
      onSuccess();
    } catch (e) {
      captureException(e);
      console.error(e);
      onFail(
        isDotkWritesFrozenError(e)
          ? DOTK_WRITES_FROZEN_MESSAGE
          : e instanceof Error
            ? e.message
            : undefined,
      );
      return;
    }

    // Best-effort: the transfer is already on-chain, so a failure here must
    // never surface as a failed transfer (and invite a re-send).
    if (address) {
      addRecentAddress({
        kaspaAddress: address,
        usedAt: new Date().getTime(),
        domain,
      }).catch((e) => {
        captureException(e);
        console.error(e);
      });
    }
  };

  // Once only: a second submit would re-sign and re-send the same covenant spend.
  useEffect(() => {
    if (calledOnce.current) return;
    calledOnce.current = true;

    broadcastOperation();
  }, []);

  return (
    <>
      <Header title="Transferring" showPrevious={false} showClose={false} />

      <div className="mt-10 flex h-full flex-col items-center gap-4">
        <img
          alt="castle"
          className="aspect-[686/240] w-full max-w-[343px] self-center"
          src={carriageImage}
        />
        <span className="text-xl font-semibold text-daintree-400">
          Transferring...
        </span>
      </div>
    </>
  );
}
