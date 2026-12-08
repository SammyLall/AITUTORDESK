export type Plan = "trial" | "starter" | "pro" | "none";
export const LIMITS: Record<Plan, number> = { trial: 100, starter: 150, pro: 300, none: 0 };
export const TRIAL_DAYS = 7;

export type Profile = {
  id: string; email: string | null; plan: Plan; status: string | null;
  trial_ends_at: string | null; stripe_customer_id: string | null; stripe_subscription_id: string | null;
  ai_month: string | null; ai_used: number;
};

/** What this tutor can do right now. */
export function access(p: Profile) {
  const now = Date.now();
  if (p.plan === "trial") {
    const ok = !!p.trial_ends_at && new Date(p.trial_ends_at).getTime() > now;
    return { active: ok, plan: "trial" as Plan, limit: LIMITS.trial, pro: ok,
      reason: ok ? "" : "Your free trial has ended. Choose a plan to keep using the AI tools." };
  }
  const paying = ["active", "trialing", "past_due"].includes(p.status || "");
  if ((p.plan === "starter" || p.plan === "pro") && paying)
    return { active: true, plan: p.plan, limit: LIMITS[p.plan], pro: p.plan === "pro", reason: "" };
  return { active: false, plan: "none" as Plan, limit: 0, pro: false,
    reason: "Your subscription isn't active. Choose a plan to keep using the AI tools." };
}

export function planForPrice(priceId: string | undefined | null): Plan {
  if (!priceId) return "none";
  // Each setting may list several price IDs, comma-separated, so tutors on an older price keep their plan.
  const ids = (k: string) => (process.env[k] || "").split(",").map((s) => s.trim()).filter(Boolean);
  if ([...ids("STRIPE_PRICE_PRO"), ...ids("STRIPE_PRICE_PRO_YEARLY")].includes(priceId)) return "pro";
  if (ids("STRIPE_PRICE_STARTER").includes(priceId)) return "starter";
  return "none";
}

/** The price a new subscriber is sent to checkout with: the first ID in each setting. */
export function checkoutPrice(plan: string): string {
  const first = (k: string) => (process.env[k] || "").split(",")[0].trim();
  if (plan === "pro") return first("STRIPE_PRICE_PRO");
  if (plan === "pro_year") return first("STRIPE_PRICE_PRO_YEARLY");
  if (plan === "starter") return first("STRIPE_PRICE_STARTER");
  return "";
}
