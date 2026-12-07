export type Plan = "trial" | "starter" | "pro" | "none";
export const LIMITS: Record<Plan, number> = { trial: 100, starter: 150, pro: 500, none: 0 };
export const TRIAL_DAYS = 14;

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
  if (priceId === process.env.STRIPE_PRICE_PRO) return "pro";
  if (priceId === process.env.STRIPE_PRICE_STARTER) return "starter";
  return "none";
}
