// Shared decorator for the full-tab story files (not a story file).
// The pages fill their parent; this frame supplies the 624px column.
import type { Decorator } from "@storybook/react";

/** The 624px card centered on the canvas, as designed. */
export const utxoFullTabFrame: Decorator = (Story) => (
  <div className="min-h-screen bg-icy-blue-900 pt-10 font-sans">
    <div className="mx-auto w-[624px]">
      <Story />
    </div>
  </div>
);
