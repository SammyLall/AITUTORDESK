import { requireUser, json, adminEmails } from "@/lib/server";
import { access } from "@/lib/plans";
export const runtime = "nodejs";

/** The signed-in tutor's plan and usage, for the account page and app header. */
export async function GET(req: Request) {
  const who = await requireUser(req);
  if (who instanceof Response) return who;
  const p = who.profile, a = access(p);
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit" }).format(new Date());
  return json({
    email: who.user.email, plan: p.plan, status: p.status, trialEndsAt: p.trial_ends_at,
    active: a.active, pro: a.pro, limit: a.limit, used: p.ai_month === month ? p.ai_used : 0,
    reason: a.reason, hasBilling: !!p.stripe_customer_id, extra: p.ai_extra ?? 0,
    role: (p as any).role || "tutor",
    admin: adminEmails().includes((who.user.email || "").toLowerCase()),
  });
}
