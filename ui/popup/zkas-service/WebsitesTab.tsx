import { useState } from "react";
import WebsiteRow from "./WebsiteRow";

export interface HistoryAccessAccount {
  walletId: string;
  accountIndex: number;
  address0: string;
}

export interface HistoryAccessRecord {
  origin: string;
  revision: string;
  sourceStatus: string;
  connectionStatus: string;
  daemonUrl: string;
  indexUrl: string;
}

export interface HistoryAccess {
  account?: HistoryAccessAccount;
  /** undefined while the list is unknown (loading or failed). */
  records?: HistoryAccessRecord[];
  /** Shown by the page, beside its refresh button. */
  error?: string;
  refreshing?: boolean;
  refreshDisabled?: boolean;
  revokingOrigin?: string | null;
  onRefresh: () => void;
  onRevoke: (origin: string, revision: string) => void;
}

export interface WebsitesTabProps {
  connectedWebsites: string[];
  onDisconnect: (origin: string) => void;
  disconnectError?: string;
  historyAccess: HistoryAccess;
}

export default function WebsitesTab({
  connectedWebsites,
  onDisconnect,
  disconnectError,
  historyAccess,
}: WebsitesTabProps) {
  const {
    account,
    records,
    refreshing = false,
    revokingOrigin = null,
    onRevoke,
  } = historyAccess;

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Connected ZKas websites" className="flex flex-col">
        <h2 className="text-base font-semibold text-white">
          Connected websites
        </h2>
        <p className="mt-1.5 text-sm text-daintree-400">
          All wallets and accounts. Disconnect removes the site for all.
        </p>
        <div className="mt-4 flex flex-col gap-3">
          {connectedWebsites.length === 0 && (
            <EmptyRow>No ZKas websites connected.</EmptyRow>
          )}
          {connectedWebsites.map((origin) => (
            <WebsiteRow
              key={origin}
              origin={origin}
              actionLabel="Disconnect"
              actionName={`Disconnect ${origin}`}
              onAction={() => onDisconnect(origin)}
            />
          ))}
        </div>
        <ErrorLine>{disconnectError}</ErrorLine>
      </section>

      <section aria-label="Message history access" className="flex flex-col">
        <h2 className="text-base font-semibold text-white">
          Message history access
        </h2>
        <p className="mt-1.5 text-sm text-daintree-400">
          Review saved website permissions for the selected ZKas account.
          Connection and source labels do not mean a website currently has a
          read session.
        </p>
        {/* The account and its empty text share one box: the list below is
            scoped to this account. */}
        {(account || records?.length === 0) && (
          <div className="mt-4 divide-y divide-daintree-700 rounded-xl border border-daintree-700 text-sm">
            {account && (
              <AccountLines
                account={account}
                className="space-y-1 px-4 py-3 text-daintree-300"
              />
            )}
            {records?.length === 0 && (
              <p className="px-4 py-4 text-center text-daintree-400">
                No saved website access for this account.
              </p>
            )}
          </div>
        )}
        <div className="mt-5 flex flex-col gap-5 empty:hidden">
          {records?.map((record) => (
            <HistoryRecordRow
              key={record.revision}
              record={record}
              account={account}
              revoking={revokingOrigin === record.origin}
              disabled={revokingOrigin !== null || refreshing}
              onRevoke={() => onRevoke(record.origin, record.revision)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

function HistoryRecordRow({
  record,
  account,
  revoking,
  disabled,
  onRevoke,
}: {
  record: HistoryAccessRecord;
  account?: HistoryAccessAccount;
  revoking: boolean;
  disabled: boolean;
  onRevoke: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <WebsiteRow
        origin={record.origin}
        // Short label: the section heading says what is revoked, and the
        // accessible name below spells it out.
        actionLabel={revoking ? "Revoking…" : "Revoke"}
        actionName={
          revoking
            ? `Revoking… ${record.origin}`
            : `Revoke history access for ${record.origin}`
        }
        disabled={disabled}
        onAction={onRevoke}
      />
      <div className="mt-2 flex items-start justify-between gap-2 text-sm text-white">
        <p>
          Source: {record.sourceStatus} · Website: {record.connectionStatus}
        </p>
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${open ? "Hide" : "Show"} details for ${record.origin}`}
          onClick={() => setOpen((value) => !value)}
          className="-my-2 shrink-0 py-2 font-semibold hover:underline"
        >
          {open ? "Hide details" : "Show details"}
        </button>
      </div>
      {open && (
        <div className="mt-2 space-y-1 rounded-xl border border-daintree-700 px-4 py-3 text-sm text-daintree-300">
          <p className="break-all">Service: {record.daemonUrl}</p>
          <p className="break-all">Index: {record.indexUrl}</p>
          {account && <AccountLines account={account} className="space-y-1" />}
        </div>
      )}
    </div>
  );
}

function AccountLines({
  account,
  className,
}: {
  account: HistoryAccessAccount;
  className: string;
}) {
  return (
    <div className={className}>
      <p className="break-all">
        Wallet {account.walletId} · Account {account.accountIndex}
      </p>
      <p className="break-all">{account.address0}</p>
    </div>
  );
}

function EmptyRow({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-daintree-700 px-4 py-4 text-center text-sm text-daintree-400">
      {children}
    </p>
  );
}

function ErrorLine({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <p role="alert" className="mt-3 text-sm font-medium text-red-500">
      {children}
    </p>
  );
}
