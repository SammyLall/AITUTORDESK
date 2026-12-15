import { requireAdmin, supabaseAdmin, stripe, json } from "@/lib/server";
import { access, LIMITS, type Profile } from "@/lib/plans";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Row = Profile & { created_at: string; role?: string | null };
const noStore = (body: unknown, status = 200) => {
  const r = json(body, status); r.headers.set("Cache-Control", "no-store"); r.headers.set("X-Robots-Tag", "noindex"); return r;
};

/** Read-only business figures for the owner. Nothing here changes any data. */
export async function GET(req: Request) {
  const who = await requireAdmin(req);
  if (who instanceof Response) { who.headers.set("Cache-Control", "no-store"); return who; }

  const sb = supabaseAdmin();
  // Every profile, a page at a time (Supabase returns at most 1000 rows per request).
  const rows: Row[] = [], parents: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("profiles")
      .select("id,email,plan,status,trial_ends_at,stripe_customer_id,stripe_subscription_id,ai_month,ai_used,ai_extra,created_at,role")
      .order("created_at", { ascending: false }).range(from, from + 999);
    if (error) return noStore({ code: "unavailable", message: "Couldn't read accounts: " + error.message }, 500);
    for (const r of data as Row[]) (r.role === "parent" ? parents : rows).push(r);
    if (!data || data.length < 1000) break;
  }

  const now = new Date();
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit" }).format(now);
  const weekAgo = now.getTime() - 7 * 864e5;
  const c = { total: rows.length, newThisWeek: 0, trialActive: 0, trialEnded: 0, starter: 0, pro: 0, pastDue: 0, cancelled: 0, aiThisMonth: 0 };
  const nearLimit: { email: string | null; plan: string; used: number; limit: number; extra: number }[] = [];
  for (const p of rows) {
    const a = access(p), used = p.ai_month === month ? p.ai_used : 0;
    c.aiThisMonth += used;
    if (new Date(p.created_at).getTime() > weekAgo) c.newThisWeek++;
    if (p.plan === "trial") a.active ? c.trialActive++ : c.trialEnded++;
    else if (a.active && p.plan === "starter") c.starter++;
    else if (a.active && p.plan === "pro") c.pro++;
    else c.cancelled++;
    if (a.active && p.status === "past_due") c.pastDue++;
    if (a.active && a.limit && used >= a.limit * 0.8) nearLimit.push({ email: p.email, plan: p.plan, used, limit: a.limit, extra: p.ai_extra ?? 0 });
  }
  const recent = rows.slice(0, 25).map((p) => {
    const a = access(p);
    return { email: p.email, plan: p.plan, active: a.active, status: p.status, joined: p.created_at,
      used: p.ai_month === month ? p.ai_used : 0, limit: a.limit || LIMITS.trial, extra: p.ai_extra ?? 0 };
  });

  // Money from Stripe. Failures here still return the account figures.
  const key = (process.env.STRIPE_SECRET_KEY || "").trim();
  const money: Record<string, unknown> = { testMode: key.startsWith("sk_test") || key.startsWith("rk_test") };
  try {
    const s = stripe();
    const start = Math.floor(new Date(now.getFullYear(), now.getMonth(), 1).getTime() / 1000);
    const charges = await s.charges.list({ created: { gte: start }, limit: 100 }).autoPagingToArray({ limit: 5000 });
    let taken = 0, refunded = 0, payments = 0;
    for (const ch of charges) if (ch.paid && ch.status === "succeeded") { payments++; taken += ch.amount; refunded += ch.amount_refunded; }
    const subs = await s.subscriptions.list({ status: "active", limit: 100, expand: ["data.discount.coupon"] }).autoPagingToArray({ limit: 5000 });
    let mrr = 0;
    for (const sub of subs) {
      let m = 0;
      for (const it of sub.items.data) {
        const pr = it.price, amt = (pr.unit_amount || 0) * (it.quantity || 1);
        m += pr.recurring?.interval === "year" ? amt / 12 : amt;
      }
      const coupon = (sub as unknown as { discount?: { coupon?: { percent_off?: number | null; amount_off?: number | null } } }).discount?.coupon;
      if (coupon?.percent_off) m *= 1 - coupon.percent_off / 100;
      else if (coupon?.amount_off) m = Math.max(0, m - coupon.amount_off);
      mrr += m;
    }
    const { count: packs } = await sb.from("credit_purchases").select("session_id", { count: "exact", head: true })
      .gte("created_at", new Date(start * 1000).toISOString());
    Object.assign(money, { takenThisMonth: taken, refundedThisMonth: refunded, paymentsThisMonth: payments,
      monthlyRecurring: Math.round(mrr), activeSubscriptions: subs.length, packsThisMonth: packs ?? 0 });
  } catch (e) {
    money.error = "Couldn't reach Stripe: " + (e as Error).message;
  }

  const { count: linkCount } = await sb.from("parent_links").select("id", { count: "exact", head: true });
  const { count: seenCount } = await sb.from("parent_links").select("id", { count: "exact", head: true }).not("last_seen_at", "is", null);
  const { data: reports } = await sb.from("ai_reports").select("email,tool,note,excerpt,created_at").order("created_at", { ascending: false }).limit(20);
  const portal = { parentAccounts: parents.length, links: linkCount ?? 0, linksSeen: seenCount ?? 0 };

  return noStore({ portal, reports: reports || [], generated: now.toISOString(), counts: c, money, recent, nearLimit: nearLimit.sort((a, b) => b.used / b.limit - a.used / a.limit).slice(0, 25) });
}
