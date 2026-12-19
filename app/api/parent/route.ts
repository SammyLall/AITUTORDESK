import { supabaseAdmin, json } from "@/lib/server";
import { cleanComment } from "@/lib/parents";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The signed-in parent's confirmed email, or a reply explaining why not. */
async function parentEmail(req: Request): Promise<string | Response> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ code: "signin", message: "Please sign in." }, 401);
  const { data, error } = await supabaseAdmin().auth.getUser(token);
  const u = data?.user;
  if (error || !u) return json({ code: "signin", message: "Please sign in again." }, 401);
  const email = (u.email || "").toLowerCase();
  if (!email || !u.email_confirmed_at) return json({ code: "confirm", message: "Confirm your email address first, using the link we sent you." }, 403);
  return email;
}

/** What a signed-in parent may see: the snapshots tutors have shared with their confirmed email address, and their comments. */
export async function GET(req: Request) {
  const email = await parentEmail(req);
  if (email instanceof Response) return email;
  const sb = supabaseAdmin();
  const { data: rows, error: e2 } = await sb.from("parent_links").select("id,snapshot,updated_at").eq("parent_email", email).order("updated_at", { ascending: false });
  if (e2) return json({ code: "unavailable", message: "Couldn't load your child's record. Try again shortly." }, 500);
  if (rows?.length) await sb.from("parent_links").update({ last_seen_at: new Date().toISOString() }).eq("parent_email", email);
  const ids = (rows || []).map((r) => r.id);
  const { data: cs } = ids.length
    ? await sb.from("parent_comments").select("id,link_id,author,body,created_at").in("link_id", ids).order("created_at", { ascending: true }).limit(1000)
    : { data: [] as any[] };
  const res = json({ email, children: (rows || []).map((r) => {
    const snap = { ...(r.snapshot as any) };
    // Older copies may still hold scores; parents never see them.
    if (Array.isArray(snap.sessions)) snap.sessions = snap.sessions.map(({ score, ...rest }: any) => rest);
    return { id: r.id, ...snap, updatedAt: r.updated_at,
      comments: (cs || []).filter((c) => c.link_id === r.id).map(({ id, author, body, created_at }) => ({ id, author, body, at: created_at })) };
  }) });
  res.headers.set("Cache-Control", "no-store");
  return res;
}

/** A parent leaves a comment for the tutor about one child. */
export async function POST(req: Request) {
  const email = await parentEmail(req);
  if (email instanceof Response) return email;
  const b = await req.json().catch(() => ({}));
  const body = cleanComment(b.body);
  if (!body) return json({ code: "bad_request", message: "Write your comment first (up to 2,000 characters)." }, 400);
  const sb = supabaseAdmin();
  const { data: link } = await sb.from("parent_links").select("id,tutor_id,pupil_id").eq("id", String(b.childId || "")).eq("parent_email", email).maybeSingle();
  if (!link) return json({ code: "forbidden", message: "You can't comment on this record." }, 403);
  const since = new Date(Date.now() - 864e5).toISOString();
  const { count } = await sb.from("parent_comments").select("id", { count: "exact", head: true }).eq("parent_email", email).eq("author", "parent").gte("created_at", since);
  if ((count ?? 0) >= 20) return json({ code: "rate_limited", message: "You've sent a lot of comments today. Please try again tomorrow, or email your tutor." }, 429);
  const { data, error } = await sb.from("parent_comments").insert({ link_id: link.id, tutor_id: link.tutor_id, pupil_id: link.pupil_id, parent_email: email, author: "parent", body })
    .select("id,created_at").single();
  if (error) return json({ code: "unavailable", message: "Couldn't send your comment. Try again." }, 500);
  return json({ ok: true, comment: { id: data.id, author: "parent", body, at: data.created_at } });
}
