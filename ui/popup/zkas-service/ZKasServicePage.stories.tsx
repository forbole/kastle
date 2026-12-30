import { useCallback, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import HostedDaemonTerms from "@/components/zkas/HostedDaemonTerms";
import AccessTokenSection, { type SavedToken } from "./AccessTokenSection";
import type { HistoryAccess, HistoryAccessRecord } from "./WebsitesTab";
import ZKasServicePage, { type ZKasServiceView } from "./ZKasServicePage";

const HOSTED_URL = "https://wallet.zkas.info/daemon";
const OWN_URL = "https://zkas.example.org/daemon";
const INDEX_URL = "https://matjam.mooncake.space";

// Made-up account, sites and services.
const account = {
  walletId: "wallet-00000000-fake",
  accountIndex: 0,
  address0: "zkas:qfakefakefakefakefakefakefakefakefakefakefakefake0000",
};
const record = (
  origin: string,
  sourceStatus: string,
  connectionStatus: string,
): HistoryAccessRecord => ({
  origin,
  revision: origin,
  sourceStatus,
  connectionStatus,
  daemonUrl: HOSTED_URL,
  indexUrl: INDEX_URL,
});
const allRecords = [
  record("https://chat.example.org", "current", "connected"),
  record("https://forum.example.org", "stale", "disconnected"),
  record("https://notes.example.org", "unconfigured", "disconnected"),
];
const savedTokens: SavedToken[] = [
  { origin: OWN_URL, revision: "1", sourceStatus: "current" },
  {
    origin: "https://old.example.org/daemon",
    revision: "2",
    sourceStatus: "stale",
  },
  {
    origin: "http://localhost:8080",
    revision: "3",
    sourceStatus: "unconfigured",
  },
];

const eightTokens: SavedToken[] = Array.from({ length: 8 }, (_, i) => ({
  origin: `https://zkas-${i + 1}.example.org/daemon`,
  revision: `${i + 1}`,
  sourceStatus: i === 0 ? "current" : "stale",
}));
const TOKEN_FORMAT = /^[0-9a-f]{64}$/;
const savedNotice =
  "Credential saved for authenticated requests to this origin. Connect the wallet to validate the service and share its viewing key.";

interface TemplateProps {
  initialView?: ZKasServiceView;
  initialUrl?: string;
  initialIndexUrl?: string;
  error?: string;
  connecting?: boolean;
  connectDisabled?: boolean;
  websites?: string[];
  history?: Partial<HistoryAccess>;
  tokens?: SavedToken[] | null;
  tokenError?: string;
  tokenNotice?: string;
  /** Prefills the token field, as if the user had typed it. */
  typedToken?: string;
  locked?: boolean;
  onBack?: () => void;
  onClose?: () => void;
  onConnect?: () => void;
  onDisconnect?: (origin: string) => void;
  onRevoke?: (origin: string, revision: string) => void;
  onRefreshAccess?: () => void;
  onSaveToken?: () => void;
  onRefreshTokens?: () => void;
  onClearToken?: (token: SavedToken) => void;
}

const noop = () => {};

function Template({
  initialView = "service",
  initialUrl = HOSTED_URL,
  initialIndexUrl = INDEX_URL,
  error,
  connecting,
  connectDisabled,
  websites = ["https://app.example.org"],
  history,
  tokens = [],
  tokenError,
  tokenNotice,
  typedToken,
  locked = false,
  onBack = noop,
  onClose = noop,
  onConnect = noop,
  onDisconnect = noop,
  onRevoke = noop,
  onRefreshAccess = noop,
  onSaveToken,
  onRefreshTokens,
  onClearToken,
}: TemplateProps) {
  const [view, setView] = useState(initialView);
  const [url, setUrl] = useState(initialUrl);
  const [indexUrl, setIndexUrl] = useState(initialIndexUrl);
  const [canSave, setCanSave] = useState(TOKEN_FORMAT.test(typedToken ?? ""));
  const tokenInput = useCallback(
    (input: HTMLInputElement | null) => {
      if (input && typedToken) input.value = typedToken;
    },
    [typedToken],
  );

  return (
    <ZKasServicePage
      view={view}
      onViewChange={(next) => {
        // Like the real section, the token field starts empty on each visit.
        setCanSave(false);
        setView(next);
      }}
      onBack={onBack}
      onClose={onClose}
      networkName="mainnet"
      hosted={url === HOSTED_URL}
      hostedUrl={HOSTED_URL}
      hostedTerms={<HostedDaemonTerms />}
      onSelectHosted={() => setUrl(HOSTED_URL)}
      onSelectOwn={() => {
        if (url === HOSTED_URL) setUrl("");
        setView("advanced");
      }}
      serviceUrl={url}
      onServiceUrlChange={setUrl}
      indexUrl={indexUrl}
      onIndexUrlChange={setIndexUrl}
      accessToken={
        <AccessTokenSection
          inputRef={tokenInput}
          ready={!locked}
          tokens={locked ? null : tokens}
          canSave={canSave}
          onTokenChange={(token) => setCanSave(TOKEN_FORMAT.test(token))}
          error={tokenError}
          notice={tokenNotice}
          onSave={onSaveToken}
          onRefresh={onRefreshTokens}
          onClear={onClearToken}
        />
      }
      error={error}
      connecting={connecting}
      connectDisabled={connectDisabled}
      onConnect={onConnect}
      connectedWebsites={websites}
      onDisconnect={onDisconnect}
      historyAccess={{
        account,
        records: allRecords,
        onRefresh: onRefreshAccess,
        onRevoke,
        ...history,
      }}
    />
  );
}

const meta: Meta<typeof Template> = {
  title: "Popup/ZKasService/Screens/ZKasServicePage",
  component: Template,
  parameters: { layout: "centered" },
  argTypes: {
    onBack: { action: "back" },
    onClose: { action: "close" },
    onConnect: { action: "connect" },
    onDisconnect: { action: "disconnect" },
    onRevoke: { action: "revoke" },
    onRefreshAccess: { action: "refresh access list" },
    onSaveToken: { action: "save token" },
    onRefreshTokens: { action: "refresh tokens" },
    onClearToken: { action: "clear token" },
  },
  decorators: [
    (Story) => (
      <div className="relative h-[600px] w-[375px] overflow-hidden bg-icy-blue-950 font-sans text-white">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof Template>;

export const Hosted: Story = {};

export const OwnService: Story = { args: { initialUrl: OWN_URL } };

export const OwnServiceWithoutUrl: Story = {
  args: { initialUrl: "", error: "Invalid configured history origin" },
};

export const Connecting: Story = { args: { connecting: true } };

export const ConnectError: Story = {
  args: { error: "Service and history index access was not granted" },
};

export const ConnectUnavailable: Story = { args: { connectDisabled: true } };

export const Advanced: Story = {
  args: { initialView: "advanced", initialUrl: OWN_URL },
};

/** Opened from "Advanced settings": the hosted service stays selected. */
export const AdvancedHosted: Story = { args: { initialView: "advanced" } };

export const AdvancedEmptyFields: Story = {
  args: { initialView: "advanced", initialUrl: "", initialIndexUrl: "" },
};

export const AdvancedConnectError: Story = {
  args: {
    initialView: "advanced",
    initialUrl: OWN_URL,
    error: "Service and history index access was not granted",
  },
};

export const AdvancedConnecting: Story = {
  args: { initialView: "advanced", initialUrl: OWN_URL, connecting: true },
};

export const AccessToken: Story = {
  args: { initialView: "advanced", initialUrl: OWN_URL },
};

export const AccessTokenReadyToSave: Story = {
  args: {
    initialView: "advanced",
    initialUrl: OWN_URL,
    typedToken: "a".repeat(64),
  },
};

export const AccessTokenSaved: Story = {
  args: {
    initialView: "advanced",
    initialUrl: OWN_URL,
    tokens: savedTokens,
    tokenNotice: savedNotice,
  },
};

export const AccessTokenNoServiceUrl: Story = {
  args: { initialView: "advanced", initialUrl: "" },
};

export const AccessTokenEightSaved: Story = {
  args: { initialView: "advanced", initialUrl: OWN_URL, tokens: eightTokens },
};

export const AccessTokenError: Story = {
  args: {
    initialView: "advanced",
    initialUrl: OWN_URL,
    tokens: null,
    tokenError:
      "Could not confirm the credential save. Refresh saved credentials before retrying.",
  },
};

export const AccessTokenLocked: Story = {
  args: { initialView: "advanced", initialUrl: OWN_URL, locked: true },
};

export const Websites: Story = { args: { initialView: "websites" } };

export const WebsitesEmpty: Story = {
  args: { initialView: "websites", websites: [], history: { records: [] } },
};

export const WebsitesRevoking: Story = {
  args: {
    initialView: "websites",
    history: { revokingOrigin: allRecords[0].origin, refreshing: true },
  },
};

export const WebsitesErrors: Story = {
  args: {
    initialView: "websites",
    error: "Unable to disconnect website",
    history: { error: "Unable to revoke history access" },
  },
};

const longUrl =
  "https://a-very-long-self-hosted-service-name.internal.example.org/wallet/services/zkas/daemon";

export const LongText: Story = {
  args: {
    initialUrl: longUrl,
    initialIndexUrl: "https://a-very-long-history-index-name.example.org",
    error: `Selected ZKas account changed. Review and retry. ${"The service returned a long message. ".repeat(6)}`,
  },
};

export const LongTextWebsites: Story = {
  args: {
    initialView: "websites",
    websites: ["https://a-very-long-website-name.applications.example.org"],
    history: {
      records: [
        {
          ...record(
            "https://another-very-long-website-name.example.org",
            "unconfigured",
            "disconnected",
          ),
          daemonUrl: longUrl,
        },
      ],
    },
  },
};
