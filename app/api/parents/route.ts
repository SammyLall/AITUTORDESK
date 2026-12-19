import { requireUser, supabaseAdmin, json } from "@/lib/server";
import { access } from "@/lib/plans";
import { cleanComment, cleanEmail, cleanId, cleanSnapshot, MAX_EMAILS_PER_PUPIL, MAX_LINKS_PER_TUTOR } from "@/lib/parents";
export const runtime = "nodejs";

/** The tutor's parent links: who can see which pupil, and when they last looked. */
export async function GET(req: Request) {
  const who = await requireUser(req);
  if (who instanceof Response) return who;
  const { data, error } = await supabaseAdmin().from("parent_links")
    .select("pupil_id,parent_email,created_at,updated_at,last_seen_at").eq("tutor_id", who.user.id);
  if (error) return json({ code: "unavailable", message: "Couldn't load parent access." }, 500);
  const { data: cs } = await supabaseAdmin().from("parent_comments")
    .select("id,pupil_id,parent_email,author,body,created_at,read_at").eq("tutor_id", who.user.id).order("created_at", { ascending: false }).limit(500);
  return json({ links: data || [], comments: cs || [] });
}

/** invite: give a parent email access to a pupil. publish: update what parents see. remove: take access away. */
export async function POST(req: Request) {
  const who = await requireUser(req);
  if (who instanceof Response) return who;
  if ((who.profile as any).role === "parent") return json({ code: "forbidden", message: "Parent accounts can't share pupils." }, 403);
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");
  const pupilId = cleanId(body.pupilId);
  if (!pupilId) return json({ code: "bad_request", message: "Choose a pupil." }, 400);
  const sb = supabaseAdmin(), tid = who.user.id;

  if (action === "remove") {
    const email = cleanEmail(body.email);
    if (!email) return json({ code: "bad_request", message: "That email address doesn't look right." }, 400);
    await sb.from("parent_links").delete().eq("tutor_id", tid).eq("pupil_id", pupilId).eq("parent_email", email);
    return json({ ok: true });
  }
  if (action === "read") {
    await sb.from("parent_comments").update({ read_at: new Date().toISOString() })
      .eq("tutor_id", tid).eq("pupil_id", pupilId).eq("author", "parent").is("read_at", null);
    return json({ ok: true });
  }
  if (action === "reply") {
    const email = cleanEmail(body.email), text = cleanComment(body.body);
    if (!email || !text) return json({ code: "bad_request", message: "Write your reply first (up to 2,000 characters)." }, 400);
    const { data: link } = await sb.from("parent_links").select("id").eq("tutor_id", tid).eq("pupil_id", pupilId).eq("parent_email", email).maybeSingle();
    if (!link) return json({ code: "bad_request", message: "That parent no longer has access." }, 400);
    const { data, error } = await sb.from("parent_comments").insert({ link_id: link.id, tutor_id: tid, pupil_id: pupilId, parent_email: email,
      author: "tutor", body: text, read_at: new Date().toISOString() }).select("id,created_at").single();
    if (error) return json({ code: "unavailable", message: "Couldn't send your reply. Try again." }, 500);
    return json({ ok: true, comment: { id: data.id, pupil_id: pupilId, parent_email: email, author: "tutor", body: text, created_at: data.created_at } });
  }
  if (action === "removeAll") {
    await sb.from("parent_links").delete().eq("tutor_id", tid).eq("pupil_id", pupilId);
    return json({ ok: true });
  }

  if (!access(who.profile).active)
    return json({ code: "subscribe", message: "Choose a plan to keep sharing with parents. Parents can still see what you've already shared." }, 402);
  const snapshot = cleanSnapshot(body.snapshot);
  if (!snapshot) return json({ code: "too_large", message: "This pupil's record is too large to share. Delete some old sessions and try again." }, 400);

  if (action === "invite") {
    const email = cleanEmail(body.email);
    if (!email) return json({ code: "bad_request", message: "That email address doesn't look right." }, 400);
    if (email === (who.user.email || "").toLowerCase()) return json({ code: "bad_request", message: "Use the parent's email address, not your own." }, 400);
    const { count: perPupil } = await sb.from("parent_links").select("id", { count: "exact", head: true }).eq("tutor_id", tid).eq("pupil_id", pupilId);
    const { count: total } = await sb.from("parent_links").select("id", { count: "exact", head: true }).eq("tutor_id", tid);
    const { data: existing } = await sb.from("parent_links").select("id").eq("tutor_id", tid).eq("pupil_id", pupilId).eq("parent_email", email).maybeSingle();
    if (!existing && (perPupil ?? 0) >= MAX_EMAILS_PER_PUPIL) return json({ code: "limit", message: `Up to ${MAX_EMAILS_PER_PUPIL} parent emails per pupil.` }, 400);
    if (!existing && (total ?? 0) >= MAX_LINKS_PER_TUTOR) return json({ code: "limit", message: "You've reached the limit for parent access. Remove some old ones first." }, 400);
    const { error } = await sb.from("parent_links").upsert(
      { tutor_id: tid, pupil_id: pupilId, parent_email: email, snapshot, updated_at: new Date().toISOString() },
      { onConflict: "tutor_id,pupil_id,parent_email" });
    if (error) return json({ code: "unavailable", message: "Couldn't give access. Try again." }, 500);
    return json({ ok: true });
  }
  if (action === "publish") {
    const { error } = await sb.from("parent_links").update({ snapshot, updated_at: new Date().toISOString() }).eq("tutor_id", tid).eq("pupil_id", pupilId);
    if (error) return json({ code: "unavailable", message: "Couldn't update the parent portal." }, 500);
    return json({ ok: true });
  }
  return json({ code: "bad_request", message: "Unknown action." }, 400);
}
