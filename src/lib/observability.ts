// Structured logging for scan + auth failures.
// Browser-safe: uses only console and Web APIs, no server-only imports, so it
// can be imported at module scope of *.functions.ts files.

const SENSITIVE_KEY = /(token|key|secret|password|authorization|cookie|apikey)/i;

/** Redacts secret-looking values and truncates long strings so logs stay debuggable but safe. */
export function redact(value: unknown, depth = 0): unknown {
  if (value == null) return value;
  if (typeof value === "string") return value.length > 200 ? `${value.slice(0, 200)}…` : value;
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (depth > 3) return "[deep]";
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redact(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY.test(k)) {
        out[k] =
          typeof v === "string" && v.length > 0 ? `[redacted:len=${v.length}]` : "[redacted]";
      } else {
        out[k] = redact(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

export type LogContext = {
  event: string;
  userId?: string | null;
  endpoint?: string;
  requestId?: string;
  input?: unknown;
  [key: string]: unknown;
};

function newRequestId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return Math.random().toString(36).slice(2, 12);
  }
}

function emit(level: "error" | "warn" | "info", ctx: LogContext, extra?: Record<string, unknown>) {
  const payload = {
    level,
    ts: new Date().toISOString(),
    ...(redact({ ...ctx, ...extra }) as Record<string, unknown>),
  };
  // Single-line JSON so log search can grep by userId / endpoint / requestId.
  const line = JSON.stringify(payload);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export function logInfo(ctx: LogContext, extra?: Record<string, unknown>) {
  emit("info", ctx, extra);
}

export function logWarn(ctx: LogContext, extra?: Record<string, unknown>) {
  emit("warn", ctx, extra);
}

export function logError(ctx: LogContext, error: unknown, extra?: Record<string, unknown>) {
  const err =
    error instanceof Error
      ? {
          name: error.name,
          message: error.message,
          stack: error.stack?.split("\n").slice(0, 8).join("\n"),
        }
      : { name: "NonError", message: String(error) };
  emit("error", ctx, { ...extra, error: err });
}

type Handler<T> = (args: { data: any; context: any }) => Promise<T>;

/**
 * Wraps a server-function handler so any unhandled error is logged with
 * endpoint, user ID, timestamp, duration, request ID and redacted input —
 * enough to debug without reproducing. The error is rethrown unchanged.
 */
export function withOpLog<T>(endpoint: string, handler: Handler<T>): Handler<T> {
  return async (args) => {
    const requestId = newRequestId();
    const startedAt = Date.now();
    const base: LogContext = {
      event: "scan.request",
      endpoint,
      requestId,
      userId: args?.context?.userId ?? null,
      input: args?.data,
    };
    try {
      const result = await handler(args);
      logInfo({ ...base, event: "scan.success" }, { durationMs: Date.now() - startedAt });
      return result;
    } catch (error) {
      logError({ ...base, event: "scan.failure" }, error, { durationMs: Date.now() - startedAt });
      throw error;
    }
  };
}
