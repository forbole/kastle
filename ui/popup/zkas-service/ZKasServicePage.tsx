import { ChevronDown, ChevronUp } from "lucide-react";
import { useState, type ReactNode } from "react";
// Relative imports in this folder on purpose: the settings specs stub every
// "@/" import of the screen that renders it.
import ActionSheet from "../../general/ActionSheet";
import Button from "../../general/Button";
import PageHeader from "../../general/PageHeader";
import SegmentedControl from "../../general/SegmentedControl";
import NodeListItem from "../custom-rpc/NodeListItem";
import TextField, { InSheetContext } from "./TextField";
import WebsitesTab, { type HistoryAccess } from "./WebsitesTab";

/** "advanced" is the service tab with the sheet open over it. */
export type ZKasServiceView = "service" | "websites" | "advanced";

export interface ZKasServicePageProps {
  view: ZKasServiceView;
  onViewChange: (view: ZKasServiceView) => void;
  /** Leaves the page. */
  onBack: () => void;
  onClose: () => void;

  /** Completes "before using ZKas …", e.g. "mainnet". */
  networkName: string;
  hosted: boolean;
  hostedUrl: string;
  /** The hosted service's terms, shown while it is selected. */
  hostedTerms: ReactNode;
  onSelectHosted: () => void;
  onSelectOwn: () => void;

  serviceUrl: string;
  onServiceUrlChange: (value: string) => void;
  indexUrl: string;
  onIndexUrlChange: (value: string) => void;
  /** AccessTokenSection, wired by the caller. */
  accessToken: ReactNode;

  /** Connect error on the service views, disconnect error on Websites. */
  error?: string;
  connecting?: boolean;
  connectDisabled?: boolean;
  /** Runs in the click itself: the browser's permission prompt needs it. */
  onConnect: () => void;

  connectedWebsites: string[];
  onDisconnect: (origin: string) => void;
  historyAccess: HistoryAccess;
}

const OWN_SERVICE_HINT = "Enter its URL in Advanced settings";

export default function ZKasServicePage({
  view,
  onViewChange,
  onBack,
  onClose,
  networkName,
  hosted,
  hostedUrl,
  hostedTerms,
  onSelectHosted,
  onSelectOwn,
  serviceUrl,
  onServiceUrlChange,
  indexUrl,
  onIndexUrlChange,
  accessToken,
  error,
  connecting = false,
  connectDisabled = false,
  onConnect,
  connectedWebsites,
  onDisconnect,
  historyAccess,
}: ZKasServicePageProps) {
  const tab = view === "websites" ? "websites" : "service";
  const sheetOpen = view === "advanced";
  const closeSheet = () => onViewChange("service");

  // A connect error describes the choice it was raised for. Once the option
  // or either URL changes, it is stale and stays hidden, even if the old
  // values come back; the container clears it only on the next press.
  const inputs = `${hosted}|${serviceUrl}|${indexUrl}`;
  const [raised, setRaised] = useState({ error, inputs, stale: false });
  if (raised.error !== error) setRaised({ error, inputs, stale: false });
  else if (!raised.stale && raised.inputs !== inputs)
    setRaised({ ...raised, stale: true });
  const connectError = error && !raised.stale ? error : undefined;

  const [termsOpen, setTermsOpen] = useState(false);

  return (
    <div className="relative flex h-full flex-col bg-icy-blue-950 font-sans text-white">
      {/* Inert under a sheet: the backdrop stops the mouse, this stops the
          keyboard and screen readers. */}
      <div
        className="flex min-h-0 flex-1 flex-col"
        aria-hidden={sheetOpen || undefined}
        {...(sheetOpen ? { inert: "" } : {})}
      >
        <PageHeader
          title="ZKas wallet service"
          onBack={onBack}
          showClose
          onClose={onClose}
        />
        <div className="px-4 pb-3">
          <SegmentedControl
            options={[
              { label: "Service", value: "service" as const },
              { label: "Websites", value: "websites" as const },
            ]}
            value={tab}
            onChange={onViewChange}
            disabled={connecting}
          />
        </div>
        {/* Keyed by tab: each tab opens at its top. Not a flex column: one
          taller than the popup would squash its fixed-height rows. */}
        <div
          key={tab}
          className="thin-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-6"
        >
          {tab === "service" && (
            <>
              <p className="text-sm text-daintree-300">
                Add a wallet service before using ZKas {networkName}.
              </p>
              <section aria-label="Wallet service" className="mt-5">
                <h2 className="text-base font-semibold text-white">
                  Wallet service
                </h2>
                <div className="mt-3 flex flex-col gap-3">
                  <div>
                    <NodeListItem
                      card
                      name="Hosted by wallet.zkas.info"
                      url={hostedUrl}
                      isDefault
                      selected={hosted}
                      onSelect={connecting ? undefined : onSelectHosted}
                    />
                    {/* The terms belong to this option, so they sit under its
                        card, folded until asked for. */}
                    {hosted && (
                      <div className="mt-2 px-4">
                        <h3>
                          <button
                            type="button"
                            aria-expanded={termsOpen}
                            onClick={() => setTermsOpen((open) => !open)}
                            className="flex w-full items-center justify-between gap-2 py-2 text-left text-sm font-semibold text-daintree-400 hover:text-white"
                          >
                            Hosted service terms
                            {termsOpen ? (
                              <ChevronUp size={16} aria-hidden="true" />
                            ) : (
                              <ChevronDown size={16} aria-hidden="true" />
                            )}
                          </button>
                        </h3>
                        {termsOpen && <div className="mt-2">{hostedTerms}</div>}
                      </div>
                    )}
                  </div>
                  <NodeListItem
                    card
                    name="Your own service"
                    url={
                      hosted ? OWN_SERVICE_HINT : serviceUrl || OWN_SERVICE_HINT
                    }
                    selected={!hosted}
                    opensView
                    onSelect={connecting ? undefined : onSelectOwn}
                  />
                </div>
              </section>
              {/* Both options stay together so they can be compared; what is
                shared and the terms follow them. */}
              <p className="mt-5 text-sm text-daintree-300">
                Kastle automatically sends the selected wallet’s full viewing
                key and scan birthday so the service can view its address
                history and balance, monitor shielded notes, and prepare proofs.
                Kastle keeps the spending key and signs payments locally.
              </p>
              {/* Read-only: no fill and no hover, so it does not read as one more
                row to press beside the options. */}
              <div className="mb-4 mt-6 space-y-3 rounded-xl border border-daintree-700 px-4 py-3 text-sm">
                <p className="break-all">
                  <span className="block text-daintree-400">
                    Wallet service:{" "}
                  </span>
                  {serviceUrl || "Not set"}
                </p>
                <p className="break-all">
                  <span className="block text-daintree-400">
                    History index:{" "}
                  </span>
                  {indexUrl || "Not set"}
                </p>
              </div>
              {/* Opens the sheet without changing the selected option, so the
                  history index can be edited while the hosted service stays
                  selected. "Your own service" opens the same sheet. */}
              <button
                type="button"
                disabled={connecting}
                onClick={() => onViewChange("advanced")}
                className="-ml-3 -mt-2 h-11 rounded-full px-3 text-sm font-semibold text-icy-blue-400 hover:bg-white/5 disabled:opacity-40"
              >
                Advanced settings
              </button>
              <PrivacyWarning className="mt-2" />
            </>
          )}

          {view === "websites" && (
            <WebsitesTab
              connectedWebsites={connectedWebsites}
              onDisconnect={onDisconnect}
              disconnectError={error}
              historyAccess={historyAccess}
            />
          )}
        </div>

        {tab === "service" && (
          <div className="border-t border-daintree-700 px-4 pb-6 pt-3">
            {/* The open sheet shows this error itself. */}
            <FooterError>
              {view === "advanced" ? undefined : connectError}
            </FooterError>
            <Button
              size="lg"
              disabled={connectDisabled}
              loading={connecting}
              loadingText="Connecting wallet…"
              onClick={onConnect}
            >
              Share viewing key and connect
            </Button>
          </div>
        )}

        {view === "websites" && (
          <div className="border-t border-daintree-700 px-4 pb-6 pt-3">
            <FooterError>{historyAccess.error}</FooterError>
            {/* lg like the connect button: the footer keeps its height between tabs. */}
            <Button
              variant="secondary"
              size="lg"
              disabled={
                historyAccess.refreshing || historyAccess.refreshDisabled
              }
              onClick={historyAccess.onRefresh}
            >
              {historyAccess.refreshing ? "Refreshing…" : "Refresh access list"}
            </Button>
          </div>
        )}
      </div>

      <ActionSheet isOpen={view === "advanced"} onClose={closeSheet}>
        <Sheet
          title="Advanced settings"
          footer={
            <>
              <FooterError>{connectError}</FooterError>
              <Button
                size="lg"
                disabled={connectDisabled}
                loading={connecting}
                loadingText="Connecting wallet…"
                onClick={onConnect}
              >
                Share viewing key and connect
              </Button>
            </>
          }
        >
          <TextField
            type="url"
            id="zkas-daemon-url"
            label="Wallet service URL"
            value={serviceUrl}
            placeholder="https://service.example or https://host/daemon"
            disabled={connecting}
            onChange={(event) => onServiceUrlChange(event.target.value)}
          />
          {/* The two addresses of the service sit together. */}
          <div className="mt-3">
            <TextField
              type="url"
              id="zkas-history-index-url"
              label="History index"
              value={indexUrl}
              placeholder="https://index.example"
              disabled={connecting}
              onChange={(event) => onIndexUrlChange(event.target.value)}
            />
          </div>
          {/* The token has to be saved before connecting, so its field and
              Save button follow the addresses, where they show without
              scrolling. Locked while connecting, like the address fields. */}
          <fieldset disabled={connecting} className="mt-4 min-w-0">
            {accessToken}
          </fieldset>
          <PrivacyWarning className="mt-6" />
          <p className="mt-3 text-sm text-daintree-400">
            Kastle keeps the spending key and signs payments locally.
          </p>
        </Sheet>
      </ActionSheet>
    </div>
  );
}

/**
 * Layout inside an ActionSheet, as in the Custom RPC sheet. Title and footer
 * stay put; what is between them scrolls. 504px plus the sheet's own handle
 * and padding is about 92% of the 600px popup; less clips the last line or
 * the button.
 */
function Sheet({
  title,
  footer,
  children,
}: {
  title: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <InSheetContext.Provider value>
      <div className="flex max-h-[504px] flex-col pt-3">
        <h2 className="text-lg font-semibold text-gray-200">{title}</h2>
        <div className="mt-3 h-px shrink-0 bg-daintree-700" />
        {/* Scrolls down only. The scrollbar sits in the sheet's own side
            padding, clear of the fields. */}
        <div className="thin-scrollbar -mr-3 min-h-0 overflow-y-auto overflow-x-hidden pr-3 pt-4">
          {children}
        </div>
        {footer && <div className="pt-4">{footer}</div>}
      </div>
    </InSheetContext.Provider>
  );
}

function FooterError({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className="thin-scrollbar mb-3 max-h-20 overflow-y-auto break-words text-center text-sm font-medium text-red-500"
    >
      {children}
    </p>
  );
}

function PrivacyWarning({ className }: { className: string }) {
  return (
    <p className={`text-sm text-daintree-400 ${className}`}>
      HTTPS is required except for localhost. Anyone controlling this service
      can see this wallet’s addresses, balance, and transaction history. Choose
      one you trust to preserve privacy.
    </p>
  );
}
