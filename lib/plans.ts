export type Plan = "trial" | "starter" | "pro" | "none";
export const LIMITS: Record<Plan, number> = { trial: 100, starter: 150, pro: 300, none: 0 };
export const TRIAL_DAYS = 7;

export type Profile = {
  id: string; email: string | null; plan: Plan; status: string | null;
  trial_ends_at: string | null; stripe_customer_id: string | null; stripe_subscription_id: string | null;
  ai_month: string | null; ai_used: number;
  ai_extra?: number | null;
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
  // The *_CURRENT settings hold today's prices; the older settings keep earlier subscribers on their plan.
  const ids = (k: string) => (process.env[k] || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (["STRIPE_PRICE_PRO_CURRENT", "STRIPE_PRICE_PRO", "STRIPE_PRICE_PRO_YEARLY"].some((k) => ids(k).includes(priceId))) return "pro";
  if (["STRIPE_PRICE_STARTER_CURRENT", "STRIPE_PRICE_STARTER"].some((k) => ids(k).includes(priceId))) return "starter";
  return "none";
}

/** The price a new subscriber is sent to checkout with: the first ID in each setting. */
export function checkoutPrice(plan: string): string {
  const first = (...ks: string[]) => { for (const k of ks) { const v = (process.env[k] || "").split(",")[0].trim(); if (v) return v; } return ""; };
  if (plan === "pro") return first("STRIPE_PRICE_PRO_CURRENT", "STRIPE_PRICE_PRO");
  if (plan === "pro_year") return first("STRIPE_PRICE_PRO_YEARLY");
  if (plan === "starter") return first("STRIPE_PRICE_STARTER_CURRENT", "STRIPE_PRICE_STARTER");
  return "";
}

/** Extra AI request packs, bought once and used after the monthly allowance runs out. They don't expire. */
export const PACKS: Record<string, { credits: number; pence: number; label: string }> = {
  extra100: { credits: 100, pence: 299, label: "100 extra AI requests" },
  extra300: { credits: 300, pence: 799, label: "300 extra AI requests" },
};
