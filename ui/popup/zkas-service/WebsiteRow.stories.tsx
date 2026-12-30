import type { Meta, StoryObj } from "@storybook/react";
import WebsiteRow from "./WebsiteRow";

const meta: Meta<typeof WebsiteRow> = {
  title: "Popup/ZKasService/WebsiteRow",
  component: WebsiteRow,
  parameters: { layout: "centered" },
  argTypes: { onAction: { action: "action" } },
  args: {
    origin: "https://app.example.org",
    actionLabel: "Disconnect",
    actionName: "Disconnect https://app.example.org",
  },
  decorators: [
    (Story) => (
      <div className="w-[375px] bg-icy-blue-950 p-4 font-sans text-white">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof WebsiteRow>;

export const Default: Story = {};

export const Disabled: Story = {
  args: {
    actionLabel: "Revoking…",
    actionName: "Revoking… https://app.example.org",
    disabled: true,
  },
};

export const LongOrigin: Story = {
  args: {
    origin: "https://a-very-long-website-name.applications.example.org",
    actionLabel: "Revoke",
    actionName:
      "Revoke history access for https://a-very-long-website-name.applications.example.org",
  },
};
