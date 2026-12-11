/**
 * Minimal admin protection: one shared password (ADMIN_PASSWORD).
 * Signing in sets an httpOnly cookie holding an HMAC derived from the
 * password, so changing the password signs everyone out.
 *
 * - Production with no ADMIN_PASSWORD: admin is locked (nobody can sign in).
 * - Development with no ADMIN_PASSWORD: admin stays open, as before.
 */
export const ADMIN_COOKIE = "qbank_admin";
export const SESSION_DAYS = 30;

const password = () => process.env.ADMIN_PASSWORD ?? "";

export function authMode(): "open" | "locked" | "password" {
  if (password()) return "password";
  return process.env.NODE_ENV === "production" ? "locked" : "open";
}

async function hmac(key: string, message: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(message));
  return Buffer.from(sig).toString("base64url");
}

/** Equal-time comparison so the check doesn't leak how much matched. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function sessionToken(): Promise<string> {
  return hmac(password(), "qbank-admin-session-v1");
}

export async function isValidSession(cookieValue: string | undefined): Promise<boolean> {
  const mode = authMode();
  if (mode === "open") return true;
  if (mode === "locked" || !cookieValue) return false;
  return same(cookieValue, await sessionToken());
}

export async function checkPassword(attempt: string): Promise<boolean> {
  if (authMode() !== "password") return false;
  // Compare HMACs so both sides have the same length.
  return same(await hmac(attempt, "pw"), await hmac(password(), "pw"));
}
