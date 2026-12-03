/* Supabase connection: sign-in, profile, and a cloud version of the DB wrapper (same API as db.js).
   Projects, connections and photos live in Supabase behind row-level security. The key below is the public (publishable) key. */
window.CLOUD = (() => {
  const URL_ = 'https://eqrnncdjtjichrqaurbf.supabase.co', KEY = 'sb_publishable_nnHdytEt6TESDejhdt_pJA__Tw7B2QC', BUCKET = 'photos';
  const sb = window.supabase.createClient(URL_, KEY, { auth: { flowType: 'implicit', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true, storageKey: 'i5-signoff-auth' } });
  const ver = new Map();               // row id -> updated_at we last read (optimistic concurrency)
  const known = new Set();             // rows known to exist on the server
  const tbl = s => s === 'projects' ? 'projects' : s === 'connections' ? 'connections' : null;
  const fail = (e, what) => { const err = new Error(friendly(e, what)); err.raw = e; throw err; };
  function friendly(e, what) {
    const m = (e && (e.message || e.error_description)) || String(e);
    if (/row-level security|violates row/i.test(m)) return 'Your role is not allowed to do that (' + what + ').';
    return m;
  }
  const keep = (id, row) => { known.add(id); ver.set(id, row.updated_at); };
  const adopt = (target, data) => { Object.keys(target).forEach(k => delete target[k]); Object.assign(target, data); };

  const DBC = {
    async open() {},
    async get(s, k) {
      if (s === 'kv') { try { return JSON.parse(localStorage.getItem('kv:' + k)); } catch (e) { return null; } }
      if (s === 'blobs') {
        const { data, error } = await sb.storage.from(BUCKET).download(k);
        if (error || !data) return undefined;
        return { id: k, blob: data };
      }
      const { data, error } = await sb.from(tbl(s)).select('id,data,updated_at').eq('id', k).maybeSingle();
      if (error) fail(error, 'read');
      if (!data) return undefined; keep(k, data); return data.data;
    },
    async all(s) {
      if (s === 'kv') return [];
      const { data, error } = await sb.from(tbl(s)).select('id,data,updated_at').order('created_at', { ascending: false });
      if (error) fail(error, 'read');
      return data.map(r => { keep(r.id, r); return r.data; });
    },
    async byProject(id) {
      const { data, error } = await sb.from('connections').select('id,data,updated_at').eq('project_id', id).order('created_at');
      if (error) fail(error, 'read');
      return data.map(r => { keep(r.id, r); return r.data; });
    },
    async put(s, v, k) {
      if (s === 'kv') { localStorage.setItem('kv:' + k, JSON.stringify(v)); return; }
      if (s === 'blobs') {
        const { error } = await sb.storage.from(BUCKET).upload(v.id, v.blob, { contentType: v.blob.type || 'image/jpeg', upsert: false });
        if (error && !/already exists|Duplicate/i.test(error.message)) fail(error, 'upload');
        return;
      }
      const t = tbl(s), id = v.id; let row;
      if (known.has(id)) {
        let q = sb.from(t).update({ data: v }).eq('id', id); if (ver.get(id)) q = q.eq('updated_at', ver.get(id));
        const { data, error } = await q.select('id,data,updated_at');
        if (error) fail(error, 'save');
        if (!data.length) { throw new Error('Someone else changed this record while you had it open (or your role may not edit it). Reload the page and try again.'); }
        row = data[0];
      } else {
        const body = { id, data: v }; if (s === 'connections') body.project_id = v.projectId;
        const { data, error } = await sb.from(t).insert(body).select('id,data,updated_at');
        if (error) {
          if (error.code === '23505') { known.add(id); return DBC.put(s, v, k); }
          fail(error, 'save');
        }
        row = data[0];
      }
      keep(id, row); adopt(v, row.data);                 // pick up the server stamps
    },
    async del(s, k) {
      if (s === 'blobs') { await sb.storage.from(BUCKET).remove([k]); return; }
      if (s === 'kv') { localStorage.removeItem('kv:' + k); return; }
      const { data, error } = await sb.from(tbl(s)).delete().eq('id', k).select('id');
      if (error) fail(error, 'delete');
      if (!data.length) throw new Error('Your role is not allowed to delete this.');
      known.delete(k); ver.delete(k);
    },
    async clear() { throw new Error('Not available for cloud data.'); }
  };

  // ----- auth -----
  async function takeHashSession() {          // magic-link / invite / recovery links land here with tokens in the URL hash
    const h = location.hash.replace(/^#/, ''); if (!/(access_token|error_description)=/.test(h)) return null;
    const p = new URLSearchParams(h), out = { type: p.get('type'), error: p.get('error_description') };
    history.replaceState(null, '', location.pathname + location.search + '#/');
    if (p.get('access_token')) { const { error } = await sb.auth.setSession({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token') }); if (error) out.error = error.message; }
    return out;
  }
  async function me() {
    const { data: { session } } = await sb.auth.getSession(); if (!session) return { state: 'out' };
    const { data, error } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    if (error) return { state: 'error', message: error.message };
    if (!data) return { state: 'noaccess', email: session.user.email };
    if (!data.active) return { state: 'inactive', email: data.email };
    return { state: 'ok', me: { id: data.id, email: data.email, name: data.display_name || data.email.split('@')[0], role: data.role } };
  }
  let settings = null;
  async function authSettings() { if (settings) return settings; try { settings = await (await fetch(URL_ + '/auth/v1/settings', { headers: { apikey: KEY } })).json(); } catch (e) { settings = {}; } return settings; }
  const redirect = () => location.origin + location.pathname;
  const api = {
    sb, DB: DBC, takeHashSession, me, authSettings,
    sendLink: email => sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect(), shouldCreateUser: true } }),
    password: (email, password) => sb.auth.signInWithPassword({ email, password }),
    google: () => sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirect() } }),
    reset: email => sb.auth.resetPasswordForEmail(email, { redirectTo: redirect() }),
    setPassword: password => sb.auth.updateUser({ password }),
    signOut: () => sb.auth.signOut(),
    async touch(id) { await sb.from('profiles').update({ last_seen: new Date().toISOString() }).eq('id', id); },
    async admin(body) { const { data, error } = await sb.functions.invoke('admin-users', { body }); if (error) { let m = error.message; try { const j = await error.context.json(); if (j && j.error) m = j.error; } catch (e) {} throw new Error(m); } if (data && data.error) throw new Error(data.error); return data; }
  };
  return api;
})();
