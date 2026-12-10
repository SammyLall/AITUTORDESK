import Stripe from "stripe";
import { stripe, supabaseAdmin, json } from "@/lib/server";
import { planForPrice, PACKS } from "@/lib/plans";
export const runtime = "nodejs";

/** Keeps each tutor's plan in step with Stripe. Point a Stripe webhook at /api/stripe-webhook. */
export async function POST(req: Request) {
  const sig = req.headers.get("stripe-signature") || "";
  const raw = await req.text();
  let event: Stripe.Event;
  try { event = stripe().webhooks.constructEvent(raw, sig, (process.env.STRIPE_WEBHOOK_SECRET || "").trim()); }
  catch { return json({ message: "Bad signature" }, 400); }
  const db = supabaseAdmin();

  async function syncSubscription(sub: Stripe.Subscription, userId?: string | null) {
    const price = sub.items.data[0]?.price?.id;
    const ended = ["canceled", "incomplete_expired", "unpaid"].includes(sub.status);
    const update = { plan: ended ? "none" : planForPrice(price), status: sub.status,
      stripe_subscription_id: sub.id, stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer.id };
    const q = db.from("profiles").update(update);
    const { error } = userId ? await q.eq("id", userId) : await q.eq("stripe_customer_id", update.stripe_customer_id);
    if (error) throw error;
  }

  try {
    if (event.type === "checkout.session.completed") {
      const s = event.data.object as Stripe.Checkout.Session;
      if (s.mode === "payment" && s.metadata?.kind === "extra_requests") {
        const packInfo = PACKS[s.metadata.pack || ""];
        const uid = s.metadata.user_id || s.client_reference_id;
        if (packInfo && uid && s.payment_status === "paid") {
          const { error } = await supabaseAdmin().rpc("add_ai_credits", { uid, sid: s.id, n: packInfo.credits });
          if (error) throw error;
        }
      } else if (s.subscription) await syncSubscription(await stripe().subscriptions.retrieve(s.subscription as string), s.client_reference_id);
    } else if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      // Events can arrive out of order, so always read the subscription's current state from Stripe.
      const snap = event.data.object as Stripe.Subscription;
      const sub = await stripe().subscriptions.retrieve(snap.id);
      await syncSubscription(sub, (sub.metadata && sub.metadata.user_id) || null);
    }
  } catch (e) {
    return json({ message: "Sync failed" }, 500);
  }
  return json({ received: true });
}
