/** Errors whose message is safe to show to end users. Anything else gets a generic message. */
export class UserFacingError extends Error {
  constructor(
    message: string,
    public readonly status = 500,
  ) {
    super(message);
    this.name = "UserFacingError";
  }
}

/** Message safe to show in the UI / store in `documents.error_message`. */
export function publicErrorMessage(err: unknown, fallback: string): string {
  return err instanceof UserFacingError ? err.message : fallback;
}

const RETRYABLE = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

/**
 * fetch with exponential backoff for transient failures (429 / 5xx / network).
 * Honours `Retry-After` (seconds) when the server sends it.
 */
export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  { retries = 3, baseDelayMs = 500 }: { retries?: number; baseDelayMs?: number } = {},
): Promise<Response> {
  let attempt = 0;
  for (;;) {
    try {
      const res = await fetch(url, init);
      if (!RETRYABLE.has(res.status) || attempt >= retries || quotaExhausted(res)) return res;
      const retryAfter = Number(res.headers.get("retry-after"));
      await res.body?.cancel();
      await sleep(
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 10_000)
          : backoff(attempt, baseDelayMs),
        init.signal,
      );
    } catch (err) {
      if (init.signal?.aborted || attempt >= retries) throw err;
      await sleep(backoff(attempt, baseDelayMs), init.signal);
    }
    attempt += 1;
  }
}

/** A 429 whose quota only resets far in the future (e.g. a daily cap): retrying is pointless. */
export function quotaExhausted(res: Response): boolean {
  if (res.status !== 429 || res.headers.get("x-ratelimit-remaining") !== "0") return false;
  const reset = Number(res.headers.get("x-ratelimit-reset")); // ms since epoch
  return Number.isFinite(reset) && reset - Date.now() > 60_000;
}

export function backoff(attempt: number, baseDelayMs: number): number {
  return baseDelayMs * 2 ** attempt;
}

function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}
