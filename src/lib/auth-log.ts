import { logAuthFailure } from "./observability.functions";

type Step = Parameters<typeof logAuthFailure>[0] extends never ? string : string;

/**
 * Fire-and-forget: report an auth-flow failure to the server log.
 * Never blocks or breaks the UI, never sends the password.
 */
export function reportAuthFailure(input: {
  step:
    | "sign_in"
    | "sign_up"
    | "sign_out"
    | "password_reset_request"
    | "password_reset_complete"
    | "email_verification"
    | "session_restore";
  message: string;
  code?: string;
  status?: number;
  email?: string;
  userId?: string;
}) {
  try {
    void logAuthFailure({
      data: {
        ...input,
        route: typeof window !== "undefined" ? window.location.pathname : undefined,
      },
    }).catch(() => {});
  } catch {
    /* logging must never break auth */
  }
}

export type AuthStep = Step;
