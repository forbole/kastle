import { z } from "zod";

export enum Action {
  CONNECT,
  GET_ACCOUNT,
  SIGN_AND_BROADCAST_TX,
  SIGN_TX,
  GET_NETWORK,
  ETHEREUM_REQUEST,
  SIGN_MESSAGE,
  SWITCH_NETWORK,
  COMMIT_REVEAL,

  SEND_SOMPI,
  GET_BALANCE,
  GET_UTXO_ENTRIES,
  BUILD_TRANSACTION,
  GET_VERSION,
  COMPOUND_UTXOS,
  SIGN_PSKT,
  ZKAS_CONNECT,
  ZKAS_GET_ACCOUNT,
  ZKAS_GET_BALANCE,
  ZKAS_SEND,
  ZKAS_HISTORY_GRANT,
  MJ3_REQUEST_PROFILE,
  MJ3_GET_DIRECT_VIEW,
  MJ3_INVITE,
  MJ3_DECIDE_INVITATION,
  MJ3_SEND_DIRECT_MESSAGE,
  MJ3_COMPLETE_DIRECT_ACTION,
  MJ3_ACTION_STATUS,
  MJ3_PENDING_DIRECT_ACTION,
  MJ3_RESUME_DIRECT_ACTION,
}

// ================================================================================================

export const RpcRequestSchema = z.object({
  method: z.string(),
  params: z.array(z.unknown()).or(z.unknown()).optional(),
});

export type RpcRequest = z.infer<typeof RpcRequestSchema>;

export const RpcErrorSchema = z.object({
  code: z.number(),
  message: z.string(),
});

export type RpcError = z.infer<typeof RpcErrorSchema>;

export enum RpcErrorCode {
  USER_REJECTED_REQUEST = 4001,
  UNAUTHORIZED = 4100,
  METHOD_NOT_SUPPORTED = 4200,
  INTERNAL_ERROR = 5000,
  INVALID_PARAMS = -32602,
  TIMEOUT = -320603,
  BATCH_REQUIRED = 4300,
  COVENANT_TX_UNDECODABLE = 4301,
  COVENANT_ACCOUNT_CHANGED = 4302,
}

export const RPC_ERRORS = {
  USER_REJECTED_REQUEST: RpcErrorSchema.parse({
    code: RpcErrorCode.USER_REJECTED_REQUEST,
    message: "User rejected the request",
  }),

  UNAUTHORIZED: RpcErrorSchema.parse({
    code: RpcErrorCode.UNAUTHORIZED,
    message: "Unauthorized",
  }),
  UNSUPPORTED_CHAIN: RpcErrorSchema.parse({
    code: RpcErrorCode.UNAUTHORIZED,
    message: "Unsupported chain",
  }),
  METHOD_NOT_SUPPORTED: RpcErrorSchema.parse({
    code: RpcErrorCode.METHOD_NOT_SUPPORTED,
    message: "Method not supported",
  }),
  TIMEOUT: RpcErrorSchema.parse({
    code: RpcErrorCode.TIMEOUT,
    message: "Timeout",
  }),
  INTERNAL_ERROR: RpcErrorSchema.parse({
    code: RpcErrorCode.INTERNAL_ERROR,
    message: "Internal error",
  }),
  INVALID_PARAMS: RpcErrorSchema.parse({
    code: RpcErrorCode.INVALID_PARAMS,
    message: "Invalid params",
  }),
  // The wallet's KCC-20 pieces could not be read, or the request could not be
  // decoded against them: the confirm screen could not show what it moves.
  COVENANT_TX_UNDECODABLE: RpcErrorSchema.parse({
    code: RpcErrorCode.COVENANT_TX_UNDECODABLE,
    message:
      "Kastle cannot verify what this covenant transaction does with your KCC-20 tokens right now, so it will not sign it. Try again in a moment.",
  }),
  // The covenant guard admitted the request for one account; another is
  // selected now. Never signed and never silently re-checked: the dApp asks again.
  COVENANT_ACCOUNT_CHANGED: RpcErrorSchema.parse({
    code: RpcErrorCode.COVENANT_ACCOUNT_CHANGED,
    message:
      "Kastle checked this covenant transaction for a different account than the one now selected, so it will not sign it. Send the request again to approve it for this account.",
  }),
  // A fragmented UTXO set makes the Generator return a daisy-chained batch
  // (compounding transactions first, the payment last). sendKaspa and
  // compoundUtxos can sign exactly one transaction and return one id, so they
  // refuse the batch rather than broadcast only its first, non-paying element.
  BATCH_REQUIRED: RpcErrorSchema.parse({
    code: RpcErrorCode.BATCH_REQUIRED,
    message:
      "This transfer needs more than one transaction because the account's UTXOs are fragmented, and this method signs exactly one. Call kastle.buildTransaction() and pass each returned transaction, in order, to kastle.signAndBroadcastTx().",
  }),
};

// ================================================================================================

export const ApiRequestSchema = z.object({
  action: z.nativeEnum(Action),
  id: z.string(),
  source: z.literal("browser"),
  target: z.literal("background"),
  payload: z.unknown().optional(),
});

export type ApiRequest = z.infer<typeof ApiRequestSchema>;

export const ApiRequestWithHostSchema = ApiRequestSchema.extend({
  host: z.string(),
  origin: z.string().optional(),
});

export type ApiRequestWithHost = z.infer<typeof ApiRequestWithHostSchema>;

export const ApiResponseSchema = z.object({
  id: z.string(),
  response: z.unknown(),
  error: z.union([z.string(), RpcErrorSchema]).optional(),
  source: z.literal("background"),
  target: z.literal("browser"),
});

export type ApiResponse = z.infer<typeof ApiResponseSchema>;

export const ZKasDappResultSchema = z.object({
  kind: z.literal("ZKAS_DAPP_RESULT"),
  origin: z.string(),
  response: ApiResponseSchema,
});

export const ZKasDappDeliveryAckSchema = z.object({
  accepted: z.literal(true),
  origin: z.string(),
});

export const ZKasHistoryChallengeSchema = z
  .object({
    kind: z.literal("ZKAS_HISTORY_ORIGIN_CHALLENGE"),
    origin: z.string().max(256),
    nonce: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();

export const ZKasHistoryChallengeAckSchema = z
  .object({
    nonce: z.string().regex(/^[0-9a-f]{64}$/),
    origin: z.string().max(256),
  })
  .strict();

export const ApiExtensionResponseSchema = z.object({
  id: z.string(),
  response: z.unknown().optional(),
  error: z.string().optional(),
  source: z.literal("extension"),
  target: z.literal("background"),
});

export type ApiExtensionResponse = z.infer<typeof ApiExtensionResponseSchema>;
