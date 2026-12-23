import { useNavigate } from "react-router-dom";
import ReceiveAddress from "@/components/screens/receive-addresses/ReceiveAddress";
import Header from "@/components/GeneralHeader";
import zkasIcon from "@/assets/images/network-logos/zkas.svg";
import useSelectedZKasAddress from "@/hooks/useSelectedZKasAddress";

export default function ZKasReceive() {
  const navigate = useNavigate();
  const { account, loading, error } = useSelectedZKasAddress();
  if (!account) {
    // The classic receive page's frame and header, with the reason in place
    // of the address card.
    return (
      <div className="flex h-full flex-col justify-between p-6">
        <div>
          <Header title="Receive" onClose={() => navigate("/dashboard")} />
          <p
            role="status"
            className="py-8 text-center text-sm text-daintree-400"
          >
            {error ||
              (loading
                ? "Loading address…"
                : "Enable Experimental features and select a supported wallet account.")}
          </p>
        </div>
      </div>
    );
  }
  return (
    <ReceiveAddress
      address={account.address}
      chainName="ZKas Mainnet"
      iconUrl={zkasIcon}
    />
  );
}
