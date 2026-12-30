import { useContext, type Ref } from "react";
import { twMerge } from "tailwind-merge";
import Button from "../../general/Button";
import TextField, { InSheetContext } from "./TextField";

export interface SavedToken {
  origin: string;
  revision: string;
  sourceStatus: "current" | "stale" | "unconfigured";
}

export interface AccessTokenSectionProps<T extends SavedToken> {
  /** The caller reads and erases the token through this ref, so it never enters React state. */
  inputRef?: Ref<HTMLInputElement>;
  onTokenChange?: (token: string) => void;
  /** False while Kastle is locked. */
  ready: boolean;
  /** A save or a clear is running. */
  busy?: boolean;
  /** The typed token has the right format. */
  canSave?: boolean;
  error?: string;
  notice?: string;
  /** null while the list is unknown (locked, loading or failed). */
  tokens: T[] | null;
  /** The saved list is being reloaded. */
  refreshing?: boolean;
  /** The last reload finished and the list shown is current. */
  refreshed?: boolean;
  onSave?: () => void;
  onRefresh?: () => void;
  onClear?: (token: T) => void;
}

export default function AccessTokenSection<T extends SavedToken>({
  inputRef,
  onTokenChange,
  ready,
  busy = false,
  canSave = false,
  error,
  notice,
  tokens,
  refreshing = false,
  refreshed = false,
  onSave,
  onRefresh,
  onClear,
}: AccessTokenSectionProps<T>) {
  const inSheet = useContext(InSheetContext);
  return (
    <section aria-label="Access token" className="flex flex-col">
      {/* h3: it sits under the sheet's own title. */}
      <h3 className="text-base font-semibold text-white">Access token</h3>
      {/* The field and its Save button come first, so they show without
          scrolling; the explanation follows them and stays tied to the
          field for screen readers. */}
      <div className="mt-2">
        <TextField
          id="zkas-daemon-bearer"
          label="Service bearer token"
          aria-describedby="zkas-daemon-bearer-help"
          inputRef={inputRef}
          type="password"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => onTokenChange?.(event.currentTarget.value)}
          disabled={!ready || busy}
          placeholder="64-character lowercase token"
        />
      </div>
      {!ready && (
        <p className="mt-3 text-sm text-daintree-400">
          Unlock Kastle to manage saved credentials.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-500">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm text-daintree-300">
          {notice}
        </p>
      )}
      <div className="mt-3">
        <Button
          variant="secondary"
          size="md"
          disabled={!ready || busy || !canSave}
          onClick={onSave}
        >
          {busy ? "Saving…" : "Save credential for this origin"}
        </Button>
      </div>
      <p
        id="zkas-daemon-bearer-help"
        className="mt-4 text-sm text-daintree-400"
      >
        Custom service operators may require a private bearer token. Kastle uses
        a saved token for authenticated requests to its exact origin. Saving it
        alone does not validate or connect the service.
      </p>
      <div
        className={twMerge(
          "mt-8 flex items-center justify-between gap-3",
          inSheet && "mt-3",
        )}
      >
        <h4 className="text-base font-medium text-white">Saved credentials</h4>
        <button
          type="button"
          aria-label="Refresh saved credentials"
          disabled={!ready || busy || refreshing}
          onClick={onRefresh}
          className="-mr-3 h-9 shrink-0 rounded-full px-3 text-sm font-semibold text-icy-blue-400 hover:bg-white/5 disabled:opacity-40"
        >
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {/* Reloading an unchanged list changes nothing on screen, so say that
          it ran. */}
      {refreshed && (
        <p role="status" className="mt-1 text-sm text-daintree-300">
          Saved credentials are up to date.
        </p>
      )}
      {tokens?.length === 0 && (
        <p className="mt-2 text-sm text-daintree-400">
          No saved service credentials.
        </p>
      )}
      {!!tokens?.length && (
        <div className="mt-2 flex flex-col gap-3">
          {tokens.map((token) => (
            <div
              key={token.revision}
              className="rounded-lg border border-daintree-700 p-4 text-sm"
            >
              <p className="break-all font-semibold text-white">
                {token.origin}
              </p>
              <p className="mt-1 text-daintree-400">
                Source: {token.sourceStatus}. Saved for authenticated requests;
                connection status is separate.
              </p>
              <button
                type="button"
                disabled={!ready || busy}
                onClick={() => onClear?.(token)}
                className="mt-3 h-9 rounded-full border border-daintree-700 px-4 font-semibold text-white hover:border-white disabled:opacity-40"
              >
                Clear saved credential
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
