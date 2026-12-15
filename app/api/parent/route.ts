import { supabaseAdmin, json } from "@/lib/server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What a signed-in parent may see: the snapshots tutors have shared with their confirmed email address. */
export async function GET(req: Request) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ code: "signin", message: "Please sign in." }, 401);
  const sb = supabaseAdmin();
  const { data, error } = await sb.auth.getUser(token);
  const u = data?.user;
  if (error || !u) return json({ code: "signin", message: "Please sign in again." }, 401);
  const email = (u.email || "").toLowerCase();
  if (!email || !u.email_confirmed_at) return json({ code: "confirm", message: "Confirm your email address first, using the link we sent you." }, 403);
  const { data: rows, error: e2 } = await sb.from("parent_links").select("id,snapshot,updated_at").eq("parent_email", email).order("updated_at", { ascending: false });
  if (e2) return json({ code: "unavailable", message: "Couldn't load your child's record. Try again shortly." }, 500);
  if (rows?.length) await sb.from("parent_links").update({ last_seen_at: new Date().toISOString() }).eq("parent_email", email);
  const res = json({ email, children: (rows || []).map((r) => ({ id: r.id, ...(r.snapshot as object), updatedAt: r.updated_at })) });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
