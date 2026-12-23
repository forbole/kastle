import { useNavigate } from "react-router-dom";
import { useSettings } from "@/hooks/useSettings";

/** The UTXO mode setting. Turning it on the first time opens its intro. */
export function useUtxoMode(): {
  isOn: boolean;
  setUtxoMode: (isOn: boolean) => Promise<void>;
} {
  const [settings, setSettings] = useSettings();
  const navigate = useNavigate();
  return {
    isOn: settings?.utxoMode ?? false,
    setUtxoMode: async (isOn) => {
      const isFirstTime = isOn && !settings?.utxoModeIntroSeen;
      await setSettings((prev) => ({
        ...prev,
        utxoMode: isOn,
        ...(isFirstTime && { utxoModeIntroSeen: true }),
      }));
      if (isFirstTime) navigate("/utxo-mode-intro");
    },
  };
}
