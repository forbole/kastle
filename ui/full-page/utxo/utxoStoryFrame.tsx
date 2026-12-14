// Shared decorator for the full-tab story files (not a story file).
// The pages fill their parent; this frame supplies the column.
import type { Decorator } from "@storybook/react";

/**
 * Default: the 624px card centered on the canvas, as designed.
 * With `parameters.isWide`: a 1920px canvas where the card stretches.
 */
export const utxoFullTabFrame: Decorator = (Story, context) => {
  const isWide = Boolean(context.parameters.isWide);
  return (
    <div
      className={`min-h-screen bg-icy-blue-900 pt-10 font-sans ${
        isWide ? "w-[1920px] px-10" : ""
      }`}
    >
      <div className={isWide ? "w-full" : "mx-auto w-[624px]"}>
        <Story />
      </div>
    </div>
  );
};
