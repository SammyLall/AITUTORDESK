import { requireUser, stripe, json, siteUrl } from "@/lib/server";
export const runtime = "nodejs";

/** Opens Stripe's billing portal so the tutor can change plan, update their card or cancel. */
export async function POST(req: Request) {
  const who = await requireUser(req);
  if (who instanceof Response) return who;
  if (!who.profile.stripe_customer_id) return json({ code: "no_billing", message: "You don't have a subscription yet." }, 400);
  try { const c = await stripe().customers.retrieve(who.profile.stripe_customer_id); if ((c as { deleted?: boolean }).deleted) throw new Error("deleted"); }
  catch { return json({ code: "no_billing", message: "You don't have a subscription yet. Choose a plan first." }, 400); }
  const session = await stripe().billingPortal.sessions.create({ customer: who.profile.stripe_customer_id, return_url: `${siteUrl(req)}/account.html` });
  return json({ url: session.url });
}
