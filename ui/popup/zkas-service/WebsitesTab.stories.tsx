import type { Meta, StoryObj } from "@storybook/react";
import WebsitesTab, { type HistoryAccess } from "./WebsitesTab";

interface Args {
  connectedWebsites: string[];
  disconnectError?: string;
  access?: Partial<HistoryAccess>;
  onDisconnect: (origin: string) => void;
  onRefresh: () => void;
  onRevoke: (origin: string, revision: string) => void;
}

// Made-up account and sites.
const account = {
  walletId: "wallet-00000000-fake",
  accountIndex: 0,
  address0: "zkas:qfakefakefakefakefakefakefakefakefakefakefakefake0000",
};
const records = [
  {
    origin: "https://chat.example.org",
    revision: "1",
    sourceStatus: "current",
    connectionStatus: "connected",
    daemonUrl: "https://wallet.zkas.info/daemon",
    indexUrl: "https://matjam.mooncake.space",
  },
];

const meta: Meta<Args> = {
  title: "Popup/ZKasService/WebsitesTab",
  parameters: { layout: "centered" },
  argTypes: {
    onDisconnect: { action: "disconnect" },
    onRefresh: { action: "refresh" },
    onRevoke: { action: "revoke" },
  },
  args: { connectedWebsites: ["https://app.example.org"] },
  render: ({ access, onRefresh, onRevoke, ...args }) => (
    <WebsitesTab
      {...args}
      historyAccess={{ account, records, onRefresh, onRevoke, ...access }}
    />
  ),
  decorators: [
    (Story) => (
      <div className="w-[375px] bg-icy-blue-950 p-4 font-sans text-white">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<Args>;

export const Default: Story = {};

export const Empty: Story = {
  args: { connectedWebsites: [], access: { records: [] } },
};

export const Loading: Story = {
  args: {
    access: { account: undefined, records: undefined, refreshing: true },
  },
};

export const DisconnectError: Story = {
  args: {
    disconnectError: "Unable to disconnect website",
  },
};
