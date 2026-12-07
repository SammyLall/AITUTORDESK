/* Tutor Desk app adapter.
   The app page was first built to run inside Claude, where it asks for capabilities with claude.use(name).
   This file provides the same capabilities using Tutor Desk's own server, Supabase and the browser:
   sample (AI), db (records), user (who is signed in) and downloads (saving files). */
(function () {
  const ready = (async () => {
    const s = await TD.requireSignIn();
    if (!s) throw new Error("signin");
    return { sb: await TD.client(), uid: s.user.id };
  })();

  function err(code, message, extra) { const e = new Error(message); e.code = code; return Object.assign(e, extra || {}); }
  async function b64(blob) {
    const buf = new Uint8Array(await blob.arrayBuffer()); let s = "";
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  }

  /* ---- banner for plan limits ---- */
  function banner(msg) {
    let b = document.getElementById("td-banner");
    if (!b) {
      b = document.createElement("div"); b.id = "td-banner"; b.setAttribute("role", "status");
      b.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:20;max-width:min(640px,92vw);background:#1d1f24;color:#fff;padding:14px 16px;border-radius:12px;box-shadow:0 10px 30px #0006;display:flex;gap:12px;align-items:center;flex-wrap:wrap;font:16px/1.4 'Atkinson Hyperlegible',sans-serif";
      document.body.appendChild(b);
    }
    b.innerHTML = "";
    const t = document.createElement("span"); t.textContent = msg; t.style.flex = "1 1 240px";
    const a = document.createElement("a"); a.href = "/account.html"; a.textContent = "See plans";
    a.style.cssText = "background:#ffd60a;color:#1d1f24;font-weight:700;padding:8px 14px;border-radius:8px;text-decoration:none";
    const x = document.createElement("button"); x.textContent = "×"; x.setAttribute("aria-label", "Close");
    x.style.cssText = "background:none;border:0;color:#fff;font-size:22px;cursor:pointer"; x.onclick = () => b.remove();
    b.append(t, a, x);
  }

  /* ---- sample: ask the AI ---- */
  async function sample(input, opts) {
    opts = opts || {};
    const messages = typeof input === "string" ? [{ role: "user", content: input }] : input;
    const images = opts.images ? await Promise.all(opts.images.map(async b => ({ type: b.type || "image/jpeg", data: await b64(b) }))) : [];
    let res;
    try {
      res = await fetch("/api/ai", { method: "POST", signal: opts.signal,
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + await TD.token() },
        body: JSON.stringify({ messages, images, tier: opts.modelTier || "default", feature: opts.feature || "" }) });
    } catch (e) { if (e.name === "AbortError") throw e; throw err("unavailable", "You seem to be offline. Try again."); }
    if (!res.ok) {
      let j = {}; try { j = await res.json(); } catch (e) {}
      if (res.status === 401) { location.href = "/login.html?next=/app"; }
      if (["subscribe", "upgrade", "limit"].includes(j.code)) banner(j.message);
      throw err(res.status === 429 && j.code === "busy" ? "rate_limited" : (j.code || "unavailable"), j.message || "The AI didn't respond.");
    }
    const reader = res.body.getReader(), dec = new TextDecoder(); let text = "";
    try {
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        const delta = dec.decode(value, { stream: true }); text += delta;
        if (opts.onText) opts.onText({ text, delta });
      }
    } catch (e) {
      if (e.name === "AbortError") { e.text = text; throw e; }
      throw err("unavailable", "The connection dropped.", { text });
    }
    return { text, truncated: false };
  }
  sample.limits = async () => ({ images: true });

  /* ---- db: the page's document store, kept in Supabase's records table ---- */
  function makeDb(sb, uid) {
    const fail = (e) => err(/quota/i.test(e.message || "") ? "quota_exceeded" : "unavailable", e.message || "Database error");
    async function getRow(coll, id) {
      const { data, error } = await sb.from("records").select("data").eq("coll", coll).eq("id", id).maybeSingle();
      if (error) throw fail(error);
      return { id, exists: !!data, data: () => (data ? data.data : undefined), metadata: { fromCache: false, hasPendingWrites: false } };
    }
    async function setRow(coll, id, value) {
      const { error } = await sb.from("records").upsert({ user_id: uid, coll, id, data: value, updated_at: new Date().toISOString() });
      if (error) throw fail(error);
    }
    async function delRow(coll, id) {
      const { error } = await sb.from("records").delete().eq("coll", coll).eq("id", id);
      if (error) throw fail(error);
    }
    function collection(coll) {
      return {
        path: coll,
        async get() {
          const { data, error } = await sb.from("records").select("id,data").eq("coll", coll);
          if (error) throw fail(error);
          const docs = data.map(r => ({ id: r.id, exists: true, data: () => r.data, metadata: { fromCache: false, hasPendingWrites: false } }));
          return { docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: { fromCache: false, hasPendingWrites: false } };
        },
        doc(id) { id = id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)); return { id, path: coll + "/" + id, get: () => getRow(coll, id), set: v => setRow(coll, id, v), delete: () => delRow(coll, id) }; },
      };
    }
    const profile = { id: "profile", get: () => getRow("_profile", "main"), set: v => setRow("_profile", "main", v), collection };
    return { doc(path) { if (/^data\/users\/[^/]+\/profile$/.test(path)) return profile; throw new TypeError("Unsupported path: " + path); }, collection };
  }

  /* ---- downloads: save a generated file ---- */
  const downloads = {
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data]);
      const url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      return { status: "saved" };
    },
  };

  window.claude = {
    async use(name) {
      let r; try { r = await ready; } catch (e) { return null; }
      if (name === "sample") return sample;
      if (name === "db") return makeDb(r.sb, r.uid);
      if (name === "user") return { id: async () => r.uid };
      if (name === "downloads") return downloads;
      return null;
    },
  };

  /* ---- account link and plan label in the header ---- */
  window.addEventListener("DOMContentLoaded", async () => {
    const top = document.querySelector(".top"); if (!top) return;
    const a = document.createElement("a"); a.href = "/account.html"; a.textContent = "Account"; a.className = "tdacct";
    a.style.cssText = "align-self:center;background:#fff;color:#c4161c;font-weight:700;text-decoration:none;padding:10px 16px;border-radius:99px;white-space:nowrap";
    top.appendChild(a);
    try {
      const me = await TD.api("/api/me");
      window.TD_ACCOUNT = me;
      if (me.plan === "trial" && me.active) {
        const days = Math.max(0, Math.ceil((new Date(me.trialEndsAt) - Date.now()) / 864e5));
        a.textContent = `Trial: ${days} day${days === 1 ? "" : "s"} left · Upgrade`;
      } else if (!me.active) { a.textContent = "Choose a plan"; banner(me.reason); }
    } catch (e) {}
  });
})();
