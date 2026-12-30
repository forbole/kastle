import React, { useId, useState } from "react";
import * as Sentry from "@sentry/react";
import Header from "@/components/GeneralHeader";
import { useSettings } from "@/hooks/useSettings";
import { sentryScrubHooks } from "@/lib/sentry-scrub.ts";
import { useNavigate } from "react-router-dom";
import { twMerge } from "tailwind-merge";
import { ZKAS_EXPERIMENTAL_KEY } from "@/lib/wallet-network";
import useStorageState from "@/hooks/useStorageState";
import {
  initialSettings,
  SETTINGS_KEY,
  type Settings,
} from "@/contexts/SettingsContext";
import { withSettingsLock } from "@/lib/settings-storage";
import useSwitchNetwork from "@/hooks/useSwitchNetwork";
import { hasConfiguredZKasDaemon } from "@/lib/zkas/setup";
import ZKasDaemonConsent from "@/components/zkas/ZKasDaemonConsent";
import { BottomSheet } from "@/components/swap-bridge/ui";
import toast from "@/components/Toast";

/**
 * Dev-only Sentry canary.
 *
 * ponytail: this drives its own Sentry client rather than the app's. The app's
 * client is `enabled: isProduction`, so in a dev build `captureException` emits
 * nothing at all — there would be nothing to look at. This one uses the real
 * `sentryScrubHooks` (the same object lib/instrument.ts spreads into
 * Sentry.init) with a fake DSN and a transport that prints the envelope instead
 * of sending it, so nothing leaves the machine. Whatever you see printed is
 * exactly what would have gone on the wire.
 *
 * `import.meta.env.DEV` is a build-time constant, so this whole block is absent
 * from `npm run build` output. Note that the repo's only other debug UI,
 * the "Experimental features" toggle below, is a *runtime* setting that does
 * ship in production — there was no existing build-time gate to match.
 */
async function emitCanaryEnvelope(kind: "canary" | "control") {
  // Well-known BIP-39 test vector plus a matching hex key and xprv — never a
  // real wallet's secret.
  const PHRASE =
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
  const HEX =
    "b7e151628aed2a6abf7158809cf4f3c762e7160f38b4da56a784d9045190cfef";
  const XPRV =
    "xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi";

  Sentry.init({
    ...sentryScrubHooks,
    dsn: "https://abc123@o0.ingest.sentry.io/0",
    enabled: true,
    transport: () => ({
      send: async (envelope: unknown) => {
        console.log(
          `[sentry-${kind}]`,
          JSON.stringify(
            envelope,
            (_key, value) => (value instanceof Error ? String(value) : value),
            2,
          ),
        );
        return {};
      },
      flush: async () => true,
    }),
  });

  Sentry.getGlobalScope().clearBreadcrumbs();
  Sentry.getIsolationScope().clearBreadcrumbs();
  Sentry.getCurrentScope().clearBreadcrumbs();

  if (kind === "canary") {
    Sentry.addBreadcrumb({
      category: "console",
      level: "log",
      message: `user pasted ${PHRASE}`,
      data: {
        arguments: [XPRV],
        // No separator at all before the hex. This is the case `\b` anchoring
        // used to miss: `\b` needs a non-word character on each side, and `y`
        // is a word character.
        noSeparator: `privkey${HEX}`,
        // Same shape for the extended key.
        noSeparatorExtended: `seed${XPRV}`,
      },
    });
    // `key=` — a real log line's shape. `=` is a non-word character, so this
    // one was always caught; it is here as the boundary control.
    Sentry.captureException(new Error(`import failed for key=${HEX}`), {
      extra: { mnemonic: PHRASE, nested: { xprv: XPRV } },
    });
  } else {
    Sentry.addBreadcrumb({
      category: "console",
      level: "log",
      message: "refreshing balances",
    });
    Sentry.captureException(
      new Error("Failed to fetch the Kaspa price: request timed out"),
      { extra: { url: "https://api.kaspa.org/info/price", status: 504 } },
    );
  }

  await Sentry.flush(2000);
  await Sentry.close(2000);
}

function FeatureToggle({
  title,
  description,
  checked,
  disabled = false,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (enabled: boolean) => void;
}) {
  const descriptionId = useId();
  return (
    <label
      className={twMerge(
        "flex cursor-pointer items-center justify-between gap-4 py-4",
        disabled && "cursor-default",
      )}
    >
      <span
        className={twMerge("flex flex-col gap-1", disabled && "opacity-50")}
      >
        <span className="text-base font-semibold">{title}</span>
        <span id={descriptionId} className="text-sm text-daintree-300">
          {description}
        </span>
      </span>
      <input
        aria-label={title}
        aria-describedby={descriptionId}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        type="checkbox"
        className="relative h-6 w-11 flex-none cursor-pointer rounded-full border-neutral-700 border-transparent bg-daintree-700 p-px text-transparent transition-colors duration-200 ease-in-out before:inline-block before:size-5 before:translate-x-0 before:transform before:rounded-full before:bg-white before:shadow before:ring-0 before:transition before:duration-200 before:ease-in-out checked:border-icy-blue-400 checked:bg-icy-blue-400 checked:bg-none checked:text-icy-blue-400 checked:before:translate-x-full checked:before:bg-white focus:ring-transparent focus:ring-offset-transparent focus:checked:border-transparent disabled:pointer-events-none disabled:opacity-50"
      />
    </label>
  );
}

export default function DevMode() {
  const navigate = useNavigate();
  const [settings, , isSettingsLoading] = useSettings();
  const [zkasEnabled, , isZKasGateLoading] = useStorageState<boolean | null>(
    ZKAS_EXPERIMENTAL_KEY,
    null,
  );
  const { switchZKasNetwork } = useSwitchNetwork();
  const [switchPromptOpen, setSwitchPromptOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [zkasConsentOpen, setZKasConsentOpen] = useState(false);

  // Every change lands on Kaspa: turning ZKas on does not switch the network,
  // and turning it off must leave it.
  const save = (preview: boolean, zkas: boolean) =>
    withSettingsLock(async () => {
      // A fresh install has no stored settings yet: the provider shows
      // initialSettings as a read fallback without writing them. This is
      // the fallback the provider hands updateSettingsLocked.
      const current =
        (await storage.getItem<Settings>(SETTINGS_KEY)) ?? initialSettings;
      // First, so turning Experimental on never shows ZKas on for a moment.
      await storage.setItem(ZKAS_EXPERIMENTAL_KEY, zkas);
      await storage.setItem(SETTINGS_KEY, {
        ...current,
        preview,
        activeChain: "kaspa",
      });
    });

  const loading = isSettingsLoading || isZKasGateLoading;
  const experimentalOn = settings?.preview === true;
  // Experimental features used to turn ZKas on with no choice stored. Show that
  // as on only once a daemon is set. A stored choice wins: it is on after the
  // terms are accepted, or after "Use my own service", which has no daemon yet.
  const zkasOn =
    experimentalOn && (zkasEnabled ?? hasConfiguredZKasDaemon(settings));

  // Turning on only asks: it is saved once the terms are accepted or the
  // person leaves for their own service, so backing out before that never
  // shows ZKas on.
  const updateZKas = (enabled: boolean) => {
    if (enabled) setSwitchPromptOpen(true);
    else void save(true, false);
  };

  // Backing out of either sheet leaves ZKas off, unless the switch was already
  // saved and only its address refresh failed.
  const cancelZKas = () => {
    setSwitchPromptOpen(false);
    setZKasConsentOpen(false);
    if (settings?.activeChain !== "zkas") void save(true, false);
  };

  // Same rule as picking ZKas Mainnet in Settings → Network: consent to the
  // hosted service on first use, switch straight away once a daemon is set.
  const switchNow = async () => {
    if (!hasConfiguredZKasDaemon(settings)) {
      setSwitchPromptOpen(false);
      setZKasConsentOpen(true);
      return;
    }
    setSwitching(true);
    try {
      // A daemon is set, so its terms were accepted before.
      await save(true, true);
      await switchZKasNetwork();
      navigate("/dashboard");
    } catch {
      toast.error("Network switch not finished. Please try again.");
      setSwitching(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-4 p-6">
      <Header
        title="Experimental features"
        className="pb-0"
        onClose={() => navigate("/dashboard")}
      />
      <p
        className="rounded-xl border border-[#7F1D1D] bg-[#381825] px-4 py-3 text-sm text-daintree-200"
        role="alert"
      >
        Experimental features will enable experimental features. Features that
        may not be completed nor stable. Only activate if you know what you are
        doing.
      </p>

      {/* Waits for the saved choices, or the toggles would animate to them. */}
      {!loading && (
        <div className="divide-y divide-white/10 rounded-xl border border-gray-700 bg-[#1E343D] px-4">
          <FeatureToggle
            title="Experimental features"
            description="Show features that are still being tested."
            checked={experimentalOn}
            onChange={(enabled) => void save(enabled, false)}
          />
          <FeatureToggle
            title="ZKas Mainnet"
            description="ZKAS is a separate coin from KAS and has real value."
            checked={zkasOn}
            disabled={!experimentalOn}
            onChange={updateZKas}
          />
        </div>
      )}

      <BottomSheet
        title="Try ZKas"
        open={switchPromptOpen}
        onClose={() => {
          if (!switching) cancelZKas();
        }}
      >
        <div className="flex flex-col gap-3 px-1 pb-4 text-sm text-daintree-200">
          <p>
            ZKas is a separate network from Kaspa. It has its own coin, ZKAS,
            and is made for more private payments.
          </p>
          <p>
            To use it, switch your wallet to ZKas Mainnet. Send and Receive on
            your home screen will then use ZKAS. Your KAS is still there, listed
            below ZKAS. You can switch back to Mainnet in Settings anytime.
          </p>
        </div>
        <div className="flex items-center gap-3 px-1">
          <button
            type="button"
            disabled={switching}
            className="rounded-lg px-5 py-3.5 text-[15px] font-semibold text-daintree-400 disabled:opacity-50"
            onClick={cancelZKas}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={switching}
            className="flex-1 rounded-full bg-icy-blue-400 px-4 py-3.5 text-[15px] font-semibold text-white disabled:bg-icy-blue-700/30 disabled:text-white/20"
            onClick={() => void switchNow()}
          >
            Switch now
          </button>
        </div>
      </BottomSheet>
      {zkasConsentOpen && (
        <ZKasDaemonConsent
          onAccept={() => void save(true, true)}
          onCancel={cancelZKas}
          // ZKas has to be on for its settings page to open. Nothing is
          // connected or shared yet: the page asks before it connects. If
          // the save fails, the sheet stays open.
          onUseOwnService={() =>
            void save(true, true).then(
              () => navigate("/zkas/settings"),
              () => undefined,
            )
          }
          onDone={() => navigate("/dashboard")}
        />
      )}

      {import.meta.env.DEV && (
        <div className="flex flex-col gap-2 rounded-xl border border-gray-700 bg-[#1E343D] p-5">
          <span className="font-semibold">
            Sentry scrubbing check (dev only)
          </span>
          <span className="text-sm text-daintree-200">
            Open the popup console. Each button prints the envelope that would
            have been sent. Nothing is sent anywhere.
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              className="rounded-lg border border-icy-blue-400 px-3 py-2 text-sm"
              onClick={() => emitCanaryEnvelope("canary")}
            >
              Trigger canary error
            </button>
            <button
              type="button"
              className="rounded-lg border border-gray-500 px-3 py-2 text-sm"
              onClick={() => emitCanaryEnvelope("control")}
            >
              Trigger control error
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
