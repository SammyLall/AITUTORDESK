/** Shared checks for the parent portal. */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const MAX_SNAPSHOT_BYTES = 300_000;
export const MAX_EMAILS_PER_PUPIL = 4;
export const MAX_LINKS_PER_TUTOR = 300;

export function cleanEmail(e: unknown) {
  const s = String(e || "").trim().toLowerCase();
  return EMAIL_RE.test(s) && s.length <= 200 ? s : "";
}
export function cleanId(id: unknown) {
  const s = String(id || "");
  return /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : "";
}
/** Keeps only the fields the parent page shows, so nothing else in a pupil record can leak. */
export function cleanSnapshot(x: unknown) {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, any>;
  const str = (v: unknown, n = 300) => (typeof v === "string" ? v.slice(0, n) : v == null ? "" : String(v).slice(0, n));
  const num = (v: unknown) => (Number.isFinite(+(v as number)) ? +(v as number) : 0);
  const p = o.pupil || {}, t = o.tutor || {};
  const snap = {
    v: 1,
    pupil: { name: str(p.name, 80), subject: str(p.subject, 80), level: str(p.level, 80), board: str(p.board, 80), current: str(p.current, 40), target: str(p.target, 40) },
    tutor: { name: str(t.name, 120), email: str(t.email, 200) },
    sessions: (Array.isArray(o.sessions) ? o.sessions : []).slice(0, 300).map((s: any) => ({
      date: str(s.date, 10), mins: num(s.mins), topic: str(s.topic, 300), next: str(s.next, 500), notes: str(s.notes, 1500) })),
    updates: (Array.isArray(o.updates) ? o.updates : []).slice(0, 100).map((u: any) => ({ date: str(u.date, 10), title: str(u.title, 200), body: str(u.body, 6000) })),
    invoices: (Array.isArray(o.invoices) ? o.invoices : []).slice(0, 200).map((i: any) => ({
      no: str(i.no, 30), date: str(i.date, 10), due: str(i.due, 10), total: num(i.total), paid: !!i.paid, paidOn: str(i.paidOn, 10) })),
    pay: str(o.pay, 500),
    updatedAt: new Date().toISOString(),
  };
  return JSON.stringify(snap).length <= MAX_SNAPSHOT_BYTES ? snap : null;
}

export const MAX_COMMENT = 2000;
export function cleanComment(x: unknown) {
  const s = String(x || "").replace(/\r\n/g, "\n").trim();
  return s.length >= 1 && s.length <= MAX_COMMENT ? s : "";
}
