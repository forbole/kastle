import { useNavigate } from "react-router-dom";
import { useSettings } from "@/hooks/useSettings";

/** The UTXO mode setting. Turning it on the first time opens its intro. */
export function useUtxoMode(): {
  /** false until the settings have loaded. */
  isOn: boolean;
  isLoading: boolean;
  /** Does nothing until then: the settings would drop the change. */
  setUtxoMode: (isOn: boolean) => Promise<void>;
} {
  const [settings, setSettings, isLoading] = useSettings();
  const navigate = useNavigate();
  return {
    isOn: settings?.utxoMode ?? false,
    isLoading,
    setUtxoMode: async (isOn) => {
      if (isLoading) return;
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
