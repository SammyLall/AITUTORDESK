import { createClient, SupabaseClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import type { Profile } from "./plans";

let admin: SupabaseClient | null = null;
/** Supabase client with the service role key. Server only: never send this key to the browser. */
export function supabaseAdmin() {
  if (!admin) admin = createClient((process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim(), (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim(), {
    auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

let stripeClient: Stripe | null = null;
export function stripe() {
  if (!stripeClient) stripeClient = new Stripe((process.env.STRIPE_SECRET_KEY || "").trim());
  return stripeClient;
}

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** Reads the signed-in tutor from the Authorization header and loads their profile. */
export async function requireUser(req: Request): Promise<{ user: { id: string; email?: string }; profile: Profile } | Response> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ code: "signin", message: "Please sign in." }, 401);
  const sb = supabaseAdmin();
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) return json({ code: "signin", message: "Please sign in again." }, 401);
  const { data: profile, error: pe } = await sb.from("profiles").select("*").eq("id", data.user.id).single();
  if (pe || !profile) return json({ code: "unavailable", message: "Your account profile wasn't found." }, 500);
  return { user: { id: data.user.id, email: data.user.email }, profile: profile as Profile };
}

export function siteUrl(req: Request) {
  // PUBLIC_SITE_URL is the main web address (the custom domain); SITE_URL is the older setting.
  return (process.env.PUBLIC_SITE_URL || process.env.SITE_URL || new URL(req.url).origin).trim().replace(/\/$/, "");
}
