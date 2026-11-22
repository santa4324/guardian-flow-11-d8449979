/**
 * User-facing mirror of the password requirements enabled in Supabase Auth.
 * Supabase remains authoritative: this only provides immediate feedback before
 * an Auth request is sent.
 */
export const PASSWORD_REQUIREMENTS =
  "Use at least 8 characters, including a lowercase letter, uppercase letter, number, and symbol.";

export function passwordMeetsRequirements(password: string): boolean {
  return (
    password.length >= 8 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password) &&
    /[^A-Za-z0-9\s]/.test(password)
  );
}
