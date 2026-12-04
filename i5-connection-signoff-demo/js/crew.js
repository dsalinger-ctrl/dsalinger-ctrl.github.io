/* Phone-native crew view: full-screen plan (pinch / pan / double-tap), numbered pins, one big "Take a picture" button,
   auto-upload, success flash, auto-advance to the next point, compact top bar (mark picker + "x / y" progress).
   Everything stays inside one persistent DOM so the camera input and the map are never rebuilt between photos. */
window.CREW = (() => {
  const Z_MIN = 1, Z_MAX = 10;
  let X = null, root = null, seq = 0;
  const S = { marks: [], mi: -1, conns: [], stops: [], sel: 0, z: 1, tx: 0, ty: 0, fw: 0, fh: 0, vw: 0, vh: 0, busy: false, mark: null };
  const q = s => root.querySelector(s);
  const esc = s => X.esc(s);
  const title = s => String(s || '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
  const members = st => (st && st.members) || [];
  const stateOf = st => ST.statusOf(members(st));
  const isDone = st => ST.isDone(members(st));
  const editable = st => members(st).some(c => M.isEditable(c));
  const photosOf = st => {
    const seen = new Set(), out = [];
    members(st).forEach(c => M.photosOfRev(c, c.rev).forEach(p => { if (!seen.has(p.id)) { seen.add(p.id); out.push(p); } }));
    return out;
  };
  const kindLabel = st => st.kindText || 'Photo stop';
  const nextSlot = st => {
    const have = new Set(photosOf(st).map(p => p.slot));
    const need = (CFG.slots || []).find(s => s.req && !have.has(s.key));
    return need ? need.key : 'extra';
  };
  const pinKind = st => (st.holes || []).some(h => h.kind === 'hang') ? 'hang' : ((st.holes || []).some(h => h.kind === 'seam') ? 'seam' : 'other');

  const SKELETON = `<div class="crew">
    <div class="ctop">
      <select id="cmark" aria-label="Choose a mark"></select>
      <button type="button" id="cprog" class="cprog" aria-label="Progress and point list"><i id="cbar"></i><span id="cnum">0 / 0</span></button>
      <button type="button" id="cmenu" class="cmenu" aria-label="Menu"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>
    </div>
    <div class="cv" id="cv">
      <div class="cm" id="cm"><img id="cimg" alt="" draggable="false"><div id="cpins"></div></div>
      <div class="cdemo hidden" id="cdemo">DEMO · photos stay on this phone</div>
      <div class="czoom"><button type="button" id="czin" aria-label="Zoom in">+</button><button type="button" id="czout" aria-label="Zoom out">−</button></div>
      <div class="cflash" id="cflash" aria-live="polite"></div>
    </div>
    <div class="cdock">
      <div class="cinfo" id="cinfo"></div>
      <div class="cact">
        <button type="button" id="cprev" class="cnav" aria-label="Previous point">‹</button>
        <label id="ctake" for="ccam" class="ctake"><svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M9 4l-1.4 2H5a2 2 0 00-2 2v10a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-2.6L15 4H9zm3 4.5a4.5 4.5 0 110 9 4.5 4.5 0 010-9zm0 2a2.5 2.5 0 100 5 2.5 2.5 0 000-5z" fill="currentColor"/></svg><span id="ctext">Take a picture</span></label>
        <input id="ccam" class="vh" type="file" accept="image/*" capture="environment">
        <button type="button" id="cnext" class="cnav" aria-label="Next point">›</button>
      </div>
    </div>
    <div class="csheet hidden" id="csheet" role="dialog"></div>
    <div class="cview hidden" id="cview"></div>
  </div>`;

  // ---------- transform ----------
  function dims() { const cv = q('#cv'); S.vw = cv.clientWidth; S.vh = cv.clientHeight; }
  function layout() {
    dims(); const m = S.mark; if (!m) return;
    S.fw = S.vw; S.fh = S.vw * (m.h / m.w);
    const cm = q('#cm'); cm.style.width = S.fw + 'px'; cm.style.height = S.fh + 'px';
  }
  function clampT() {
    const W = S.fw * S.z, H = S.fh * S.z;
    S.tx = W <= S.vw ? (S.vw - W) / 2 : Math.min(0, Math.max(S.vw - W, S.tx));
    S.ty = H <= S.vh ? (S.vh - H) / 2 : Math.min(0, Math.max(S.vh - H, S.ty));
  }
  function apply(anim) {
    clampT(); const cm = q('#cm'); cm.classList.toggle('anim', !!anim);
    cm.style.transform = `translate(${S.tx}px,${S.ty}px) scale(${S.z})`;
    cm.style.setProperty('--is', (1 / S.z).toFixed(4)); cm.classList.toggle('far', S.z < 1.9);
  }
  function zoomAt(cx, cy, z2, anim) {
    z2 = Math.min(Z_MAX, Math.max(Z_MIN, z2)); const wx = (cx - S.tx) / S.z, wy = (cy - S.ty) / S.z;
    S.z = z2; S.tx = cx - wx * z2; S.ty = cy - wy * z2; apply(anim);
  }
  function centerOn(st, z, anim) {
    S.z = Math.min(Z_MAX, Math.max(Z_MIN, z)); S.tx = S.vw / 2 - st.x * S.fw * S.z; S.ty = S.vh / 2 - st.y * S.fh * S.z; apply(anim);
  }
  const zoomFor = st => (pinKind(st) === 'seam' ? 4.5 : 3);

  // ---------- paint ----------
  function paintPins() {
    q('#cpins').innerHTML = S.stops.map((st, i) => `<div class="cpin k-${pinKind(st)} ${stateOf(st)}${i === S.sel ? ' cur' : ''}${st.n > 1 ? ' multi' : ''}" data-i="${i}" style="left:${st.x * 100}%;top:${st.y * 100}%" role="button" aria-label="${esc(st.label)} covers ${esc(st.cover)}"><span>${esc(st.label)}</span>${st.n > 1 ? `<i class="cn">${st.n}</i>` : ''}</div>`).join('');
  }
  function paintPinStates() {
    q('#cpins').querySelectorAll('.cpin').forEach(el => {
      const i = +el.dataset.i, st = S.stops[i]; if (!st) return;
      el.className = `cpin k-${pinKind(st)} ${stateOf(st)}${i === S.sel ? ' cur' : ''}${st.n > 1 ? ' multi' : ''}`;
    });
  }
  function paintProgress() {
    const n = S.stops.length, d = S.stops.filter(isDone).length;
    q('#cnum').textContent = d + ' / ' + n; q('#cbar').style.width = (n ? d / n * 100 : 0) + '%';
    q('#cprog').classList.toggle('all', n > 0 && d === n);
  }
  async function paintDock() {
    const st = S.stops[S.sel]; if (!st) { q('#cinfo').innerHTML = '<b>No photo stops on this mark yet</b>'; q('#ctake').classList.add('off'); q('#ccam').disabled = true; return; }
    const ss = stateOf(st), pics = photosOf(st), can = editable(st) && !S.busy;
    const redo = members(st).map(c => M.decisionOf(c)).find(d => d && !d.voided && d.comment);
    const msg = { todo: 'No photo yet', redo: 'Engineer asked for changes' + (redo ? ': ' + redo.comment : ''), done: pics.length + (pics.length > 1 ? ' photos' : ' photo') + ' saved', sent: 'With the engineer', ok: 'Approved' }[ss];
    const cover = st.n > 1 ? `Covers ${esc(st.cover)}` : '';
    q('#cinfo').innerHTML = `<div class="cwho"><span class="clab">${esc(st.label)}</span><span class="cmsg ${ss}">${esc(kindLabel(st))} · ${esc(msg)}</span></div>
      ${cover ? `<div class="ccover">${cover}</div>` : ''}
      <div class="cthumbs">${pics.slice(-4).map(p => `<button type="button" class="cthumb" data-pid="${p.id}" aria-label="View photo"><img data-pid="${p.id}" alt=""></button>`).join('')}</div>`;
    q('#cinfo').querySelectorAll('img[data-pid]').forEach(async im => { im.src = await X.urlOf(im.dataset.pid); });
    const label = S.busy ? 'Saving…' : !editable(st) ? (ss === 'ok' ? 'Approved' : 'With the engineer') : pics.length ? 'Take another picture' : 'Take a picture';
    q('#ctext').textContent = label; q('#ctake').classList.toggle('off', !can); q('#ctake').classList.toggle('busy', S.busy); q('#ccam').disabled = !can;
  }
  function paintAll() { paintPins(); paintPinStates(); paintProgress(); paintDock(); }

  // ---------- selection ----------
  function select(i, zoom, anim = true) {
    if (!S.stops.length) return; S.sel = (i + S.stops.length) % S.stops.length;
    paintPinStates(); paintDock();
    if (zoom) { const st = S.stops[S.sel]; centerOn(st, Math.max(S.z, zoomFor(st)), anim); }
  }
  const nextTodo = from => {
    const n = S.stops.length;
    for (let k = 1; k <= n; k++) { const i = (from + k) % n, ss = stateOf(S.stops[i]); if (ss === 'todo' || ss === 'redo') return i; }
    return -1;
  };

  // ---------- data ----------
  async function loadMarks() {
    let projects = (await X.DB().all('projects')).filter(p => (p.marks || []).length);
    if (!projects.length && X.ensureDemo) { await X.ensureDemo(); projects = (await X.DB().all('projects')).filter(p => (p.marks || []).length); }
    S.marks = []; projects.forEach(pr => pr.marks.forEach(m => S.marks.push({ pr, m })));
    const many = new Set(S.marks.map(x => x.pr.id)).size > 1;
    q('#cmark').innerHTML = S.marks.map((x, i) => `<option value="${i}">${esc(x.m.id + ' · ' + title(x.m.name) + (many ? ' (' + x.pr.name + ')' : ''))}</option>`).join('');
  }
  async function loadMark(i) {
    const mine = ++seq; const pack = S.marks[i]; if (!pack) return;
    S.mi = i; S.mark = pack.m; q('#cmark').value = String(i);
    localStorage.setItem('crewMark', pack.pr.id + '/' + pack.m.id);
    const hash = '#/m/' + pack.pr.id + '/' + encodeURIComponent(pack.m.id); if (location.hash !== hash) history.replaceState(null, '', location.pathname + location.search + hash);
    const conns = (await X.DB().byProject(pack.pr.id)).filter(c => c.pin && c.pin.mark === pack.m.id).sort((a, b) => (a.pin.order || 0) - (b.pin.order || 0));
    if (mine !== seq) return; S.conns = conns;
    const mutated = ST.ensure(pack.m, conns);
    if (mutated) { try { await X.DB().put('projects', pack.pr); } catch (e) { /* crew may not be able to save the project; stops still work in this session */ } }
    S.stops = ST.list(pack.m, conns);
    layout(); const src = await X.urlOf(pack.m.snapId); if (mine !== seq) return;
    const img = q('#cimg'); img.onload = null; img.src = src; S.z = 1; S.tx = 0; S.ty = 0; apply(false);
    S.sel = Math.max(0, nextTodo(-1)); paintAll();
    setTimeout(() => { if (mine === seq) { layout(); select(S.sel, true, true); } }, 60);
  }
  function pickInitial() {
    const m = (location.hash.match(/#\/m\/([^/]+)\/([^/]+)/) || []); let key = m[1] ? m[1] + '/' + decodeURIComponent(m[2]) : null;
    if (!key) { const cm = (location.hash.match(/#\/c\/([^/]+)/) || [])[1]; if (cm) { const mm = cm.match(/^cn-(.+)-([A-Za-z0-9]+)-[A-Z]\d+$/); if (mm) key = mm[1] + '/' + mm[2]; } }
    if (!key) key = localStorage.getItem('crewMark');
    const i = S.marks.findIndex(x => x.pr.id + '/' + x.m.id === key); return i >= 0 ? i : 0;
  }

  // ---------- take a picture ----------
  function flash(text, bad) {
    const f = q('#cflash'); f.className = 'cflash show' + (bad ? ' bad' : '');
    f.innerHTML = `<div class="cflbox"><svg viewBox="0 0 24 24" width="84" height="84" aria-hidden="true">${bad ? '<path d="M6 6l12 12M18 6L6 18" stroke="#fff" stroke-width="3" stroke-linecap="round"/>' : '<path d="M5 12.5l4.5 4.5L19 7.5" stroke="#fff" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'}</svg><b>${esc(text)}</b></div>`;
    clearTimeout(flash.t); flash.t = setTimeout(() => { f.className = 'cflash'; }, bad ? 1800 : 750);
  }
  async function onPhoto(file) {
    const st = S.stops[S.sel]; if (!st || !file || !editable(st)) return;
    const firstPhoto = !isDone(st), label = st.label; S.busy = true; paintDock();
    try {
      const r = await IMG.process(file), id = M.uid('ph'), slot = nextSlot(st);
      await X.DB().put('blobs', { id, blob: r.blob });
      const rec = { id, slot, rev: 0, w: r.w, h: r.h, takenAt: r.takenAt, gps: r.gps, uploadedAt: M.now(), pins: [], bytes: r.blob.size, origBytes: r.origBytes };
      const msg = `Added photo: ${M.slotLabel(slot)} — photo stop ${st.label} covers ${st.cover}`;
      await ST.applyPhoto(members(st), rec, (c, t) => X.addHist(c, t), X.DB(), msg);
      S.stops = ST.list(S.mark, S.conns);
      S.busy = false; flash(st.n > 1 ? label + ' · ' + st.n + ' holes saved' : label + ' saved'); paintPinStates(); paintProgress(); paintDock();
      if (firstPhoto) { const n = nextTodo(S.sel); if (n >= 0 && n !== S.sel) setTimeout(() => select(n, true, true), 650); }
    } catch (err) { S.busy = false; paintDock(); flash('Not saved. Try again', true); X.toast((err && err.message) || 'Could not save the photo', true); }
  }

  // ---------- sheets ----------
  function openSheet(html) { const s = q('#csheet'); s.innerHTML = html; s.classList.remove('hidden'); root.classList.add('sheetup'); }
  function closeSheet() { q('#csheet').classList.add('hidden'); root.classList.remove('sheetup'); }
  function pointsSheet() {
    const n = S.stops.length, d = S.stops.filter(isDone).length;
    const readyStops = S.stops.filter(st => editable(st) && photosOf(st).length);
    const readyHoles = readyStops.reduce((a, st) => a + members(st).filter(c => M.isEditable(c) && M.photosOfRev(c, c.rev).length).length, 0);
    openSheet(`<div class="shd"><b>${esc(S.mark.id)} · ${d} of ${n} stops</b><button type="button" class="sx" data-c="close" aria-label="Close">×</button></div>
      <div class="pgrid">${S.stops.map((st, i) => `<button type="button" class="pchip ${stateOf(st)}${i === S.sel ? ' cur' : ''}" data-c="go" data-i="${i}">${esc(st.label)}</button>`).join('')}</div>
      ${readyStops.length ? `<button type="button" class="bigsend" data-c="send">Send ${readyStops.length} finished stop${readyStops.length > 1 ? 's' : ''} to the engineer</button>` : '<p class="hint">Take a picture at each stop. One photo covers every hole in that stop. When you are finished, send them to the engineer from here.</p>'}`);
  }
  function menuSheet() {
    const me = X.me(), demo = X.mode() === 'demo';
    openSheet(`<div class="shd"><b>${me ? esc(me.name) : 'Public demo'}</b><button type="button" class="sx" data-c="close" aria-label="Close">×</button></div>
      <p class="hint">${me ? esc(me.email) : 'Photos taken here stay on this phone. Log in to save them to the project with your name and the time.'}</p>
      ${demo ? '<button type="button" class="bigsend alt" data-c="login">Log in</button><button type="button" class="bigsend alt" data-c="eng">See the engineer view (demo)</button>' : '<button type="button" class="bigsend alt" data-c="out">Sign out</button>'}`);
  }
  async function sendAll() {
    const list = S.stops.filter(st => editable(st) && photosOf(st).length);
    const conns = list.flatMap(st => members(st).filter(c => M.isEditable(c) && M.photosOfRev(c, c.rev).length));
    if (!conns.length) return;
    if (!confirm(`Send ${list.length} photo stop${list.length > 1 ? 's' : ''} to the engineer? You will not be able to change them while the engineer reviews.`)) return;
    let ok = 0, bad = 0; const sh = q('#csheet'); sh.querySelector('.bigsend').textContent = 'Sending…';
    for (const c of conns) {
      try {
        if (!c.fields.installer) c.fields.installer = X.who();
        c.status = 'submitted'; c.revisions.push({ rev: c.rev, submittedAt: M.now(), decision: null }); X.addHist(c, `Submitted Rev ${c.rev} for review`);
        await X.DB().put('connections', c); ok++;
      } catch (e) { bad++; }
    }
    S.stops = ST.list(S.mark, S.conns);
    paintAll(); closeSheet(); flash(bad ? `${ok} sent, ${bad} failed` : `${list.length} stop${list.length > 1 ? 's' : ''} sent to the engineer`, !!bad);
  }
  async function viewPhoto(pid) {
    const st = S.stops[S.sel], v = q('#cview'), can = editable(st);
    v.innerHTML = `<button type="button" class="vx" data-c="vclose" aria-label="Close">×</button><img alt="" src="${await X.urlOf(pid)}">${can ? `<button type="button" class="vdel" data-c="vdel" data-pid="${pid}">Delete this photo</button>` : ''}`;
    v.classList.remove('hidden');
  }
  async function delPhoto(pid) {
    const st = S.stops[S.sel]; if (!st || !editable(st) || !confirm('Delete this photo?')) return;
    try { await ST.removePhoto(members(st), pid, (c, t) => X.addHist(c, t), X.DB(), true); S.stops = ST.list(S.mark, S.conns); }
    catch (e) { X.toast((e && e.message) || 'Could not delete', true); }
    q('#cview').classList.add('hidden'); paintAll();
  }

  // ---------- gestures ----------
  function bind() {
    const cv = q('#cv'), P = new Map(); let g = null, last = { t: 0, x: 0, y: 0 };
    const rel = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const two = () => { const [a, b] = [...P.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    cv.addEventListener('pointerdown', e => {
      if (e.target.closest('.czoom')) return; cv.setPointerCapture(e.pointerId); P.set(e.pointerId, rel(e)); cv.classList.add('drag');
      if (P.size === 1) g = { mode: 'tap', sx: e.clientX, sy: e.clientY, t: Date.now(), tx: S.tx, ty: S.ty };
      else if (P.size === 2) { const t = two(); g = { mode: 'pinch', d0: t.d, z0: S.z, wx: (t.x - S.tx) / S.z, wy: (t.y - S.ty) / S.z }; }
      q('#cm').classList.remove('anim');
    });
    cv.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId) || !g) return; P.set(e.pointerId, rel(e));
      if (g.mode === 'pinch' && P.size >= 2) { const t = two(), z = Math.min(Z_MAX, Math.max(Z_MIN, g.z0 * t.d / g.d0)); S.z = z; S.tx = t.x - g.wx * z; S.ty = t.y - g.wy * z; apply(false); return; }
      const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
      if (g.mode === 'tap' && Math.hypot(dx, dy) > 9) g.mode = 'pan';
      if (g.mode === 'pan') { S.tx = g.tx + dx; S.ty = g.ty + dy; apply(false); }
    });
    const up = e => {
      if (!P.has(e.pointerId)) return; P.delete(e.pointerId);
      if (g && g.mode === 'tap' && e.type === 'pointerup' && Date.now() - g.t < 600) tap(e.clientX, e.clientY);
      if (P.size === 1) { const [p] = [...P.values()], r = cv.getBoundingClientRect(); g = { mode: 'pan', sx: p.x + r.left, sy: p.y + r.top, tx: S.tx, ty: S.ty }; }
      else if (P.size === 0) { g = null; cv.classList.remove('drag'); }
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); const p = rel(e); zoomAt(p.x, p.y, S.z * (e.deltaY < 0 ? 1.25 : 0.8), false); }, { passive: false });
    function tap(x, y) {
      let best = -1, bd = 34; q('#cpins').querySelectorAll('.cpin').forEach(el => { const r = el.getBoundingClientRect(), d = Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y); if (d < bd) { bd = d; best = +el.dataset.i; } });
      const now = Date.now();
      if (best >= 0) { select(best, true); last.t = 0; return; }
      if (now - last.t < 320 && Math.hypot(x - last.x, y - last.y) < 30) { const p = { x: x - cv.getBoundingClientRect().left, y: y - cv.getBoundingClientRect().top }; zoomAt(p.x, p.y, S.z < 2.5 ? S.z * 2.6 : 1, true); last.t = 0; }
      else last = { t: now, x, y };
    }
    q('#czin').onclick = () => zoomAt(S.vw / 2, S.vh / 2, S.z * 1.8, true);
    q('#czout').onclick = () => zoomAt(S.vw / 2, S.vh / 2, S.z / 1.8, true);
    q('#cmark').onchange = e => loadMark(+e.target.value);
    q('#cprev').onclick = () => select(S.sel - 1, true); q('#cnext').onclick = () => select(S.sel + 1, true);
    q('#cprog').onclick = pointsSheet; q('#cmenu').onclick = menuSheet;
    q('#ccam').onchange = e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; onPhoto(f); };
    q('#cinfo').onclick = e => { const b = e.target.closest('.cthumb'); if (b) viewPhoto(b.dataset.pid); };
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-c]'); if (!b) return; const a = b.dataset.c;
      if (a === 'close') closeSheet();
      else if (a === 'go') { closeSheet(); select(+b.dataset.i, true); }
      else if (a === 'send') sendAll();
      else if (a === 'login') { closeSheet(); X.act('leaveDemo'); }
      else if (a === 'out') { closeSheet(); X.act('signOut'); }
      else if (a === 'eng') { closeSheet(); X.act('demoAsEng'); }
      else if (a === 'vclose') q('#cview').classList.add('hidden');
      else if (a === 'vdel') delPhoto(b.dataset.pid);
    });
    window.addEventListener('resize', () => { if (!root || !root.isConnected) return; const cz = S.z; layout(); S.z = cz; apply(false); });
    window.addEventListener('orientationchange', () => setTimeout(() => { if (root && root.isConnected) { layout(); select(S.sel, true, false); } }, 250));
  }

  async function show(ctx) {
    X = ctx; const host = document.getElementById('app'); let fresh = false;
    if (!host.querySelector('.crew')) { host.innerHTML = SKELETON; root = host.querySelector('.crew'); bind(); fresh = true; } else root = host.querySelector('.crew');
    q('#cdemo').classList.toggle('hidden', X.mode() !== 'demo');
    if (fresh || !S.marks.length) { await loadMarks(); }
    if (!S.marks.length) { q('#cinfo').innerHTML = '<b>Nothing to photograph yet. Ask Daniel or the engineer to set up photo stops on a mark.</b>'; q('#ctake').classList.add('off'); return; }
    const want = pickInitial();
    if (fresh || want !== S.mi) await loadMark(want);
  }
  const reset = () => { S.marks = []; S.mi = -1; S.conns = []; S.stops = []; seq++; };
  return { show, reset };
})();
