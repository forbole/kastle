import { useContext, useEffect, useState } from "react";
import { PostHogWrapperContext } from "@/contexts/PostHogWrapperProvider.tsx";
import { isProduction } from "@/lib/utils.ts";
import { standardLocalOptIn } from "@/lib/kcc20/local-opt-in";
import { kassealLocalOptIn } from "@/lib/kasseal/local-opt-in";
import { rocketConfigured } from "@/lib/kasparocket/config";
import { setDotkWritesEnabled } from "@/lib/dotk/writes-gate";

const SWAP_FLAG_KEY = "swap_enabled_extension";
const BRIDGE_FLAG_KEY = "bridge_enabled_extension";
const KCC20_FLAG_KEY = "kcc20_enabled_extension";
// Opt-in, dev builds included: KCC-20 standard rows read kascov, a third party.
const KCC20_STANDARD_FLAG_KEY = "kcc20_standard_enabled";
// Extension-only (mobile uses `activity_v2_enabled`). Opt-in, unlike the kill switches above.
const ACTIVITY_FLAG_KEY = "activity_enabled_extension";
// dotK reads (names list, name page, `.k` recipients). Kill switch like
// swap/bridge: switch off with active + 0% rollout, never "inactive".
const DOTK_READS_FLAG_KEY = "dotk_reads_enabled_extension";
// dotK writes (transfer). Fail-closed in every build, no dev override: only an
// exact boolean `true` opens them (see lib/dotk/writes-gate).
const DOTK_WRITES_FLAG_KEY = "dotk_writes_enabled_extension";
// Covenant spends against a third-party launchpad: default off in every build,
// like the KCC-20 standard rows. No UI reads it yet: the launchpad screens were
// removed, and Kasseal assets will come into the Swap UI later.
const KASSEAL_FLAG_KEY = "kasseal_enabled_extension";
// Shared with mobile. Opt-in in every build, and only with the proxy token
// built in: without it every KaspaRocket request is refused anyway.
const KASPAROCKET_FLAG_KEY = "kasparocket_swaps";
// Shared with mobile (same key on every platform). Opt-in, no dev override:
// the Bridge migrate row only shows on an explicit true.
const KCC20_MIGRATION_ROUTE_FLAG_KEY = "kcc20_migration_route";
// PostHog can fail to init (context stays undefined) or never deliver flags;
// neither is distinguishable from "still loading", so the wait is bounded.
const FLAGS_TIMEOUT_MS = 5_000;

type FlagValue = string | boolean | undefined;

/**
 * Kill switch: only an explicit `false` (boolean or string, any case) disables.
 * undefined (PostHog unloaded/unreachable, or the flag inactive — /decide v3
 * omits inactive flags) means enabled, so to switch a feature off keep the
 * flag active and roll it out to 0%.
 */
export function isFlagEnabled(value: FlagValue): boolean {
  if (typeof value === "string") return value.toLowerCase() !== "false";
  return value !== false;
}

export function useFeatureFlags() {
  const { postHog } = useContext(PostHogWrapperContext);
  const [flags, setFlags] = useState<Record<string, FlagValue>>({});
  const [flagsTimedOut, setFlagsTimedOut] = useState(false);

  useEffect(() => {
    if (!isProduction) return;
    const timer = setTimeout(() => setFlagsTimedOut(true), FLAGS_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!postHog) return;

    const updateFlags = () => {
      setDotkWritesEnabled(
        postHog.getFeatureFlags()?.[DOTK_WRITES_FLAG_KEY] === true,
      );
      setFlags({
        [SWAP_FLAG_KEY]: postHog.getFeatureFlags()?.[SWAP_FLAG_KEY],
        [BRIDGE_FLAG_KEY]: postHog.getFeatureFlags()?.[BRIDGE_FLAG_KEY],
        [DOTK_READS_FLAG_KEY]: postHog.getFeatureFlags()?.[DOTK_READS_FLAG_KEY],
        [DOTK_WRITES_FLAG_KEY]:
          postHog.getFeatureFlags()?.[DOTK_WRITES_FLAG_KEY],
        // undefined = flags not fetched yet; a loaded map without the key = off.
        [KCC20_FLAG_KEY]:
          postHog.getFeatureFlags()?.[KCC20_FLAG_KEY] ??
          (postHog.getFeatureFlags() ? false : undefined),
        [KCC20_STANDARD_FLAG_KEY]:
          postHog.getFeatureFlags()?.[KCC20_STANDARD_FLAG_KEY] ??
          (postHog.getFeatureFlags() ? false : undefined),
        [ACTIVITY_FLAG_KEY]:
          postHog.getFeatureFlags()?.[ACTIVITY_FLAG_KEY] ??
          (postHog.getFeatureFlags() ? false : undefined),
        [KASSEAL_FLAG_KEY]:
          postHog.getFeatureFlags()?.[KASSEAL_FLAG_KEY] ??
          (postHog.getFeatureFlags() ? false : undefined),
        [KASPAROCKET_FLAG_KEY]:
          postHog.getFeatureFlags()?.[KASPAROCKET_FLAG_KEY],
        [KCC20_MIGRATION_ROUTE_FLAG_KEY]:
          postHog.getFeatureFlags()?.[KCC20_MIGRATION_ROUTE_FLAG_KEY],
      });
    };

    updateFlags();
    return postHog.onFeatureFlags(updateFlags);
  }, [postHog]);

  return {
    isSwapEnabled: isFlagEnabled(flags[SWAP_FLAG_KEY]),
    isBridgeEnabled: isFlagEnabled(flags[BRIDGE_FLAG_KEY]),
    isDotkReadsEnabled: isFlagEnabled(flags[DOTK_READS_FLAG_KEY]),
    // Opt-in in every build: missing, not loaded or non-true means frozen.
    isDotkWritesEnabled: flags[DOTK_WRITES_FLAG_KEY] === true,
    // Covenant spends fail closed: only an explicit `true` enables in production.
    isKcc20Enabled: !isProduction || flags[KCC20_FLAG_KEY] === true,
    // Same bounded wait as Activity: after FLAGS_TIMEOUT_MS KCC-20 fails closed.
    isKcc20Loading:
      isProduction && flags[KCC20_FLAG_KEY] === undefined && !flagsTimedOut,
    // Default off: only an explicit `true` enables, in every build.
    isKcc20StandardEnabled:
      flags[KCC20_STANDARD_FLAG_KEY] === true ||
      // Local builds can opt in without touching the PostHog flag.
      (!isProduction && standardLocalOptIn()),
    // Only an explicit `true` enables; dev builds force it on (mobile: __DEV__).
    isActivityEnabled: !isProduction || flags[ACTIVITY_FLAG_KEY] === true,
    // Deciding before PostHog's flags arrive would bounce a flagged-on user,
    // but only for FLAGS_TIMEOUT_MS: after that Activity fails closed (off).
    isActivityLoading:
      isProduction && flags[ACTIVITY_FLAG_KEY] === undefined && !flagsTimedOut,
    // Only an explicit `true` enables, in every build; local builds can opt in.
    isKassealEnabled:
      flags[KASSEAL_FLAG_KEY] === true ||
      (!isProduction && kassealLocalOptIn()),
    // Same bounded wait as KCC-20.
    isKassealLoading:
      isProduction && flags[KASSEAL_FLAG_KEY] === undefined && !flagsTimedOut,
    // Only an explicit `true` enables, in every build, and only with a token.
    isKaspaRocketEnabled:
      flags[KASPAROCKET_FLAG_KEY] === true && rocketConfigured(),
    // Opt-in in every build: missing, not loaded or non-true means hidden.
    kcc20MigrationRoute: flags[KCC20_MIGRATION_ROUTE_FLAG_KEY] === true,
  };
}
