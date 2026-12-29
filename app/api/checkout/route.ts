import { requireUser, stripe, supabaseAdmin, json, siteUrl } from "@/lib/server";
import { checkoutPrice, PACKS, access } from "@/lib/plans";
export const runtime = "nodejs";

/** Starts a Stripe Checkout for the chosen plan and returns its URL. */
export async function POST(req: Request) {
  const who = await requireUser(req);
  if (who instanceof Response) return who;
  const { plan, pack } = await req.json().catch(() => ({ plan: "", pack: "" }));
  const packInfo = pack ? PACKS[String(pack)] : undefined;
  if (pack && !packInfo) return json({ code: "bad_request", message: "Choose a pack of extra requests." }, 400);
  if (packInfo) {
    const a = access(who.profile);
    if (!a.active || who.profile.plan === "trial") return json({ code: "subscribe", message: "Extra AI requests are for Starter and Pro subscribers. Choose a plan first." }, 402);
  }
  const price = packInfo ? "" : checkoutPrice(String(plan || ""));
  if (!packInfo && !price) return json({ code: "bad_request", message: "Choose Starter, Pro or Pro yearly." }, 400);
  const s = stripe();
  let customer = who.profile.stripe_customer_id;
  if (customer) {
    // A customer saved from test mode (or deleted in Stripe) doesn't exist in live mode: start a fresh one.
    try { const c = await s.customers.retrieve(customer); if ((c as { deleted?: boolean }).deleted) customer = null; }
    catch { customer = null; }
  }
  if (!customer) {
    const c = await s.customers.create({ email: who.user.email, metadata: { user_id: who.user.id } });
    customer = c.id;
    await supabaseAdmin().from("profiles").update({ stripe_customer_id: customer }).eq("id", who.user.id);
  }
  const site = siteUrl(req);
  if (packInfo) {
    // A one-off payment; the webhook adds the requests once Stripe confirms it.
    const one = await s.checkout.sessions.create({
      mode: "payment", customer, client_reference_id: who.user.id,
      line_items: [{ quantity: 1, price_data: { currency: "gbp", unit_amount: packInfo.pence, product_data: { name: packInfo.label, description: "Used after your monthly allowance runs out. They don't expire." } } }],
      metadata: { kind: "extra_requests", pack: String(pack), user_id: who.user.id },
      success_url: `${site}/account.html?extra=1`, cancel_url: `${site}/account.html`,
    });
    return json({ url: one.url });
  }
  const session = await s.checkout.sessions.create({
    mode: "subscription", customer, client_reference_id: who.user.id,
    line_items: [{ price, quantity: 1 }], allow_promotion_codes: true,
    subscription_data: { metadata: { user_id: who.user.id } },
    success_url: `${site}/account.html?paid=1`, cancel_url: `${site}/account.html`,
  });
  return json({ url: session.url });
}
