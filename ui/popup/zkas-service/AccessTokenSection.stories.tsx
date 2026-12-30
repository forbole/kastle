import type { Meta, StoryObj } from "@storybook/react";
import AccessTokenSection from "./AccessTokenSection";

const meta: Meta<typeof AccessTokenSection> = {
  title: "Popup/ZKasService/AccessTokenSection",
  component: AccessTokenSection,
  parameters: { layout: "centered" },
  argTypes: {
    onSave: { action: "save" },
    onRefresh: { action: "refresh" },
    onClear: { action: "clear" },
  },
  args: { ready: true, tokens: [] },
  decorators: [
    (Story) => (
      <div className="w-[375px] bg-icy-blue-950 p-4 font-sans text-white">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof AccessTokenSection>;

export const Empty: Story = {};

export const ReadyToSave: Story = { args: { canSave: true } };

export const Saving: Story = { args: { busy: true, canSave: true } };

export const Saved: Story = {
  args: {
    notice:
      "Credential saved for authenticated requests to this origin. Connect the wallet to validate the service and share its viewing key.",
    tokens: [
      {
        origin: "https://zkas.example.org/daemon",
        revision: "1",
        sourceStatus: "current",
      },
      {
        origin:
          "https://a-very-long-self-hosted-service-name.example.org/wallet/daemon",
        revision: "2",
        sourceStatus: "stale",
      },
    ],
  },
};

export const LoadError: Story = {
  args: {
    tokens: null,
    error: "Could not load saved service credentials. Unlock and retry.",
  },
};

export const Locked: Story = { args: { ready: false, tokens: null } };

/** After Refresh: the list was reloaded and nothing changed. */
export const Refreshed: Story = { args: { tokens: [], refreshed: true } };
