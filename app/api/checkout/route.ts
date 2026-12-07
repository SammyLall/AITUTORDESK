import { requireUser, stripe, supabaseAdmin, json, siteUrl } from "@/lib/server";
export const runtime = "nodejs";

/** Starts a Stripe Checkout for the chosen plan and returns its URL. */
export async function POST(req: Request) {
  const who = await requireUser(req);
  if (who instanceof Response) return who;
  const { plan } = await req.json().catch(() => ({ plan: "" }));
  const price = plan === "pro" ? process.env.STRIPE_PRICE_PRO : plan === "starter" ? process.env.STRIPE_PRICE_STARTER : "";
  if (!price) return json({ code: "bad_request", message: "Choose Starter or Pro." }, 400);
  const s = stripe();
  let customer = who.profile.stripe_customer_id;
  if (!customer) {
    const c = await s.customers.create({ email: who.user.email, metadata: { user_id: who.user.id } });
    customer = c.id;
    await supabaseAdmin().from("profiles").update({ stripe_customer_id: customer }).eq("id", who.user.id);
  }
  const site = siteUrl(req);
  const session = await s.checkout.sessions.create({
    mode: "subscription", customer, client_reference_id: who.user.id,
    line_items: [{ price, quantity: 1 }], allow_promotion_codes: true,
    subscription_data: { metadata: { user_id: who.user.id } },
    success_url: `${site}/account.html?paid=1`, cancel_url: `${site}/account.html`,
  });
  return json({ url: session.url });
}
