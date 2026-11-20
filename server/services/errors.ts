/** A single Gemini call exceeded GEMINI_TIMEOUT_MS. Falls through to the next model in the cascade. */
export class GeminiTimeoutError extends Error {
  readonly status = 504;
  constructor(model: string, timeoutMs: number) {
    super(`Gemini model "${model}" did not respond within ${timeoutMs} ms.`);
    this.name = 'GeminiTimeoutError';
  }
}

/** The whole audit cascade exceeded GEMINI_TOTAL_TIMEOUT_MS. Maps to HTTP 504. */
export class TotalTimeoutError extends Error {
  readonly status = 504;
  constructor(timeoutMs: number) {
    super(`The audit did not complete within ${timeoutMs} ms. Please click Retry Audit.`);
    this.name = 'TotalTimeoutError';
  }
}

/** The client disconnected before the audit finished. */
export class RequestCancelledError extends Error {
  constructor() {
    super('The client closed the connection before the audit completed.');
    this.name = 'RequestCancelledError';
  }
}

/** Rejects as soon as `signal` aborts, even if `promise` never settles. */
export function raceAbort<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    promise.catch(() => undefined);
    return Promise.reject(signal.reason);
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}
