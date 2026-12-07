import { requireUser, stripe, supabaseAdmin, json } from "@/lib/server";
export const runtime = "nodejs";

/** Cancels any subscription and permanently deletes the tutor's account and records. */
export async function POST(req: Request) {
  const who = await requireUser(req);
  if (who instanceof Response) return who;
  const { confirm } = await req.json().catch(() => ({ confirm: "" }));
  if (confirm !== "DELETE") return json({ code: "bad_request", message: "Type DELETE to confirm." }, 400);
  const db = supabaseAdmin(), id = who.user.id;
  if (who.profile.stripe_subscription_id) {
    try { await stripe().subscriptions.cancel(who.profile.stripe_subscription_id); } catch { /* already cancelled */ }
  }
  await db.from("records").delete().eq("user_id", id);
  await db.from("profiles").delete().eq("id", id);
  const { error } = await db.auth.admin.deleteUser(id);
  if (error) return json({ code: "unavailable", message: "Couldn't finish deleting. Email us and we'll do it within 30 days." }, 500);
  return json({ deleted: true });
}
