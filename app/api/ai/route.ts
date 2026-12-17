import { requireUser, supabaseAdmin, json } from "@/lib/server";
import { access } from "@/lib/plans";

export const runtime = "nodejs";
export const maxDuration = 300;

type Msg = { role: "user" | "assistant"; content: string };
type Img = { type: string; data: string };
const IMG_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/** Sends a conversation to Anthropic and streams the reply back as plain text. */
export async function POST(req: Request) {
  const who = await requireUser(req);
  if (who instanceof Response) return who;
  const a = access(who.profile);
  if (!a.active) return json({ code: "subscribe", message: a.reason }, 402);

  let body: { messages?: Msg[]; images?: Img[]; tier?: string; feature?: string };
  try { body = await req.json(); } catch { return json({ code: "bad_request", message: "Invalid request." }, 400); }
  const messages = (body.messages || []).filter(m => (m.role === "user" || m.role === "assistant") && typeof m.content === "string");
  if (!messages.length || messages[messages.length - 1].role !== "user")
    return json({ code: "bad_request", message: "The last message must be from the user." }, 400);
  // Long requests cost far more than a normal one, so keep them to a size the tools actually need (about 30,000 words).
  if (JSON.stringify(messages).length > 150_000)
    return json({ code: "too_long", message: "That's too long to send in one go. Shorten the text or start a new chat." }, 413);
  const images = (body.images || []).filter(i => IMG_TYPES.includes(i.type) && typeof i.data === "string").slice(0, 4);
  if (body.feature === "prep" && !a.pro)
    return json({ code: "upgrade", message: "Week prep is part of the Pro plan. Upgrade on your account page." }, 403);

  // Count the request against this month's allowance (atomic, in the database).
  const { data: used, error } = await supabaseAdmin().rpc("use_ai", { uid: who.user.id, lim: a.limit });
  if (error) return json({ code: "unavailable", message: "Couldn't check your allowance. Try again." }, 500);
  if (used === -1) return json({ code: "limit", message: who.profile.plan === "trial" ? `You've used all ${a.limit} AI requests in your trial. Choose a plan to keep going.` : `You've used all ${a.limit} AI requests this month. Buy extra requests on your account page, or they reset on the 1st.` }, 429);

  if (images.length) {
    const last = messages[messages.length - 1];
    (messages as unknown[])[messages.length - 1] = { role: "user", content: [
      ...images.map(i => ({ type: "image", source: { type: "base64", media_type: i.type, data: i.data } })),
      { type: "text", text: last.content },
    ] };
  }
  const complex = body.tier === "complex";
  const upstream = await fetch((process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com") + "/v1/messages", {
    method: "POST",
    headers: { "x-api-key": (process.env.ANTHROPIC_API_KEY || "").trim(), "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: (complex && process.env.ANTHROPIC_MODEL_COMPLEX) || process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
      max_tokens: complex ? 24000 : 16000, stream: true, messages,
    }),
    signal: req.signal,
  });
  if (!upstream.ok || !upstream.body) {
    const status = upstream.status === 429 || upstream.status === 529 ? 429 : 502;
    return json({ code: status === 429 ? "busy" : "unavailable", message: status === 429 ? "The AI is busy. Try again in a moment." : "The AI service didn't respond. Try again." }, status);
  }

  // Turn Anthropic's event stream into a plain stream of text.
  const enc = new TextEncoder(), dec = new TextDecoder();
  const reader = upstream.body.getReader();
  // The model may think before it writes, and that thinking counts towards max_tokens, so the limits above are generous.
  let buf = "", stop = "";
  const stream = new ReadableStream({
    async pull(ctrl) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          if (stop === "max_tokens") ctrl.enqueue(enc.encode("\n\n*(This stopped early because it got very long. Ask for the rest with the box below.)*"));
          ctrl.close(); return;
        }
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() || "";
        let sent = false;
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          try {
            const ev = JSON.parse(line.slice(5));
            if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") { ctrl.enqueue(enc.encode(ev.delta.text)); sent = true; }
            if (ev.type === "message_delta" && ev.delta?.stop_reason) stop = ev.delta.stop_reason;
            if (ev.type === "error") { ctrl.error(new Error(ev.error?.message || "AI error")); return; }
          } catch { /* ignore keep-alive lines */ }
        }
        if (sent) return;
      }
    },
    cancel() { reader.cancel().catch(() => {}); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
