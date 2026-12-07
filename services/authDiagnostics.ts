let traceSequence = 0;
let pendingAuthNavigation: { traceId: string; destination: string } | null = null;

const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const URL_PATTERN = /https?:\/\/\S+/gi;
const LONG_SECRET_PATTERN = /\b[A-Z0-9._~+/-]{40,}\b/gi;

export function createAuthTraceId(): string {
  traceSequence += 1;
  return `${Date.now().toString(36)}-${traceSequence.toString(36)}`;
}

function sanitizeString(value: string): string {
  return value
    .replace(URL_PATTERN, '[redacted-url]')
    .replace(EMAIL_PATTERN, '[redacted-email]')
    .replace(LONG_SECRET_PATTERN, '[redacted-value]')
    .slice(0, 300);
}

export function getAuthErrorDetails(error: unknown): Record<string, string | number> {
  if (error instanceof Error) {
    const extendedError = error as Error & {
      code?: unknown;
      status?: unknown;
      statusCode?: unknown;
    };
    const details: Record<string, string | number> = {
      errorName: sanitizeString(error.name),
      errorMessage: sanitizeString(error.message),
    };

    if (typeof extendedError.code === 'string' || typeof extendedError.code === 'number') {
      details.errorCode = extendedError.code;
    }
    if (typeof extendedError.status === 'number') {
      details.errorStatus = extendedError.status;
    } else if (typeof extendedError.statusCode === 'number') {
      details.errorStatus = extendedError.statusCode;
    }

    return details;
  }

  return {
    errorName: 'UnknownError',
    errorMessage: sanitizeString(String(error)),
  };
}

type AuthLogDetails = Record<string, string | number | boolean | null | undefined>;

export function logAuthStage(
  traceId: string,
  stage: string,
  event: string,
  details: AuthLogDetails = {},
): void {
  if (!__DEV__) return;

  const safeDetails = Object.fromEntries(
    Object.entries(details)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [
        key,
        typeof value === 'string' ? sanitizeString(value) : value,
      ]),
  );

  console.info(
    `[SkolaAuth] ${JSON.stringify({ traceId, stage, event, ...safeDetails })}`,
  );
}

export function expectAuthNavigation(traceId: string, destination: string): void {
  pendingAuthNavigation = { traceId, destination };
  logAuthStage(traceId, 'navigation', 'replace_requested', { destination });
}

export function observeAuthNavigationPath(pathname: string): void {
  if (!pendingAuthNavigation) return;

  const { traceId, destination } = pendingAuthNavigation;
  const destinationObserved = pathname === destination;
  const topLevelRoute = pathname.split('/').filter(Boolean)[0] ?? 'unknown';
  logAuthStage(
    traceId,
    'navigation',
    destinationObserved ? 'destination_observed' : 'route_observed',
    { destination, destinationObserved, topLevelRoute },
  );

  if (destinationObserved) pendingAuthNavigation = null;
}

export class AuthStageTimeoutError extends Error {
  constructor(stage: string, timeoutMs: number) {
    super(`Sign-in stage "${stage}" timed out after ${Math.max(1, Math.ceil(timeoutMs / 1000))} seconds.`);
    this.name = 'AuthStageTimeoutError';
  }
}

export async function runAuthStage<T>(
  traceId: string,
  stage: string,
  operation: () => T | PromiseLike<T>,
  timeoutMs = 30_000,
): Promise<T> {
  const startedAt = Date.now();
  logAuthStage(traceId, stage, 'started');

  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      Promise.resolve().then(operation),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new AuthStageTimeoutError(stage, timeoutMs)),
          timeoutMs,
        );
      }),
    ]);
    logAuthStage(traceId, stage, 'completed', { durationMs: Date.now() - startedAt });
    return result;
  } catch (error) {
    logAuthStage(traceId, stage, 'failed', {
      durationMs: Date.now() - startedAt,
      ...getAuthErrorDetails(error),
    });
    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
