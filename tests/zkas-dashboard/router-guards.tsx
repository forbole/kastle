// Stands in for SwapRoute and BridgeRoute. At build time vite.config.mjs
// replaces this module with those two components sliced verbatim out of
// entrypoints/popup/router.tsx (they are not exported, and the router module
// builds the whole popup on import), with Swap and Bridge as stub screens.
import type { ComponentType, ReactNode } from "react";

export declare const SwapRoute: ComponentType;
export declare const BridgeRoute: ComponentType<{ children?: ReactNode }>;
