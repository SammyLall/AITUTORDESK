import { requireUser, supabaseAdmin, json } from "@/lib/server";
export const runtime = "nodejs";

/** A tutor reports a mistake in an AI result. The owner sees these on the admin page. */
export async function POST(req: Request) {
  const who = await requireUser(req);
  if (who instanceof Response) return who;
  const b = await req.json().catch(() => ({}));
  const note = String(b.note || "").trim().slice(0, 2000);
  if (note.length < 3) return json({ code: "bad_request", message: "Say briefly what was wrong." }, 400);
  const sb = supabaseAdmin();
  const since = new Date(Date.now() - 864e5).toISOString();
  const { count } = await sb.from("ai_reports").select("id", { count: "exact", head: true }).eq("user_id", who.user.id).gte("created_at", since);
  if ((count ?? 0) >= 30) return json({ code: "rate_limited", message: "Thanks, you've sent a lot of reports today. Try again tomorrow." }, 429);
  const { error } = await sb.from("ai_reports").insert({ user_id: who.user.id, email: who.user.email, tool: String(b.tool || "").slice(0, 40),
    note, excerpt: String(b.excerpt || "").slice(0, 4000) });
  if (error) return json({ code: "unavailable", message: "Couldn't send your report. Try again." }, 500);
  return json({ ok: true });
}
