import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Verify a Cloudflare Turnstile token server-side.
 * Returns true if valid, false if not.
 */
async function verifyTurnstile(token: string): Promise<boolean> {
  const secretKey = process.env.TURNSTILE_SECRET_KEY;
  if (!secretKey) return true; // Skip verification if not configured (dev mode)
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `secret=${encodeURIComponent(secretKey)}&response=${encodeURIComponent(token)}`,
    });
    const json: any = await res.json();
    return json.success === true;
  } catch {
    return false;
  }
}

export const submitContactMessage = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        name: z.string().trim().min(1).max(100),
        email: z.string().trim().email().max(255),
        message: z.string().trim().min(1).max(4000),
        turnstileToken: z.string().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    // Verify Turnstile token if configured
    if (process.env.TURNSTILE_SECRET_KEY && !data.turnstileToken) {
      return { ok: false as const, error: "Security check required." };
    }
    if (data.turnstileToken) {
      const valid = await verifyTurnstile(data.turnstileToken);
      if (!valid) {
        return { ok: false as const, error: "Security check failed. Please try again." };
      }
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("contact_messages").insert({
      name: data.name,
      email: data.email,
      message: data.message,
    });
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });
