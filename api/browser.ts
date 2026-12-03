import { v4 as uuid } from "uuid";
import { Action, ApiRequest, ApiResponseSchema } from "@/api/message";
import { ScriptOption } from "@/lib/wallet/wallet-interface.ts";
import { EthereumBrowserAPI } from "./ethereum";
import { ConnectPayloadSchema } from "@/api/background/handlers/kaspa/connect";
import {
  SignPsktPayloadSchema,
  SignTxPayloadSchema,
} from "@/api/background/handlers/kaspa/utils";
import { SignMessagePayloadSchema } from "@/api/background/handlers/kaspa/signMessage";
import {
  sendSompiPayloadSchema,
  sendKaspaManyPayloadSchema,
} from "@/lib/kaspa-send-request";
import {
  CommitRevealResponse,
  CommitRevealResponseSchema,
} from "@/api/background/handlers/kaspa/commitReveal";

function createApiRequest(
  action: Action,
  requestId: string,
  payload?: unknown,
): ApiRequest {
  return {
    action,
    id: requestId,
    source: "browser",
    target: "background",
    payload,
  };
}

export type KastleEventMap = {
  // KasWare-compatible events
  accountsChanged: (accounts: string[]) => void;
  networkChanged: (network: string) => void;
  // KIP-style events
  "kas:account_changed": (address: string | null) => void;
  "kas:network_changed": (network: string | null) => void;
};

export type KastleEventType = keyof KastleEventMap;

export class KastleBrowserAPI {
  public readonly ethereum = new EthereumBrowserAPI();

  private readonly _eventListeners = new Map<
    KastleEventType,
    Set<(...args: any[]) => void>
  >();

  constructor() {
    window.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin) return;

      const result = ApiResponseSchema.safeParse(event.data);
      if (!result.success) return;

      const { id, response } = result.data;

      if (id === "kas:account_changed") {
        const address = response as string | null;
        this._emit("accountsChanged", address ? [address] : []);
        this._emit("kas:account_changed", address);
      } else if (id === "kas:network_changed") {
        this._emit("networkChanged", response as string);
        this._emit("kas:network_changed", response as string | null);
      }
    });
  }

  on<E extends KastleEventType>(event: E, handler: KastleEventMap[E]): this {
    if (!this._eventListeners.has(event)) {
      this._eventListeners.set(event, new Set());
    }
    this._eventListeners.get(event)!.add(handler);
    return this;
  }

  removeListener<E extends KastleEventType>(
    event: E,
    handler: KastleEventMap[E],
  ): this {
    this._eventListeners.get(event)?.delete(handler);
    return this;
  }

  private _emit<E extends KastleEventType>(
    event: E,
    ...args: Parameters<KastleEventMap[E]>
  ): void {
    this._eventListeners.get(event)?.forEach((cb) => cb(...args));
  }

  async connect(): Promise<boolean> {
    const requestId = uuid();

    const iconElement =
      document.querySelector('link[rel="icon"]') ||
      document.querySelector('link[rel="shortcut icon"]');

    let iconUrl: string | undefined;
    if (iconElement instanceof HTMLLinkElement) {
      iconUrl = iconElement.href;
    }

    const request = createApiRequest(
      Action.CONNECT,
      requestId,
      ConnectPayloadSchema.parse({
        name: document.title,
        icon: iconUrl,
      }),
    );

    window.postMessage(request, "*");

    return await this.receiveMessageWithTimeout(requestId);
  }

  async disconnect(): Promise<void> {}

  async request(method: string, args?: unknown): Promise<any> {
    const requestId = uuid();

    // kas:connect requires name/icon from page context if not provided
    if (method === "kas:connect") {
      const iconElement =
        document.querySelector('link[rel="icon"]') ||
        document.querySelector('link[rel="shortcut icon"]');
      let iconUrl: string | undefined;
      if (iconElement instanceof HTMLLinkElement) {
        iconUrl = iconElement.href;
      }
      const request = createApiRequest(
        Action.CONNECT,
        requestId,
        ConnectPayloadSchema.parse({
          name: document.title,
          icon: iconUrl,
          ...(args && typeof args === "object" ? args : {}),
        }),
      );
      window.postMessage(request, "*");
      return await this.receiveMessageWithTimeout(requestId);
    }

    const actions: Record<string, Action> = {
      "kas:connect": Action.CONNECT,
      "kas:get_account": Action.GET_ACCOUNT,
      "kas:get_network": Action.GET_NETWORK,
      "kas:sign_tx": Action.SIGN_TX,
      "kas:sign_pskt": Action.SIGN_PSKT,
      "kas:sign_and_broadcast_tx": Action.SIGN_AND_BROADCAST_TX,
      "kas:switch_network": Action.SWITCH_NETWORK,
      "kas:sign_message": Action.SIGN_MESSAGE,
      "kas:commit_reveal": Action.COMMIT_REVEAL,
      "kas:send_sompi": Action.SEND_SOMPI,
      "kas:get_balance": Action.GET_BALANCE,
      "kas:get_utxo_entries": Action.GET_UTXO_ENTRIES,
      "kas:build_transaction": Action.BUILD_TRANSACTION,
      "kas:get_version": Action.GET_VERSION,
      "kas:compound_utxos": Action.COMPOUND_UTXOS,
      "zkas:connect": Action.ZKAS_CONNECT,
      "zkas:get_account": Action.ZKAS_GET_ACCOUNT,
      "zkas:get_balance": Action.ZKAS_GET_BALANCE,
      "zkas:send": Action.ZKAS_SEND,
      "zkas:request_message_history_access": Action.ZKAS_HISTORY_GRANT,
      "mj3:request_profile": Action.MJ3_REQUEST_PROFILE,
      "mj3:get_direct_view": Action.MJ3_GET_DIRECT_VIEW,
      "mj3:invite": Action.MJ3_INVITE,
      "mj3:decide_invitation": Action.MJ3_DECIDE_INVITATION,
      "mj3:send_direct_message": Action.MJ3_SEND_DIRECT_MESSAGE,
      "mj3:complete_direct_action": Action.MJ3_COMPLETE_DIRECT_ACTION,
      "mj3:action_status": Action.MJ3_ACTION_STATUS,
      "mj3:pending_direct_action": Action.MJ3_PENDING_DIRECT_ACTION,
      "mj3:resume_direct_action": Action.MJ3_RESUME_DIRECT_ACTION,
    };
    // Own keys only: "__proto__" or "constructor" must not resolve to
    // Object.prototype members.
    const action = Object.hasOwn(actions, method) ? actions[method] : undefined;

    if (!action) {
      return;
    }

    if (
      method === "zkas:request_message_history_access" &&
      args !== undefined
    ) {
      throw new Error("History access request takes no arguments");
    }
    if (
      (method === "mj3:request_profile" ||
        method === "mj3:get_direct_view" ||
        method === "mj3:pending_direct_action") &&
      args !== undefined
    ) {
      throw new Error("Private messaging request takes no arguments");
    }

    const paidDirect =
      method === "mj3:invite" ||
      method === "mj3:decide_invitation" ||
      method === "mj3:send_direct_message";
    const request = createApiRequest(action, requestId, args);
    const response = this.receiveMessageWithTimeout(
      requestId,
      method === "zkas:send" || paidDirect
        ? 20 * 60_000
        : method === "zkas:request_message_history_access"
          ? 190_000
          : 180_000,
      method === "zkas:send" ||
        method === "zkas:request_message_history_access" ||
        paidDirect,
    );
    window.postMessage(request, "*");

    return await response;
  }

  async getVersion(): Promise<string> {
    const requestId = uuid();
    const request = createApiRequest(Action.GET_VERSION, requestId);
    window.postMessage(request, "*");

    return await this.receiveMessageWithTimeout(requestId);
  }

  async getAccount(): Promise<{ address: string; publicKey: string }> {
    const requestId = uuid();
    const request = createApiRequest(Action.GET_ACCOUNT, requestId);
    window.postMessage(request, "*");

    return await this.receiveMessageWithTimeout(requestId);
  }

  async signAndBroadcastTx(
    networkId: "mainnet" | "testnet-10",
    txJson: string,
    scripts?: ScriptOption[],
  ): Promise<string> {
    const requestId = uuid();
    const request = createApiRequest(
      Action.SIGN_AND_BROADCAST_TX,
      requestId,
      SignTxPayloadSchema.parse({
        networkId,
        txJson,
        scripts,
      }),
    );
    window.postMessage(request, "*");

    return await this.receiveMessageWithTimeout(requestId);
  }

  async signTx(
    networkId: "mainnet" | "testnet-10",
    txJson: string,
    scripts?: ScriptOption[],
  ): Promise<string> {
    const requestId = uuid();
    const request = createApiRequest(
      Action.SIGN_TX,
      requestId,
      SignTxPayloadSchema.parse({
        networkId,
        txJson,
        scripts,
      }),
    );
    window.postMessage(request, "*");

    return await this.receiveMessageWithTimeout(requestId);
  }

  // Kasware's call shape; resolves to the signed tx as Safe JSON. Never
  // throws on a bad payload: it goes to the background as null and comes
  // back as the invalid-payload error, like any other refused request.
  async signPskt(payload: {
    txJsonString: string;
    options?: { signInputs?: { index: number; sighashType?: number }[] };
  }): Promise<string> {
    const requestId = uuid();
    const request = createApiRequest(
      Action.SIGN_PSKT,
      requestId,
      SignPsktPayloadSchema.safeParse(payload).data ?? null,
    );
    window.postMessage(request, "*");

    return await this.receiveMessageWithTimeout(requestId);
  }

  async signMessage(message: string): Promise<string> {
    const requestId = uuid();
    const request = createApiRequest(
      Action.SIGN_MESSAGE,
      requestId,
      SignMessagePayloadSchema.parse(message),
    );
    window.postMessage(request, "*");

    return await this.receiveMessageWithTimeout(requestId);
  }

  async switchNetwork(networkId: "mainnet" | "testnet-10"): Promise<string> {
    const requestId = uuid();
    const request = createApiRequest(
      Action.SWITCH_NETWORK,
      requestId,
      networkId,
    );
    window.postMessage(request, "*");

    return await this.receiveMessageWithTimeout(requestId);
  }

  async getNetwork(): Promise<string> {
    const requestId = uuid();
    const request = createApiRequest(Action.GET_NETWORK, requestId);
    window.postMessage(request, "*");

    return await this.receiveMessageWithTimeout(requestId);
  }

  async commitReveal(
    networkId: "mainnet" | "testnet-10",
    namespace: string,
    data: string,
    options?: { revealPriorityFee?: string },
  ): Promise<CommitRevealResponse> {
    const requestId = uuid();
    const request = createApiRequest(Action.COMMIT_REVEAL, requestId, {
      networkId,
      namespace,
      data,
      options: options ?? {},
    });
    window.postMessage(request, "*");

    return CommitRevealResponseSchema.parse(
      await this.receiveMessageWithTimeout(requestId),
    );
  }

  async getBalance(): Promise<{ balance: string }> {
    const requestId = uuid();
    const request = createApiRequest(Action.GET_BALANCE, requestId);
    window.postMessage(request, "*");

    return await this.receiveMessageWithTimeout(requestId);
  }

  async getUtxoEntries(): Promise<{
    entries: {
      address: string | undefined;
      outpoint: { transactionId: string; index: number };
      amount: string;
      scriptPublicKey: string;
      blockDaaScore: string;
      isCoinbase: boolean;
    }[];
  }> {
    const requestId = uuid();
    const request = createApiRequest(Action.GET_UTXO_ENTRIES, requestId);
    window.postMessage(request, "*");

    return await this.receiveMessageWithTimeout(requestId);
  }

  async buildTransaction(
    outputs: { address: string; amount: string }[],
    options?: {
      priorityFee?: string;
      payload?: string;
      inputs?: {
        address?: string;
        outpoint: { transactionId: string; index: number };
        amount: string;
        scriptPublicKey: { version: number; script: string };
        blockDaaScore: string;
        isCoinbase: boolean;
      }[];
    },
  ): Promise<{
    networkId: string;
    transactions: {
      txJson: string;
      id: string;
      feeAmount: string;
      changeAmount: string;
    }[];
  }> {
    const requestId = uuid();
    const request = createApiRequest(Action.BUILD_TRANSACTION, requestId, {
      outputs,
      priorityFee: options?.priorityFee ?? "0",
      payload: options?.payload,
      inputs: options?.inputs,
    });
    window.postMessage(request, "*");

    return await this.receiveMessageWithTimeout(requestId);
  }

  async compoundUtxos(options?: { priorityFee?: string }): Promise<string> {
    const requestId = uuid();
    const request = createApiRequest(Action.COMPOUND_UTXOS, requestId, {
      priorityFee: options?.priorityFee ?? "0",
    });
    window.postMessage(request, "*");

    return await this.receiveMessageWithTimeout(requestId);
  }

  /** Sends all outputs in one transaction, or rejects without broadcasting. */
  async sendKaspaMany(
    outputs: { address: string; amount: string }[],
    options?: { priorityFee?: string; payload?: string },
  ): Promise<string> {
    const requestId = uuid();
    const request = createApiRequest(
      Action.SEND_SOMPI,
      requestId,
      sendKaspaManyPayloadSchema.parse({ outputs, options }),
    );
    window.postMessage(request, "*");
    return await this.receiveMessageWithTimeout(requestId);
  }

  async sendKaspa(
    toAddress: string,
    sompi: number,
    options?: { priorityFee?: number; payload?: string },
  ): Promise<string> {
    const requestId = uuid();
    const request = createApiRequest(
      Action.SEND_SOMPI,
      requestId,
      sendSompiPayloadSchema.parse({
        toAddress,
        sompi,
        options,
      }),
    );
    window.postMessage(request, "*");

    return await this.receiveMessageWithTimeout(requestId);
  }

  private createReceiveCallback<T>(id: string) {
    return (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin) {
        return;
      }

      const message = event.data;
      const result = ApiResponseSchema.safeParse(message);
      if (!result.success) {
        return;
      }

      const parsedMessage = ApiResponseSchema.parse(message);
      if (parsedMessage.id !== id) {
        return;
      }

      // Reject if the message is an error
      if (parsedMessage.error) {
        if (typeof parsedMessage.error === "string") {
          throw new Error(parsedMessage.error);
        } else {
          throw parsedMessage.error;
        }
      }

      return parsedMessage.response as T;
    };
  }

  private async receiveMessageWithTimeout<T>(
    id: string,
    timeout = 180_000, // 3 minute
    ignorePending = false,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const callback = this.createReceiveCallback<T>(id);
      const onMessage = (event: MessageEvent<unknown>) => {
        if (ignorePending && event.origin === window.location.origin) {
          const pending = ApiResponseSchema.safeParse(event.data);
          if (
            pending.success &&
            pending.data.id === id &&
            typeof pending.data.response === "object" &&
            pending.data.response !== null &&
            "pending" in pending.data.response &&
            pending.data.response.pending === true
          )
            return;
        }
        try {
          const result = callback(event);
          if (result === undefined) {
            return; // Skip if the result is empty, which means the message is not for this channel
          }

          window.removeEventListener("message", onMessage);
          clearTimeout(timeoutId);
          resolve(result);
        } catch (error) {
          window.removeEventListener("message", onMessage);
          clearTimeout(timeoutId);
          reject(error);
        }
      };

      window.addEventListener("message", onMessage);

      const timeoutId = setTimeout(() => {
        window.removeEventListener("message", onMessage);
        reject(new Error("Timeout"));
      }, timeout);
    });
  }
}
