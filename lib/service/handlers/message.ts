export interface ErrorMessage {
  error: string;
}

/**
 * A failed ZKAS_ method may also carry the daemon's HTTP status and requested
 * wait, so the popup can explain a rate limit. Only ZKAS_ replies use it.
 */
export interface ZKasErrorMessage extends ErrorMessage {
  status?: number;
  retryAfterSeconds?: number;
}
