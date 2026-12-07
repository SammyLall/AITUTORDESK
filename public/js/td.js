/* Shared by login, account and the app: starts Supabase and talks to Tutor Desk's server. */
window.TD = (function () {
  let clientPromise = null;
  function client() {
    if (!clientPromise) clientPromise = fetch("/api/config").then(r => r.json()).then(c => {
      if (!c.url || !c.anonKey) throw new Error("Supabase isn't configured on the server.");
      return window.supabase.createClient(c.url, c.anonKey, { auth: { persistSession: true, detectSessionInUrl: true, flowType: "implicit" } });
    });
    return clientPromise;
  }
  async function session() { const sb = await client(); const { data } = await sb.auth.getSession(); return data.session; }
  async function token() { const s = await session(); return s ? s.access_token : ""; }
  async function api(path, opts = {}) {
    const res = await fetch(path, { ...opts, headers: { "Content-Type": "application/json", ...(opts.headers || {}), Authorization: "Bearer " + await token() } });
    let body = {}; try { body = await res.json(); } catch (e) {}
    if (!res.ok) { const err = new Error(body.message || "Something went wrong."); err.status = res.status; err.code = body.code; throw err; }
    return body;
  }
  async function requireSignIn() {
    const s = await session();
    if (!s) { location.href = "/login.html?next=" + encodeURIComponent(location.pathname); return null; }
    return s;
  }
  async function signOut() { const sb = await client(); await sb.auth.signOut(); location.href = "/"; }
  return { client, session, token, api, requireSignIn, signOut };
})();
