/* UI. Hash routes: #/ (projects) #/new #/p/ID #/p/ID/edit #/p/ID/signoff #/c/ID. Roles are a demo toggle, not real auth. */
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ROLES = {
    crew: { label: 'Crew', desc: 'Add connections, take photos, submit for review.' },
    engineer: { label: 'Engineer', desc: 'Review submitted connections. Only this role can approve.' },
    admin: { label: 'Admin', desc: 'See every project and both crew and engineer progress. Manage users. Cannot approve.' }
  };
  let MODE = 'cloud', ME = null, AUTH = { state: 'out' }, NOTICE = '';
  let ROLE = localStorage.getItem('role') === 'engineer' ? 'engineer' : localStorage.getItem('role') === 'admin' || localStorage.getItem('role') === 'staff' ? 'admin' : 'crew';
  let FILTER = null, VIEW = null, lastHash = null, DDDATA = null, SELPIN = null;
  let MAPZ = 1, LAYER = null, PEDIT = { on: false, add: false, sel: null, kind: 'hang' }, SEDIT = { on: false, sel: null, merge: false };
  const URLS = new Map();
  const kv = { get: k => DB.get('kv', k), set: (k, v) => DB.put('kv', v, k) };
  const stChip = k => `<span class="chip ${CFG.status[k].cls}">${esc(CFG.status[k].label)}</span>`;
  const routeId = () => (location.hash.match(/#\/[pc]\/([^/]+)/) || [])[1];
  const curConn = async () => (SELPIN && await DB.get('connections', SELPIN)) || DB.get('connections', routeId());
  const toastEl = $('#toast'); let tt;
  function toast(msg, bad) { toastEl.textContent = msg; toastEl.className = 'show' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => toastEl.className = '', 3200); }
  async function urlOf(pid) {
    if (URLS.has(pid)) return URLS.get(pid);
    const b = await DB.get('blobs', pid); if (!b) return ''; const u = URL.createObjectURL(b.blob); URLS.set(pid, u); return u;
  }
  async function hydrate(root = document) { for (const im of root.querySelectorAll('img[data-pid]')) { if (!im.getAttribute('src')) im.src = await urlOf(im.dataset.pid); } }
  const addHist = (c, action) => c.history.push({ ts: M.now(), who: whoName(), role: ROLE, email: ME ? ME.email : '', action });
  function whoName() { if (MODE === 'cloud' && ME) return ME.name; return ROLE === 'engineer' ? (ENGP.name || 'Engineer') : ROLE === 'admin' ? 'Admin' : (LASTINST || 'Crew'); }
  let ENGP = {}, LASTINST = '';

  const crewCtx = { DB: () => window.DB, esc, toast, urlOf, addHist: (c, t) => addHist(c, t), who: () => whoName(), mode: () => MODE, me: () => ME,
    act: n => ACT[n](), ensureDemo: async () => { if (MODE === 'demo' && DDDATA) await MK.loadLocal(DDDATA); } };

  // ---------- views ----------

  const isSimple = () => ROLE === 'crew';

  async function viewHome() {
    const ps = (await DB.all('projects')).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    let cards = '';
    for (const p of ps) {
      const s = M.stats(await DB.byProject(p.id));
      cards += `<a class="card proj" href="#/p/${p.id}"><div class="row between"><div class="ptitle">${esc(p.name)}</div>${s.complete ? '<span class="chip s-ok">Complete</span>' : ''}</div>
        <div class="muted">${esc([p.jurisdiction, p.codeBasis].filter(Boolean).join(' / ') || 'No jurisdiction entered')}</div>
        <div class="bar"><i style="width:${s.pct}%"></i></div><div class="muted">${s.approved} of ${s.total} approved${p.demo ? ' &middot; demo data' : ''}</div></a>`;
    }
    const cloud = MODE === 'cloud', canNew = !cloud || ROLE !== 'crew';
    return `<h1>Projects</h1>
      ${ps.length ? cards : `<div class="card empty"><h3>Nothing here yet</h3><p>${cloud ? (canNew ? 'Start a new project.' : 'No projects are set up yet. Ask the engineer or Daniel.') : 'Load the sample project to click through the whole flow, or start a new project.'}</p></div>`}
      <div class="stack">${!cloud && DDDATA ? '<button class="btn primary big" data-act="loadDD">Load Desert Diamond D19 / D20 (public demo)</button><p class="muted small">Redrawn decor snapshots with tappable pins. Photos stay in this browser.</p>' : ''}${!cloud ? `<button class="btn ${DDDATA ? '' : 'primary '}big" data-act="loadDemo">Load demo data</button>` : ''}
      ${canNew ? '<a class="btn big" href="#/new">New project</a>' : ''}
      ${!cloud && ps.length ? '<button class="btn quiet" data-act="resetAll">Reset all data on this device</button>' : ''}</div>
      <p class="muted small">${cloud ? 'Records and photos are stored in the I-5 cloud database behind your login. Every photo, submission and decision is stamped with who did it and the server time.' : 'Demo: sample data only, stored in this browser (IndexedDB). Nothing is uploaded anywhere.'}</p>`;
  }


  // ---------- mark level: snapshot + pins ----------
  const pinBtn = (c, act) => { const pn = c.pin, st = M.pinStatus(c); if (LAYER.k !== 'all' && LAYER.k !== pn.kind) return '';
    return `<button class="mpin k-${pn.kind} st-${st} ${pn.locConfirm ? 'loc' : ''} ${PEDIT.sel === c.id ? 'sel' : ''}" style="left:${pn.x * 100}%;top:${pn.y * 100}%" data-act="${act}" data-cid="${c.id}" aria-label="Pin ${esc(pn.label)}, ${esc(MK.STATUS_LABEL[st])}${pn.locConfirm ? ', location to confirm' : ''}">${esc(pn.label)}</button>`; };

  async function saveMarkStops(p, m, conns) {
    ST.syncPins(m, conns); ST.ensure(m, conns);
    const marks = (p.marks || []).map(x => x.id === m.id ? m : x);
    p.marks = marks;
    await DB.put('projects', p);
  }
  const stopBtn = (st, act, extra) => {
    const members = st.members || [], ss = ST.statusOf(members), k = (st.holes || []).some(h => h.kind === 'hang') ? 'hang' : 'seam';
    return `<button class="mpin stop k-${k} st-${ss === 'todo' ? 'none' : ss === 'done' ? 'prog' : ss} ${SEDIT.sel === st.id ? 'sel' : ''} ${st.n > 1 ? 'multi' : ''}" style="left:${st.x * 100}%;top:${st.y * 100}%" data-act="${act}" data-sid="${st.id}" data-cid="${members[0] ? members[0].id : ''}" aria-label="Stop ${esc(st.label)}, covers ${esc(st.cover)}">${esc(st.label)}</button>`;
  };
  const holeDot = (c) => `<i class="hdot k-${c.pin.kind} st-${M.pinStatus(c)}" style="left:${c.pin.x * 100}%;top:${c.pin.y * 100}%" title="${esc(c.pin.label)}"></i>`;

  async function viewMark(pid, mid) {
    const p = await DB.get('projects', pid), m = p && (p.marks || []).find(x => x.id === mid);
    if (!m) return '<p>Mark not found. <a href="#/">Back</a></p>';
    const conns = (await DB.byProject(pid)).filter(c => c.pin && c.pin.mark === mid).sort((a, b) => a.pin.order - b.pin.order);
    ST.syncPins(m, conns);
    const mutated = ST.ensure(m, conns);
    if (mutated) { try { await DB.put('projects', p); } catch (e) { /* stops still work in this session */ } }
    const stops = ST.list(m, conns);
    const kinds = [...new Set(conns.map(c => c.pin.kind))];
    if (!LAYER || LAYER.mark !== mid) { LAYER = { mark: mid, k: 'stops' }; MAPZ = 1; PEDIT = { on: false, add: false, sel: null, kind: 'hang' }; SEDIT = { on: false, sel: null, merge: false }; }
    const canEdit = ROLE !== 'crew'; if (!canEdit) { PEDIT = { on: false, add: false, sel: null, kind: PEDIT.kind }; SEDIT = { on: false, sel: null, merge: false }; }
    if (PEDIT.on) SEDIT = { on: false, sel: null, merge: false };
    const s = M.stats(conns), lc = conns.filter(c => c.pin.locConfirm);
    const showStops = (LAYER.k === 'stops' || SEDIT.on) && !PEDIT.on;
    const chips = [['stops', 'Stops', stops.length], ['holes', 'Holes', conns.length], ...kinds.map(k => [k, (MK.KIND[k] || MK.KIND.other).label, conns.filter(c => c.pin.kind === k).length])].map(([k, l, n]) => `<button class="fchip ${LAYER.k === k ? 'on' : ''}" data-act="layer" data-k="${k}">${l} <b>${n}</b></button>`).join('');
    const zoom = [1, 2, 4, 6].map(z => `<button class="fchip ${MAPZ === z ? 'on' : ''}" data-act="zoom" data-z="${z}">${z === 1 ? 'Fit' : z + 'x'}</button>`).join('');
    const sel = PEDIT.sel && conns.find(c => c.id === PEDIT.sel);
    const selStop = SEDIT.sel && stops.find(st => st.id === SEDIT.sel);
    const legend = ['none', 'prog', 'sub', 'ok', 'rev', 'rej'].map(k => `<span class="lg"><i class="mpin st-${k} lgdot"></i>${MK.STATUS_LABEL[k]}</span>`).join('') + '<span class="lg"><i class="mpin st-none loc lgdot"></i>Location to confirm</span>';
    const list = showStops
      ? stops.map(st => `<div class="card conn pinrowc"><div class="row between"><span><i class="mpin lgdot k-${(st.holes.some(h => h.kind === 'hang') ? 'hang' : 'seam')} st-${ST.statusOf(st.members) === 'todo' ? 'none' : ST.statusOf(st.members) === 'done' ? 'prog' : ST.statusOf(st.members)}">${esc(st.label)}</i> <b>${esc(st.label)}</b> photo stop</span><span class="muted small">${st.n} hole${st.n > 1 ? 's' : ''}</span></div>
          <div class="muted small">Covers ${st.holes.map(h => { const mc = st.members.find(c => ST.holeId(c) === h.id); return `<a href="#/c/${mc ? mc.id : ''}">${esc(h.label)}</a>`; }).join(', ')}</div></div>`).join('')
      : conns.map(c => `<a class="card conn pinrowc" href="#/c/${c.id}"><div class="row between"><span><i class="mpin lgdot k-${c.pin.kind} st-${M.pinStatus(c)} ${c.pin.locConfirm ? 'loc' : ''}">${esc(c.pin.label)}</i> <b>${esc(c.fields.connId)}</b></span>${stChip(c.status)}</div>
      <div class="muted small">${esc((c.spec && c.spec.type) || c.fields.type)}${c.pin.locConfirm ? ' &middot; <span class="flag">location to confirm</span>' : ''}${c.spec && c.spec.confirm && c.spec.confirm.length ? ' &middot; ' + c.spec.confirm.length + ' item(s) [confirm]' : ''}</div></a>`).join('');
    const editPanel = PEDIT.on ? `<div class="banner warn small"><b>Edit pins.</b> ${PEDIT.add ? 'Tap the snapshot where the new pin goes.' : sel ? `Tap the snapshot to move <b>${esc(sel.pin.label)}</b>, or tap another pin.` : 'Tap a pin to select it, then tap the snapshot to move it. Or add a new pin.'}
        <div class="row gap" style="margin-top:8px"><select data-pk>${Object.entries(MK.KIND).map(([k, v]) => `<option value="${k}" ${PEDIT.kind === k ? 'selected' : ''}>${v.label.replace(/s$/, '')}</option>`).join('')}</select><button class="btn ${PEDIT.add ? 'primary' : ''}" data-act="pinAdd">${PEDIT.add ? 'Cancel add' : '+ Add pin'}</button>
        ${sel ? `<button class="btn" data-act="pinLoc">${sel.pin.locConfirm ? 'Clear "location to confirm"' : 'Flag "location to confirm"'}</button>${sel.pin.added && !sel.photos.length && sel.status === 'draft' ? '<button class="btn quiet" data-act="pinRm">Remove pin</button>' : ''}` : ''}</div></div>` : '';
    const splitBtns = selStop && selStop.n > 1 ? selStop.holes.map(h => `<button class="btn" data-act="stopSplit" data-sid="${selStop.id}" data-hid="${h.id}">Split off ${esc(h.label)}</button>`).join('') : '';
    const stopPanel = SEDIT.on ? `<div class="banner warn small"><b>Edit photo stops.</b> ${SEDIT.merge ? 'Tap the stop to merge with <b>' + esc(selStop ? selStop.label : '') + '</b>.' : selStop ? `Selected <b>${esc(selStop.label)}</b> covers ${esc(selStop.cover)}.` : 'Tap a stop to select it. Split a hole out, or merge two stops that should share one photo.'}
        <div class="row gap wrap" style="margin-top:8px">${selStop && selStop.n > 1 ? splitBtns : ''}${selStop && stops.length > 1 ? `<button class="btn ${SEDIT.merge ? 'primary' : ''}" data-act="stopMerge">${SEDIT.merge ? 'Cancel merge' : 'Merge with another stop'}</button>` : ''}<button class="btn quiet" data-act="stopReset">Reset to automatic 1-ft groups</button></div></div>` : '';
    const mapPins = showStops
      ? (conns.map(holeDot).join('') + stops.map(st => stopBtn(st, SEDIT.on ? 'selStop' : 'openStop')).join(''))
      : conns.filter(c => LAYER.k === 'holes' || LAYER.k === 'all' || LAYER.k === c.pin.kind || PEDIT.on).map(c => pinBtn(c, PEDIT.on ? 'selPin' : 'openPin')).join('');
    return `<a class="back" href="#/p/${pid}">&larr; ${esc(p.name)}</a>
      <div class="row between mhd"><h1>${esc(m.id)} <span class="muted h1s">${esc(m.name)}</span></h1>${canEdit ? `<div class="row gap"><button class="btn ${SEDIT.on ? 'primary' : ''}" data-act="stopEdit">${SEDIT.on ? 'Done' : 'Edit stops'}</button><button class="btn ${PEDIT.on ? 'primary' : ''}" data-act="pinEdit">${PEDIT.on ? 'Done' : 'Edit pins'}</button></div>` : ''}</div>
      <div class="muted small">${stops.length} photo stop${stops.length === 1 ? '' : 's'} · ${s.total} hole${s.total === 1 ? '' : 's'} · ${s.approved} approved · ${s.submitted} submitted · ${s.needsRev} need revision${lc.length ? ` &middot; <span class="flag">${lc.length} location to confirm</span>` : ''}</div>
      <div class="fchips sm">${chips}</div>
      <div class="fchips sm">${zoom}</div>
      ${editPanel}${stopPanel}
      ${m.banner ? `<div class="banner info small">${esc(m.banner)}</div>` : ''}
      <div class="mapscroll ${PEDIT.on || SEDIT.on ? 'editing' : ''}" id="mapscroll"><div class="mapin ${MAPZ >= 4 ? 'zl' : ''}" id="mapin" style="--z:${MAPZ}"><img id="mapimg" data-pid="${m.snapId}" alt="Snapshot of ${esc(m.id)} with inspection pins">${mapPins}</div></div>
      <div class="legend">${legend}</div>
      <p class="muted small">${showStops ? 'Each pin is a photo stop. One picture covers every hole in that stop. Tap a stop to open a hole record and see the full list.' : 'Tap a pin to open its record and add photos. '}${canEdit ? '' : 'Placing, moving, splitting or merging is for the engineer and admin.'}</p>
      <details class="card"><summary><b>Source and open items [confirm]</b></summary><p class="small"><b>Source.</b> ${esc(m.source)}</p><p class="small">${esc(m.banner)}</p><ul class="small">${(m.confirm || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>${lc.length ? `<p class="small"><b>Location to confirm:</b> ${lc.map(c => esc(c.pin.label)).join(', ')}</p>` : ''}</details>
      <h3>${showStops ? 'Photo stops (' + stops.length + ')' : 'Inspection points (' + conns.length + ')'}</h3>${list}`;
  }

  async function viewProjectForm(id) {
    const p = id ? await DB.get('projects', id) : { eor: {} };
    const e = p.eor || {};
    const inp = (n, l, v, ph) => `<label class="fld"><span>${l}</span><input name="${n}" value="${esc(v)}" placeholder="${esc(ph || '')}"></label>`;
    return `<a class="back" href="${id ? '#/p/' + id : '#/'}">&larr; Back</a><h1>${id ? 'Project info' : 'New project'}</h1>
      <form class="card" id="projForm" data-id="${id || ''}">
      <label class="fld"><span>Project name</span><input name="name" list="presets" value="${esc(p.name)}" required placeholder="Pick a preset or type a name"></label>
      <datalist id="presets">${CFG.projectPresets.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      ${inp('address', 'Address', p.address)}${inp('jurisdiction', 'Jurisdiction', p.jurisdiction)}${inp('codeBasis', 'Code basis / edition', p.codeBasis, 'e.g. IBC 2021')}${inp('gc', 'General contractor', p.gc)}
      <h3>Engineer of record</h3>
      ${inp('eorName', 'Name', e.name)}${inp('eorFirm', 'Firm', e.firm)}${inp('eorPe', 'PE license no.', e.pe)}${inp('eorState', 'PE state', e.state)}
      <button class="btn primary big" type="submit">Save project</button></form>`;
  }

  function whoDidWhat(conns) {
    const by = {}, bump = (u, k) => { if (!u) return; const e = by[u.email] = by[u.email] || { name: u.name, role: u.role, photos: 0, submitted: 0, decisions: 0, comments: 0 }; e[k]++; };
    conns.forEach(c => { (c.photos || []).forEach(p => bump(p.up, 'photos')); (c.revisions || []).forEach(r => { bump(r.submittedBy, 'submitted'); if (r.decision) bump(r.decision.by, 'decisions'); }); (c.comments || []).forEach(k => bump(k.by, 'comments')); });
    const rows = Object.entries(by).map(([em, e]) => `<tr><td>${esc(e.name)}<div class="muted small">${esc(em)}</div></td><td>${esc(M.roleName(e.role))}</td><td>${e.photos}</td><td>${e.submitted}</td><td>${e.decisions}</td></tr>`).join('');
    return `<details class="card" open><summary><b>Who did what (from the server stamps)</b></summary>${rows ? `<table class="wdw"><tr><th>Person</th><th>Role</th><th>Photos</th><th>Submitted</th><th>Decisions</th></tr>${rows}</table>` : '<p class="muted small">No photos, submissions or decisions yet.</p>'}</details>`;
  }

  async function viewProject(id) {
    const p = await DB.get('projects', id); if (!p) return '<p>Project not found. <a href="#/">Back</a></p>';
    const conns = (await DB.byProject(id)).sort(M.sortConns);
    const s = M.stats(conns);
    if (FILTER == null) FILTER = ROLE === 'engineer' ? 'submitted' : 'all';
    const match = { all: () => true, draft: c => c.status === 'draft', submitted: c => c.status === 'submitted', rework: c => M.REWORK.includes(c.status), approved: c => M.isApproved(c) };
    const chips = [['all', 'All', s.total], ['draft', 'Draft', s.draft], ['submitted', ROLE === 'engineer' ? 'Review queue' : 'Submitted', s.submitted], ['rework', 'Needs revision', s.needsRev], ['approved', 'Approved', s.approved]]
      .map(([k, l, n]) => `<button class="fchip ${FILTER === k ? 'on' : ''}" data-act="filter" data-k="${k}">${l} <b>${n}</b></button>`).join('');
    const list = conns.filter(match[FILTER]).map(c => {
      const f = c.fields, d = M.decisionOf(c), cur = M.photosOfRev(c, c.rev).length;
      return `<a class="card conn" href="#/c/${c.id}"><div class="row between"><b class="mark">${esc((c.pin ? f.connId : f.markId) || f.connId || "(no mark)")}</b>${stChip(c.status)}</div>
        <div>${esc(f.area || '')}${f.gridline ? ' &middot; grid ' + esc(f.gridline) : ''}</div>
        <div class="muted">${esc(f.type || 'Type not set')} &middot; ${esc(f.category || '')}</div>
        <div class="muted small">Rev ${c.rev} &middot; ${(c.photos || []).length} photo(s) &middot; ${esc(f.installer || '')}${(c.comments || []).some(k => k.kind === 'flag') ? ' &middot; <span class="flag">FLAGGED</span>' : ''}${f.deviation === 'Yes' ? ' &middot; <span class="flag">DEVIATION</span>' : ''}</div></a>`;
    }).join('') || '<div class="card empty">Nothing in this view.</div>';
    const so = p.signoff;
    return `<a class="back" href="#/">&larr; All projects</a>
      <div class="row between"><h1>${esc(p.name)}</h1></div>
      <div class="muted small">${esc([p.address, [p.jurisdiction, p.codeBasis].filter(Boolean).join(' / '), p.gc && 'GC: ' + p.gc, p.eor && p.eor.name && 'EOR: ' + p.eor.name + (p.eor.firm ? ', ' + p.eor.firm : '')].filter(Boolean).join('  |  '))} ${ROLE !== 'crew' ? `<a href="#/p/${id}/edit">Edit info</a>` : ''}</div>
      <div class="card"><div class="row between"><b>${s.complete ? 'Complete' : 'In progress'}</b><span class="chip ${s.complete ? 's-ok' : 's-draft'}">${s.complete ? 'Complete' : s.approved + ' of ' + s.total + ' approved'}</span></div>
        <div class="bar big"><i style="width:${s.pct}%"></i></div>
        <div class="tiles"><div><b>${s.total}</b>Total</div><div><b>${s.submitted}</b>Submitted</div><div><b>${s.approved}</b>Approved</div><div><b>${s.needsRev}</b>Needs revision</div></div>
        ${s.draft ? `<div class="muted small">${s.draft} draft(s) not yet submitted</div>` : ''}</div>
      ${(p.marks || []).length ? '<h3>Marks &mdash; tap one to see the snapshot and inspection points</h3>' + p.marks.map(m => { const mc = conns.filter(c => c.pin && c.pin.mark === m.id), ms = M.stats(mc), lc = mc.filter(c => c.pin.locConfirm).length;
        return `<a class="card mark" href="#/m/${id}/${m.id}"><div class="row between"><b class="mark">${esc(m.id)}</b><span class="muted">${ms.approved} of ${ms.total} approved</span></div><div>${esc(m.name)}</div><div class="bar"><i style="width:${ms.pct}%"></i></div><div class="muted small">${mc.length} inspection points &middot; ${ms.submitted} submitted &middot; ${ms.needsRev} need revision${lc ? ` &middot; <span class="flag">${lc} location to confirm</span>` : ''}</div></a>`; }).join('') : ''}
      ${ROLE === 'admin' && MODE === 'cloud' ? whoDidWhat(conns) : ''}
      <div class="stack">
        ${ROLE === 'crew' && !(p.marks || []).length ? '<button class="btn primary big" data-act="addConn">+ Add connection</button>' : ''}${ROLE === 'crew' && (p.marks || []).length ? '<button class="btn big" data-act="addConn">+ Add connection (not on a snapshot)</button>' : ''}
        <button class="btn big" data-act="exportPdf">${s.complete ? 'Export FINAL report (PDF)' : 'Export DRAFT report (PDF)'}</button>
        ${s.complete && ROLE === 'engineer' ? `<a class="btn big primary" href="#/p/${id}/signoff">${so ? 'Update final sign-off' : 'Final sign-off'}</a>` : ''}
      </div>
      ${so ? `<p class="muted small">Final sign-off recorded by ${esc(so.name)}, ${esc(M.fmtDT(so.at))}.</p>` : ''}
      ${!s.complete && s.total ? '<p class="muted small">The report stays marked DRAFT until every connection is approved.</p>' : ''}
      <div class="fchips">${chips}</div>${list}`;
  }

  function fieldInput(f, v, editable) {
    if (!editable) {
      let show = v;
      if (f.type === 'datetime') show = M.fmtDT(v);
      if (f.type === 'url' && v) show = `<a href="${esc(v)}" target="_blank" rel="noopener">${esc(v)}</a>`; else show = f.type === 'url' ? show : esc(show);
      return `<div class="kv"><div class="k">${esc(f.label)}</div><div class="v">${show || '<span class="muted">-</span>'}</div></div>`;
    }
    const id = 'f_' + f.key; let input;
    if (f.type === 'select') input = `<select id="${id}" data-f="${f.key}"><option value="">Select...</option>${CFG.fieldOptions(f).map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    else if (f.type === 'textarea') input = `<textarea id="${id}" data-f="${f.key}" rows="3">${esc(v)}</textarea>`;
    else if (f.type === 'datetime') input = `<input id="${id}" data-f="${f.key}" type="datetime-local" value="${esc(v ? M.localInput(v) : '')}">`;
    else input = `<input id="${id}" data-f="${f.key}" type="${f.type === 'url' ? 'url' : 'text'}" value="${esc(v)}" placeholder="${esc(f.ph || '')}">`;
    return `<label class="fld"><span>${esc(f.label)}${f.required ? ' <em>*</em>' : ''}</span>${input}</label>`;
  }

  const thumb = (c, p, del) => `<div class="thumbwrap"><button class="thumb" data-act="viewPhoto" data-pid="${p.id}" aria-label="Open photo"><img data-pid="${p.id}" alt="${esc(M.slotLabel(p.slot))}">${(p.pins || []).length ? `<span class="pc">${p.pins.length} pin${p.pins.length > 1 ? 's' : ''}</span>` : ''}</button>${del ? `<button class="x" data-act="delPhoto" data-pid="${p.id}" aria-label="Delete photo">&times;</button>` : ''}${p.up ? `<div class="cap">${esc(M.who(p).name)} &middot; ${esc(M.fmtDT(M.who(p).ts))}</div>` : ''}</div>`;

  async function viewConn(id) {
    const c = await DB.get('connections', id); if (!c) return '<p>Connection not found. <a href="#/">Back</a></p>';
    const p = await DB.get('projects', c.projectId);
    const f = c.fields, canEdit = ROLE === 'crew' && M.isEditable(c), rr = M.reviewRev(c), dec = M.decisionOf(c);
    const s = [];
    s.push(`<a class="back" href="${c.pin ? '#/m/' + p.id + '/' + c.pin.mark : '#/p/' + p.id}">&larr; ${c.pin ? esc(c.pin.mark) + ' snapshot' : esc(p.name)}</a>
      <div class="row between"><h1>${esc(c.pin ? f.connId : (f.markId || 'New connection'))}</h1>${stChip(c.status)}</div>
      <div class="muted">Rev ${c.rev}${f.connId ? ' &middot; ' + esc(f.connId) : ''} &middot; ${esc([p.jurisdiction, p.codeBasis].filter(Boolean).join(' / '))}</div>`);
    // banners
    if (c.status === 'approved' || c.status === 'approved_noted') s.push(`<div class="banner ok"><b>Locked.</b> ${esc(CFG.status[c.status].label)} by ${esc(dec && dec.name)}. ${ROLE === 'crew' ? 'Editing will void the approval and reopen the record.' : ''}</div>`);
    if (c.status === 'submitted') { const sbm = (c.revisions[c.revisions.length - 1] || {}).submittedBy; s.push(`<div class="banner info"><b>Submitted for review.</b>${sbm ? ` By ${esc(sbm.name)} (${esc(sbm.email)}), ${esc(M.fmtDT(sbm.at))}.` : ''} ${ROLE === 'crew' ? 'Locked while the engineer reviews.' : ''}</div>`); }
    if (M.REWORK.includes(c.status)) s.push(`<div class="banner warn"><b>${esc(CFG.status[c.status].label)}.</b> ${dec && !dec.voided ? esc(dec.comment || '') : 'Approval was voided by an edit.'} ${ROLE === 'crew' ? `<br>Take new photos for <b>Rev ${c.rev}</b>. Earlier photos stay read-only.` : ''}</div>`);
    if (c.pin) s.push(await pinCard(c, p));
    // fields
    CFG.sections.forEach(sec => {
      const vis = sec.fields.filter(fl => !fl.showIf || Object.entries(fl.showIf).every(([k, v]) => (f[k] || '') === v));
      s.push(`<section class="card"><h3>${esc(sec.title)}</h3><div class="${canEdit ? '' : 'kvgrid'}">${vis.map(fl => fieldInput(fl, f[fl.key] || '', canEdit)).join('')}</div>${sec.title === 'Design reference' ? `<div class="kv lock"><div class="k">Design load per point (entered by engineer, read-only)</div><div class="v">${esc(c.designLoad) || '<span class="muted">Not entered yet</span>'}</div></div>` : ''}</section>`);
    });
    // photos
    const prevFilter = canEdit ? (ph => ph.rev < c.rev) : (ph => ph.rev < rr);
    const show = canEdit ? (ph => ph.rev === c.rev) : (ph => ph.rev === rr);
    let ph = `<section class="card"><h3>Photos &mdash; Rev ${canEdit ? c.rev : rr}</h3>`;
    CFG.slots.forEach(sl => {
      const ps = c.photos.filter(show).filter(x => x.slot === sl.key);
      if (!canEdit && !ps.length && !sl.req) return;
      ph += `<div class="slot ${sl.req && !ps.length ? 'need' : ''}"><div class="row between"><b>${esc(sl.label)}</b>${sl.req ? '<span class="req">Required</span>' : '<span class="muted small">Optional</span>'}</div><div class="muted small">${esc(sl.hint)}</div>
        <div class="thumbs">${ps.map(x => thumb(c, x, canEdit)).join('')}${!ps.length && !canEdit ? '<span class="muted small">No photo</span>' : ''}</div>
        ${canEdit ? `<div class="row gap"><label class="btn" for="cam_${sl.key}">Take photo</label><label class="btn" for="up_${sl.key}">Upload</label>
        <input id="cam_${sl.key}" type="file" accept="image/*" capture="environment" hidden data-slot="${sl.key}">
        <input id="up_${sl.key}" type="file" accept="image/*" multiple hidden data-slot="${sl.key}"></div>` : ''}</div>`;
    });
    ph += '</section>'; s.push(ph);
    const prevs = [...new Set(c.photos.filter(prevFilter).map(x => x.rev))].sort();
    prevs.forEach(r => {
      const rv = c.revisions.find(x => x.rev === r), d = rv && rv.decision;
      s.push(`<details class="card"><summary><b>Rev ${r} photos</b> (read-only)${d ? ' &mdash; ' + esc(CFG.status[d.key].label) : ''}</summary>${d ? `<p class="muted">${esc(d.name)}: ${esc(d.comment || '')}</p>` : ''}<div class="thumbs">${c.photos.filter(x => x.rev === r).map(x => thumb(c, x, false)).join('')}</div></details>`);
    });
    // decision
    if (dec) s.push(`<section class="card dec"><h3>Engineer decision &mdash; Rev ${dec.rev}</h3><div class="row between">${stChip(dec.key)}${dec.voided ? '<span class="chip s-rej">VOIDED</span>' : ''}</div>
      <div class="kvgrid"><div class="kv"><div class="k">Reviewer</div><div class="v">${esc(dec.name)}, ${esc(dec.firm)}</div></div><div class="kv"><div class="k">PE license</div><div class="v">${esc(dec.pe || '-')} ${esc(dec.peState || '')}</div></div><div class="kv"><div class="k">Date / time</div><div class="v">${esc(M.fmtDT(dec.at))}</div></div>${dec.by ? `<div class="kv"><div class="k">Recorded by (server time)</div><div class="v">${esc(M.whoTxt(M.who(dec)))}<br>${esc(M.fmtDT(dec.by.at))}</div></div>` : ''}</div>
      <div class="kv"><div class="k">Comment</div><div class="v">${esc(dec.comment || '-')}</div></div>${dec.signature ? `<div class="kv"><div class="k">Signature</div><img class="sigimg" src="${dec.signature}" alt="signature"></div>` : ''}${dec.stamp ? `<div class="kv"><div class="k">PE stamp</div><img class="sigimg" src="${dec.stamp}" alt="stamp"></div>` : ''}</section>`);
    // review panel
    if (c.status === 'submitted') s.push(reviewPanel(c, p));
    // comments
    const stampLine = k => { const w = M.who(k); return `${esc(w.name)}${w.email ? ' &lt;' + esc(w.email) + '&gt;' : ''} (${esc(M.roleName(w.role))}) &middot; ${esc(M.fmtDT(w.ts))}${w.server ? ' (server time)' : ''}`; };
    s.push(`<section class="card"><h3>Comments</h3>${(c.comments || []).map(k => `<div class="cm ${k.kind === 'flag' ? 'flagged' : ''}"><div class="muted small">${stampLine(k)}${k.kind === 'flag' ? ' &middot; <b>FLAG</b>' : ''}</div>${esc(k.text)}</div>`).join('') || '<p class="muted">No comments yet.</p>'}
      ${ROLE === 'engineer' ? '<p class="muted small">Engineer comments on the decision go in the review panel.</p>' : ''}
      <label class="fld"><span>${ROLE === 'admin' ? 'Advisory comment (does not approve or reject)' : 'Add a comment'}</span><textarea id="newComment" rows="2"></textarea></label>
      ${ROLE === 'admin' ? '<label class="chk"><input type="checkbox" id="newFlag"> Flag this connection as an issue</label>' : ''}
      <button class="btn" data-act="addComment">Post comment</button></section>`);
    s.push(`<details class="card"><summary><b>History</b> (${c.history.length})</summary>${[...c.history].reverse().map(h => `<div class="hist"><span class="muted small">${stampLine(h)}</span><br>${esc(h.action)}</div>`).join('')}</details>`);
    // action bar
    let bar = '';
    if (canEdit) { const miss = M.missing(c); bar = `<div class="actionbar">${miss.length ? `<div class="miss">Missing: ${esc(miss.join(', '))}</div>` : ''}<button class="btn primary big" data-act="submitConn">Submit${c.rev ? ' Rev ' + c.rev : ''} for review</button>${c.status === 'draft' && !c.revisions.length && (!c.pin || c.pin.added) ? '<button class="btn quiet" data-act="delConn">Delete draft</button>' : ''}</div>`; }
    else if (ROLE === 'crew' && M.isApproved(c)) bar = `<div class="actionbar"><button class="btn big" data-act="reopen">Edit (voids approval)</button></div>`;
    s.push(bar);
    return s.join('');
  }


  async function pinCard(c, p) {
    const m = (p.marks || []).find(x => x.id === c.pin.mark), sp = c.spec || {};
    const sibs = (await DB.byProject(p.id)).filter(x => x.pin && x.pin.mark === c.pin.mark).sort((a, b) => a.pin.order - b.pin.order), i = sibs.findIndex(x => x.id === c.id);
    const row = (k, v) => v ? `<div class="kv"><div class="k">${k}</div><div class="v">${esc(v)}</div></div>` : '';
    if (m) { ST.syncPins(m, sibs); ST.ensure(m, sibs); }
    const stop = m && ST.stopOf(m, c.pin.id);
    const stopHoles = stop ? stop.holeIds : [];
    const stopLinks = stopHoles.length > 1 ? `<div class="banner info small"><b>Photo stop ${esc(stop.label)}.</b> One photo marks every hole in this stop done. Covers ${sibs.filter(x => stopHoles.includes(ST.holeId(x))).map(x => x.id === c.id ? `<b>${esc(x.pin.label)}</b>` : `<a href="#/c/${x.id}">${esc(x.pin.label)}</a>`).join(', ')}.</div>` : '';
    return `<section class="card spec"><div class="row between"><h3>Pin ${esc(c.pin.label)} on ${esc(c.pin.mark)}</h3>${c.pin.locConfirm ? '<span class="chip s-rev">Location to confirm</span>' : ''}</div>
      ${stopLinks}
      <a class="minimap" href="#/m/${p.id}/${esc(c.pin.mark)}" aria-label="Show on the snapshot"><img data-pid="${m ? m.snapId : ''}" alt="Where this pin is on ${esc(c.pin.mark)}"><span class="mpin cur k-${c.pin.kind} st-${M.pinStatus(c)}" style="left:${c.pin.x * 100}%;top:${c.pin.y * 100}%">${esc(c.pin.label)}</span></a>
      <div class="row between gap"><button class="btn" data-act="gotoPin" data-cid="${sibs[i - 1] ? sibs[i - 1].id : ''}" ${i > 0 ? '' : 'disabled'}>&larr; Pin ${i > 0 ? esc(sibs[i - 1].pin.label) : ''}</button><a class="btn" href="#/m/${p.id}/${esc(c.pin.mark)}">Map</a><button class="btn" data-act="gotoPin" data-cid="${sibs[i + 1] ? sibs[i + 1].id : ''}" ${i < sibs.length - 1 ? '' : 'disabled'}>Pin ${i < sibs.length - 1 ? esc(sibs[i + 1].pin.label) : ''} &rarr;</button></div>
      <h4>From the engineer's drawing (read-only)</h4>
      ${row('Connection ID', c.fields.connId)}${row('Type', sp.type)}${row("Engineer's callout", sp.callout)}${row('Hardware per detail', sp.hardware)}${row('Detail reference', sp.detail)}${row('Design load per point', sp.load)}
      ${c.pin.locConfirm ? row('Location', 'To confirm. ' + (c.pin.locNote || '')) : ''}
      ${(sp.confirm || []).length ? `<div class="kv"><div class="k">To confirm</div><ul class="small">${sp.confirm.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}</section>`;
  }

  function reviewPanel(c, p) {
    const e = Object.assign({}, p.eor, ENGP);
    const inp = (n, l, v, extra = '') => `<label class="fld"><span>${l}</span><input name="${n}" value="${esc(v)}" ${extra}></label>`;
    if (ROLE !== 'engineer') return `<section class="card"><h3>Review</h3><p class="muted">Only the engineer role can approve, approve as noted, send back or reject. Switch to Engineer to review (demo toggle).</p></section>`;
    return `<section class="card review"><h3>Engineer review</h3>
      <p class="muted small">Tap each photo to add numbered pins. Then record your decision.</p>
      <label class="fld"><span>Design load per point (from your calc; crew cannot edit)</span><input id="rvLoad" value="${esc(c.designLoad)}" placeholder="e.g. 150 lb"></label>
      <div class="decs">${CFG.decisions.map((d, i) => `<label class="dec-opt ${d.key}"><input type="radio" name="decision" value="${d.key}"><span>${d.label}</span></label>`).join('')}</div>
      <label class="fld"><span>Comment (required unless plain Approved)</span><textarea id="rvComment" rows="3"></textarea></label>
      <div class="grid2">${inp('rvName', 'Reviewer name *', e.name)}${inp('rvFirm', 'Firm *', e.firm)}${inp('rvPe', 'PE license no. (required to approve)', e.pe)}${inp('rvState', 'PE state', e.state)}</div>
      <label class="fld"><span>Date / time</span><input id="rvAt" type="datetime-local" value="${M.localInput()}"></label>
      <div class="fld"><span>Signature (required to approve)</span>${sigHtml('rv')}</div>
      <div class="fld"><span>PE stamp image (optional; only if you choose to apply it)</span><input type="file" id="rvStamp" accept="image/*"><img id="rvStampPrev" class="sigimg hidden" alt="stamp preview"></div>
      <div id="reviewErr" class="err" role="alert"></div>
      <button class="btn primary big" data-act="recordDecision">Record decision</button></section>`;
  }

  async function viewSignoff(id) {
    const p = await DB.get('projects', id); const s = M.stats(await DB.byProject(id));
    if (ROLE !== 'engineer') return `<a class="back" href="#/p/${id}">&larr; Back</a><h1>Final sign-off</h1><div class="card">Only the engineer role can sign off. Switch to Engineer (demo toggle).</div>`;
    if (!s.complete) return `<a class="back" href="#/p/${id}">&larr; Back</a><h1>Final sign-off</h1><div class="card">Sign-off opens once every connection is approved.</div>`;
    const e = Object.assign({}, p.eor, ENGP), g = p.signoff || {};
    const inp = (n, l, v) => `<label class="fld"><span>${l}</span><input name="${n}" value="${esc(v)}"></label>`;
    return `<a class="back" href="#/p/${id}">&larr; Back</a><h1>Final sign-off</h1>
      <section class="card"><p>${s.total} of ${s.total} connections approved. This page seals the FINAL report with the engineer of record's sign-off.</p>
      <div class="grid2">${inp('soName', 'Engineer of record *', e.name)}${inp('soFirm', 'Firm *', e.firm)}${inp('soPe', 'PE license no. *', e.pe)}${inp('soState', 'PE state', e.state)}</div>
      <div class="fld"><span>Signature *</span>${sigHtml('so')}</div>
      <div class="fld"><span>PE stamp image (optional)</span><input type="file" id="soStamp" accept="image/*"></div>
      <h3>General contractor (optional)</h3><div class="grid2">${inp('gcName', 'Name', g.gcName)}${inp('gcTitle', 'Title', g.gcTitle)}</div>
      <div id="soErr" class="err"></div><button class="btn primary big" data-act="saveSignoff">Save final sign-off</button></section>`;
  }

  // ---------- signature widget ----------
  const SIG = {};
  const sigHtml = id => `<div class="sig" data-sig="${id}"><div class="seg2"><button type="button" class="on" data-act="sigMode" data-id="${id}" data-mode="draw">Draw</button><button type="button" data-act="sigMode" data-id="${id}" data-mode="type">Type</button></div>
    <div class="sigdraw"><canvas width="600" height="200"></canvas><button type="button" class="btn quiet" data-act="sigClear" data-id="${id}">Clear</button></div>
    <div class="sigtype hidden"><input type="text" placeholder="Type full name" data-sigtext="${id}"></div></div>`;
  function initSigs() {
    document.querySelectorAll('.sig').forEach(w => {
      const id = w.dataset.sig, cv = w.querySelector('canvas'), g = cv.getContext('2d'); SIG[id] = { mode: 'draw', drawn: false };
      g.lineWidth = 4; g.lineCap = 'round'; g.strokeStyle = '#1a2b6d'; let down = false;
      const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
      cv.addEventListener('pointerdown', e => { down = true; cv.setPointerCapture(e.pointerId); const [x, y] = pt(e); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 0.1, y); g.stroke(); SIG[id].drawn = true; });
      cv.addEventListener('pointermove', e => { if (!down) return; const [x, y] = pt(e); g.lineTo(x, y); g.stroke(); });
      ['pointerup', 'pointercancel'].forEach(t => cv.addEventListener(t, () => down = false));
    });
  }
  function getSig(id) {
    const w = document.querySelector(`.sig[data-sig="${id}"]`); if (!w) return null;
    if (SIG[id].mode === 'draw') return SIG[id].drawn ? w.querySelector('canvas').toDataURL('image/png') : null;
    const t = w.querySelector('input').value.trim(); return t ? IMG.typedSignature(t) : null;
  }
  async function stampOf(inputId) {
    const fl = $('#' + inputId).files[0]; if (!fl) return null;
    const r = await IMG.compress(fl, 500, 0.85); return IMG.blobToDataUrl(r.blob);
  }

  // ---------- photo viewer ----------
  async function openViewer(pid) {
    const c = await curConn(); const list = [...c.photos].sort((a, b) => a.rev - b.rev);
    VIEW = { id: c.id, pid, pin: VIEW && VIEW.pin };
    await paintViewer(c, list);
  }
  async function paintViewer(c, list) {
    list = list || [...c.photos].sort((a, b) => a.rev - b.rev);
    const i = list.findIndex(x => x.id === VIEW.pid), p = list[i]; if (!p) return closeViewer();
    const canPin = ROLE === 'engineer' && c.status === 'submitted' && p.rev === c.rev;
    if (!canPin) VIEW.pin = false;
    $('#modal').innerHTML = `<div class="sheet"><div class="mhead"><b>${esc(M.slotLabel(p.slot))} &middot; Rev ${p.rev}</b><button class="btn" data-act="closeViewer">Close</button></div>
      <div class="imgwrap ${VIEW.pin ? 'pinmode' : ''}" id="imgwrap"><img id="pinimg" data-pid="${p.id}" alt="">${(p.pins || []).map((pn, n) => `<span class="pin" style="left:${pn.x * 100}%;top:${pn.y * 100}%">${n + 1}</span>`).join('')}</div>
      <div class="row between"><button class="btn" data-act="navPhoto" data-d="-1" ${i === 0 ? 'disabled' : ''}>&larr; Prev</button><span class="muted small">${i + 1} / ${list.length}</span><button class="btn" data-act="navPhoto" data-d="1" ${i === list.length - 1 ? 'disabled' : ''}>Next &rarr;</button></div>
      <div class="muted small meta">Taken: ${p.takenAt ? esc(M.fmtDT(p.takenAt)) : 'not in file (no EXIF time)'} &middot; Uploaded: ${p.up ? esc(M.whoTxt(M.who(p))) + ', ' + esc(M.fmtDT(p.up.at)) + ' (server time)' : esc(M.fmtDT(p.uploadedAt))}${p.gps ? ` &middot; GPS ${p.gps.lat}, ${p.gps.lon}` : ' &middot; no GPS'}</div>
      ${canPin ? `<button class="btn ${VIEW.pin ? 'primary' : ''} big" data-act="togglePin">${VIEW.pin ? 'Tap the photo to place a pin (tap here to stop)' : 'Add pin markup'}</button>` : ''}
      ${(p.pins || []).map((pn, n) => `<div class="pinrow"><span class="pinb">${n + 1}</span>${canPin ? `<input data-pinnote="${n}" value="${esc(pn.note)}" placeholder="Note for pin ${n + 1}"><button class="btn quiet" data-act="delPin" data-n="${n}">Remove</button>` : `<span>${esc(pn.note || '(no note)')}</span>`}</div>`).join('')}</div>`;
    $('#modal').classList.add('open'); document.body.classList.add('noscroll'); hydrate($('#modal'));
  }
  function closeViewer() { VIEW = null; $('#modal').classList.remove('open'); $('#modal').innerHTML = ''; document.body.classList.remove('noscroll'); }

  // ---------- actions ----------
  const ACT = {
    role(el) { ROLE = el.dataset.r; localStorage.setItem('role', ROLE); FILTER = null; closeViewer(); render(); },
    filter(el) { FILTER = el.dataset.k; render(); },
    async pwLogin() {
      const f = $('#loginForm'), email = f.email.value.trim().toLowerCase(), pw = f.password.value, msg = $('#loginMsg');
      if (!email || !pw) { msg.innerHTML = '<span class="bad">Enter your e-mail and password.</span>'; return; }
      msg.textContent = 'Signing in...'; const { error } = await CLOUD.password(email, pw);
      if (error) { msg.innerHTML = `<span class="bad">${esc(niceErr(error))}</span>`; return; }
      location.hash = '#/'; await enterMode('cloud');
    },
    async forgot() {
      const f = $('#loginForm'), email = f.email.value.trim().toLowerCase(), msg = $('#loginMsg'); if (!email) { msg.innerHTML = '<span class="bad">Enter your e-mail address first.</span>'; return; }
      const { error } = await CLOUD.reset(email); msg.innerHTML = error ? `<span class="bad">${esc(niceErr(error))}</span>` : 'If that address is invited, a link to set a new password is on its way.';
    },
    async googleIn() { const { error } = await CLOUD.google(); if (error) toast(niceErr(error), true); },
    async demoIn() { history.replaceState(null, '', location.pathname + '#/'); await enterMode('demo', true); },
    async leaveDemo() { history.replaceState(null, '', location.pathname + '#/'); await enterMode('cloud'); },
    async signOut() { await CLOUD.signOut(); ME = null; AUTH = { state: 'out' }; NOTICE = ''; URLS.clear(); location.hash = '#/'; render(); },
    async setTempPw(el) {
      const pw = prompt('New password for ' + el.dataset.email + ' (8 or more characters). Tell them in person.'); if (!pw) return;
      try { await CLOUD.admin({ action: 'setPassword', user_id: el.dataset.uid, password: pw }); toast('Password set for ' + el.dataset.email); } catch (e) { toast(e.message, true); }
    },
    async setActive(el) {
      try { await CLOUD.admin({ action: 'setActive', user_id: el.dataset.uid, active: el.dataset.on === '1' }); render(); } catch (e) { toast(e.message, true); }
    },
    async rmInvite(el) { if (!confirm('Remove the invitation for ' + el.dataset.email + '?')) return; try { await CLOUD.admin({ action: 'removeInvite', email: el.dataset.email }); render(); } catch (e) { toast(e.message, true); } },
    async loadDemo() { toast('Loading demo...'); const id = await DEMO.load(); FILTER = null; location.hash = '#/p/' + id; toast('Demo project loaded (sample data only)'); },
    async resetAll() { if (!confirm('Delete ALL projects and photos stored on this device?')) return; for (const s of ['projects', 'connections', 'blobs']) await DB.clear(s); URLS.clear(); render(); },
    async addConn() {
      const pid = routeId(), f = {};
      CFG.fieldList.forEach(fl => { if (fl.def) f[fl.key] = fl.def; });
      f.installer = LASTINST || ''; f.installDate = M.localInput();
      const c = { id: M.uid('cn'), projectId: pid, status: 'draft', rev: 0, fields: f, photos: [], revisions: [], comments: [], history: [], designLoad: '', createdAt: M.now() };
      ROLE = 'crew'; addHist(c, 'Created connection record'); await DB.put('connections', c); location.hash = '#/c/' + c.id;
    },
    async loadDD() {
      if (!DDDATA) return toast('Local D19 / D20 data is not available here', true);
      const ex = await DB.get('projects', DDDATA.project.id); if (ex && !confirm('Reload D19 / D20 from the drawings? This replaces the current records and photos for these two marks on this device.')) return;
      toast('Loading D19 / D20...'); for (const p of (await DB.byProject(DDDATA.project.id)).flatMap(c => c.photos)) await DB.del('blobs', p.id);
      const id = await MK.loadLocal(DDDATA); FILTER = null; location.hash = '#/p/' + id; toast('D19 / D20 loaded (stays in this browser)');
    },
    layer(el) { LAYER.k = el.dataset.k; if (LAYER.k !== 'stops') SEDIT = { on: false, sel: null, merge: false }; render(); },
    zoom(el) {
      const z = +el.dataset.z, sc = $('#mapscroll'), mi = $('#mapin'); if (!sc || !mi) return;
      const cx = (sc.scrollLeft + sc.clientWidth / 2) / mi.offsetWidth, cy = (sc.scrollTop + sc.clientHeight / 2) / mi.offsetHeight;
      MAPZ = z; mi.style.setProperty('--z', z); mi.classList.toggle('zl', z >= 4);
      document.querySelectorAll('[data-act=zoom]').forEach(b => b.classList.toggle('on', +b.dataset.z === z));
      sc.scrollLeft = cx * mi.offsetWidth - sc.clientWidth / 2; sc.scrollTop = cy * mi.offsetHeight - sc.clientHeight / 2;
    },
    openPin(el) { if (isSimple()) { SELPIN = el.dataset.cid; render(); return; } location.hash = '#/c/' + el.dataset.cid; },
    closePin() { SELPIN = null; render(); },
    demoAsEng() { ROLE = 'engineer'; localStorage.setItem('role', ROLE); SELPIN = null; FILTER = null; render(); },
    gotoPin(el) { if (el.dataset.cid) location.hash = '#/c/' + el.dataset.cid; },
    pinEdit() { if (ROLE === 'crew') return; PEDIT.on = !PEDIT.on; PEDIT.add = false; PEDIT.sel = null; if (PEDIT.on) SEDIT = { on: false, sel: null, merge: false }; render(); },
    pinAdd() { PEDIT.add = !PEDIT.add; PEDIT.sel = null; render(); },
    selPin(el) { PEDIT.sel = el.dataset.cid; PEDIT.add = false; render(); },
    stopEdit() { if (ROLE === 'crew') return; SEDIT.on = !SEDIT.on; SEDIT.merge = false; if (!SEDIT.on) SEDIT.sel = null; if (SEDIT.on) { PEDIT = { on: false, add: false, sel: null, kind: PEDIT.kind }; LAYER.k = 'stops'; } render(); },
    selStop(el) {
      const id = el.dataset.sid;
      if (SEDIT.merge && SEDIT.sel && SEDIT.sel !== id) { ACT.stopMergeDo(SEDIT.sel, id); return; }
      SEDIT.sel = id; SEDIT.merge = false; render();
    },
    openStop(el) { if (el.dataset.cid) location.hash = '#/c/' + el.dataset.cid; },
    stopMerge() { if (!SEDIT.sel) return; SEDIT.merge = !SEDIT.merge; render(); },
    async stopMergeDo(a, b) {
      const hash = location.hash.match(/#\/m\/([^/]+)\/([^/]+)/); if (!hash) return;
      const p = await DB.get('projects', hash[1]), m = p.marks.find(x => x.id === decodeURIComponent(hash[2]));
      const conns = (await DB.byProject(p.id)).filter(c => c.pin && c.pin.mark === m.id);
      ST.syncPins(m, conns);
      const merged = ST.merge(m, a, b);
      if (!merged) { toast('Could not merge those stops', true); return; }
      // Share existing photos across the merged stop so every hole stays in sync.
      const members = conns.filter(c => merged.holeIds.includes(ST.holeId(c)));
      const pics = [];
      members.forEach(c => (c.photos || []).forEach(ph => { if (!pics.some(x => x.id === ph.id && x.rev === ph.rev)) pics.push(ph); }));
      for (const rec of pics) await ST.applyPhoto(members.filter(c => M.isEditable(c) || true), rec, null, DB, null);
      await DB.put('projects', p);
      SEDIT.sel = merged.id; SEDIT.merge = false;
      toast('Merged into ' + merged.label + ' (' + merged.holeIds.length + ' holes)');
      render();
    },
    async stopSplit(el) {
      const hash = location.hash.match(/#\/m\/([^/]+)\/([^/]+)/); if (!hash) return;
      const p = await DB.get('projects', hash[1]), m = p.marks.find(x => x.id === decodeURIComponent(hash[2]));
      const conns = (await DB.byProject(p.id)).filter(c => c.pin && c.pin.mark === m.id);
      ST.syncPins(m, conns);
      const neu = ST.split(m, el.dataset.sid, [el.dataset.hid]);
      if (!neu) { toast('Could not split that hole off', true); return; }
      await DB.put('projects', p);
      SEDIT.sel = neu.id; SEDIT.merge = false;
      toast('Split ' + el.dataset.hid.split('-').pop() + ' into its own stop');
      render();
    },
    async stopReset() {
      if (!confirm('Reset photo stops to the automatic 1-foot groups? Manual splits and merges on this mark will be lost.')) return;
      const hash = location.hash.match(/#\/m\/([^/]+)\/([^/]+)/); if (!hash) return;
      const p = await DB.get('projects', hash[1]), m = p.marks.find(x => x.id === decodeURIComponent(hash[2]));
      const conns = (await DB.byProject(p.id)).filter(c => c.pin && c.pin.mark === m.id);
      ST.syncPins(m, conns);
      m.stopsManual = false; m.stops = [];
      ST.ensure(m, conns);
      await DB.put('projects', p);
      SEDIT.sel = null; SEDIT.merge = false;
      toast('Restored automatic photo stops (' + (m.stops || []).length + ')');
      render();
    },
    async pinLoc() {
      const c = await DB.get('connections', PEDIT.sel); if (!c) return; c.pin.locConfirm = !c.pin.locConfirm; if (!c.pin.locConfirm) c.pin.locNote = '';
      addHist(c, c.pin.locConfirm ? 'Pin flagged: location to confirm' : 'Pin location confirmed'); await DB.put('connections', c); render();
    },
    async pinRm() {
      const c = await DB.get('connections', PEDIT.sel); if (!c || !c.pin.added) return; if (!confirm('Remove this pin and its empty record?')) return;
      const p = await DB.get('projects', c.projectId), m = p && (p.marks || []).find(x => x.id === c.pin.mark); if (m) { ST.removeHole(m, ST.holeId(c)); try { await DB.put('projects', p); } catch (e) {} } await DB.del('connections', c.id); PEDIT.sel = null; render();
    },
    async delConn() { if (!confirm('Delete this draft and its photos?')) return; const c = await curConn(); for (const p of c.photos) await DB.del('blobs', p.id); await DB.del('connections', c.id); location.hash = c.pin ? '#/m/' + c.projectId + '/' + c.pin.mark : '#/p/' + c.projectId; },
    async submitConn() {
      const c = await curConn(); const miss = M.missing(c);
      if (miss.length) { toast('Still needed: ' + miss.join(', '), true); return; }
      c.status = 'submitted'; c.revisions.push({ rev: c.rev, submittedAt: M.now(), decision: null }); addHist(c, `Submitted Rev ${c.rev} for review`);
      LASTINST = c.fields.installer; kv.set('lastInstaller', LASTINST); await DB.put('connections', c); toast('Submitted. The engineer will see it in the review queue.'); location.hash = '#/p/' + c.projectId;
    },
    async reopen() {
      if (!confirm('Editing an approved connection voids the approval and sends it back to review. Continue?')) return;
      const c = await curConn(); const r = c.revisions[c.revisions.length - 1]; if (r) r.voided = true;
      c.rev += 1; c.status = 'reopened'; addHist(c, `Approval voided; reopened as Rev ${c.rev}`);
      if (MODE === 'demo') { const p = await DB.get('projects', c.projectId); if (p.signoff) { delete p.signoff; await DB.put('projects', p); } }
      await DB.put('connections', c); toast('Approval voided. Record reopened for edits.'); render();
    },
    async delPhoto(el) { const c = await curConn(); c.photos = c.photos.filter(p => p.id !== el.dataset.pid); await DB.del('blobs', el.dataset.pid); addHist(c, 'Removed a photo'); await DB.put('connections', c); render(); },
    async viewPhoto(el) { openViewer(el.dataset.pid); },
    closeViewer,
    async navPhoto(el) { const c = await curConn(); const list = [...c.photos].sort((a, b) => a.rev - b.rev); const i = list.findIndex(x => x.id === VIEW.pid) + +el.dataset.d; if (list[i]) { VIEW.pid = list[i].id; paintViewer(c, list); } },
    togglePin() { VIEW.pin = !VIEW.pin; curConn().then(c => paintViewer(c)); },
    async delPin(el) { const c = await curConn(); const p = c.photos.find(x => x.id === VIEW.pid); p.pins.splice(+el.dataset.n, 1); await DB.put('connections', c); paintViewer(c); },
    async addComment() {
      const t = $('#newComment').value.trim(); if (!t) return toast('Type a comment first', true);
      const c = await curConn(); const flag = ROLE === 'admin' && $('#newFlag') && $('#newFlag').checked;
      c.comments.push({ ts: M.now(), who: whoName(), role: ROLE, kind: flag ? 'flag' : 'comment', text: t }); addHist(c, flag ? 'Flagged an issue (advisory)' : 'Added a comment');
      await DB.put('connections', c); render();
    },
    sigMode(el) { const w = el.closest('.sig'), id = el.dataset.id; SIG[id].mode = el.dataset.mode; w.querySelectorAll('.seg2 button').forEach(b => b.classList.toggle('on', b === el)); w.querySelector('.sigdraw').classList.toggle('hidden', el.dataset.mode !== 'draw'); w.querySelector('.sigtype').classList.toggle('hidden', el.dataset.mode !== 'type'); },
    sigClear(el) { const cv = el.closest('.sig').querySelector('canvas'); cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); SIG[el.dataset.id].drawn = false; },
    async recordDecision() {
      if (ROLE !== 'engineer') return toast('Only the engineer role can record a decision', true);
      const v = n => ($('[name="' + n + '"]') || $('#' + n)).value.trim(), key = (document.querySelector('[name=decision]:checked') || {}).value, err = [];
      const comment = $('#rvComment').value.trim(), sig = getSig('rv'), appr = key === 'approved' || key === 'approved_noted';
      if (!key) err.push('Choose a decision.');
      if (!v('rvName')) err.push('Reviewer name is required.'); if (!v('rvFirm')) err.push('Firm is required.');
      if (key && key !== 'approved' && !comment) err.push('A comment is required for this decision.');
      if (appr && !v('rvPe')) err.push('PE license number is required to approve.');
      if (appr && !sig) err.push('A signature (drawn or typed) is required to approve.');
      if (!$('#rvAt').value) err.push('Date / time is required.');
      if (err.length) { $('#reviewErr').innerHTML = err.map(esc).join('<br>'); return; }
      const c = await curConn(), stamp = appr ? await stampOf('rvStamp') : null;
      const rv = c.revisions[c.revisions.length - 1];
      rv.decision = { key, name: v('rvName'), firm: v('rvFirm'), pe: v('rvPe'), peState: v('rvState'), comment, at: new Date($('#rvAt').value).toISOString(), signature: sig, stamp };
      c.designLoad = $('#rvLoad').value.trim(); c.status = key; if (!appr) c.rev += 1;
      addHist(c, `${CFG.status[key].label}${comment ? ': ' + comment : ''}`);
      ENGP = { name: v('rvName'), firm: v('rvFirm'), pe: v('rvPe'), state: v('rvState') }; kv.set('engProfile', ENGP);
      await DB.put('connections', c); toast(CFG.status[key].label + ' recorded'); location.hash = '#/p/' + c.projectId;
    },
    async saveSignoff() {
      const v = n => $('[name="' + n + '"]').value.trim(), sig = getSig('so'), err = [];
      if (!v('soName') || !v('soFirm')) err.push('Name and firm are required.'); if (!v('soPe')) err.push('PE license number is required.'); if (!sig) err.push('Signature is required.');
      if (err.length) { $('#soErr').innerHTML = err.map(esc).join('<br>'); return; }
      const id = routeId(), p = await DB.get('projects', id);
      p.signoff = { name: v('soName'), firm: v('soFirm'), pe: v('soPe'), state: v('soState'), signature: sig, stamp: await stampOf('soStamp'), gcName: v('gcName'), gcTitle: v('gcTitle'), at: M.now() };
      ENGP = { name: p.signoff.name, firm: p.signoff.firm, pe: p.signoff.pe, state: p.signoff.state }; kv.set('engProfile', ENGP);
      await DB.put('projects', p); toast('Final sign-off saved'); location.hash = '#/p/' + id;
    },
    async exportPdf() {
      toast('Building PDF...'); const id = routeId(), p = await DB.get('projects', id);
      const conns = (await DB.byProject(id)).sort(M.sortConns);
      if (!conns.length) return toast('Add at least one connection first', true);
      const blobs = {}; for (const c of conns) for (const ph of c.photos) { const b = await DB.get('blobs', ph.id); if (b) blobs[ph.id] = b.blob; }
      for (const m of (p.marks || [])) { const b = await DB.get('blobs', m.snapId); if (b) blobs[m.snapId] = b.blob; }
      p.reportRev = (p.reportRev || 0) + 1; if (MODE === 'demo' || ROLE !== 'crew') { try { await DB.put('projects', p); } catch (e) { /* report still builds */ } }
      const { doc, final, pages } = await PDF.build(p, conns, blobs, { by: ME ? { name: ME.name, email: ME.email, role: ME.role } : null });
      const name = `${p.name.replace(/[^A-Za-z0-9]+/g, '_').slice(0, 50)}_${final ? 'FINAL' : 'DRAFT'}_rev${p.reportRev}.pdf`;
      doc.save(name); toast(`${final ? 'FINAL' : 'DRAFT'} report saved (${pages} pages)`);
    }
  };
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (el && ACT[el.dataset.act]) { e.preventDefault(); ACT[el.dataset.act](el, e); return; }
    const w = e.target.closest('#pinimg');
    if (w && VIEW && VIEW.pin) addPin(e, w);
    const mi = e.target.closest('#mapimg');
    if (mi && PEDIT.on) placePin(e, mi);
  });
  async function placePin(e, img) {
    const [, pid, mid] = (location.hash.match(/#\/m\/([^/]+)\/([^/]+)/) || []); if (!pid) return;
    const r = img.getBoundingClientRect(), x = +((e.clientX - r.left) / r.width).toFixed(4), y = +((e.clientY - r.top) / r.height).toFixed(4);
    const p = await DB.get('projects', pid), m = p.marks.find(k => k.id === mid), conns = (await DB.byProject(pid)).filter(c => c.pin && c.pin.mark === mid);
    if (PEDIT.add) {
      const k = MK.KIND[PEDIT.kind] || MK.KIND.other, n = conns.filter(c => c.pin.kind === PEDIT.kind).reduce((a, c) => Math.max(a, parseInt(c.pin.label.slice(1)) || 0), 0) + 1, label = k.prefix + n;
      const pin = { id: `${mid}-${k.prefix}${String(n).padStart(2, '0')}`, label, kind: PEDIT.kind, x, y, locConfirm: true, added: true, area: m.area,
        locNote: `Placed by ${ROLE === 'engineer' ? 'the engineer' : 'the admin'} on the snapshot; confirm against the drawing.`,
        spec: { type: '[confirm]', callout: 'Added on the snapshot. Not taken from the engineer\'s drawing [confirm].', hardware: '[confirm]', detail: '[confirm]', load: '[confirm]', confirm: ['Connection details for this added pin [confirm]'] } };
      const c = MK.makeConn(p, m, pin, conns.reduce((a, c2) => Math.max(a, c2.pin.order), 0) + 1, whoName()); c.history[0].role = ROLE;
      ST.syncPins(m, conns.concat([c])); ST.addHole(m, pin); m.stopsManual = true; try { await DB.put('projects', p); } catch (e) {} await DB.put('connections', c); PEDIT.add = false; PEDIT.sel = c.id; toast('Pin ' + label + ' added (flagged: location to confirm)');
    } else if (PEDIT.sel) {
      const c = await DB.get('connections', PEDIT.sel); if (!c) return; c.pin.x = x; c.pin.y = y; addHist(c, `Pin ${c.pin.label} moved on the snapshot`); await DB.put('connections', c); try { const all = (await DB.byProject(p.id)).filter(x => x.pin && x.pin.mark === mid); ST.syncPins(m, all); ST.ensure(m, all); await DB.put('projects', p); } catch (e) {} toast('Pin ' + c.pin.label + ' moved');
    } else return;
    render();
  }
  async function addPin(e, img) {
    const r = img.getBoundingClientRect(), c = await curConn(), p = c.photos.find(x => x.id === VIEW.pid);
    p.pins.push({ x: +((e.clientX - r.left) / r.width).toFixed(4), y: +((e.clientY - r.top) / r.height).toFixed(4), note: '' });
    await DB.put('connections', c); await paintViewer(c); const ins = document.querySelectorAll('[data-pinnote]'); if (ins.length) ins[ins.length - 1].focus();
  }
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.roleuid) { const { error } = await CLOUD.sb.from('profiles').update({ role: t.value }).eq('id', t.dataset.roleuid); if (error) { toast(niceErr(error), true); render(); } else toast('Role changed to ' + M.roleName(t.value)); return; }
    if (t.name === 'mode' && t.form && t.form.id === 'inviteForm') { $('#tmpPwFld').classList.toggle('hidden', t.value !== 'password'); return; }
    if (t.dataset.pk !== undefined) { PEDIT.kind = t.value; return; }
    if (t.dataset.pinnote !== undefined) { const c = await curConn(), p = c.photos.find(x => x.id === VIEW.pid); p.pins[+t.dataset.pinnote].note = t.value; await DB.put('connections', c); return; }
    if (t.dataset.f) {
      const c = await curConn(); if (!M.isEditable(c)) return; const fl = CFG.fieldList.find(x => x.key === t.dataset.f);
      if (c.fields[fl.key] === t.value) return; c.fields[fl.key] = t.value;
      if (c.rev > 0) addHist(c, `Edited: ${fl.label}`);
      await DB.put('connections', c); if (fl.key === 'deviation') render(); return;
    }
    if (t.dataset.slot && t.files.length) {
      const c = t.dataset.cid ? await DB.get('connections', t.dataset.cid) : await curConn();
      if (!c || !M.isEditable(c)) return; toast('Saving photo...');
      const take = document.querySelector('label.take'); if (take) take.textContent = 'Saving…';
      try {
        for (const file of t.files) {
          const r = await IMG.process(file), id = M.uid('ph');
          const slot = t.dataset.slot;
          await DB.put('blobs', { id, blob: r.blob });
          c.photos.push({ id, slot, rev: c.rev, w: r.w, h: r.h, takenAt: r.takenAt, gps: r.gps, uploadedAt: M.now(), pins: [], bytes: r.blob.size, origBytes: r.origBytes });
          addHist(c, `Added photo: ${M.slotLabel(slot)} (Rev ${c.rev})`);
        }
        await DB.put('connections', c); toast('Photo saved');
      } catch (err) { toast((err && err.message) || 'Could not save the photo', true); }
      t.value = ''; render(); return;
    }
    if (t.id === 'rvStamp' || t.id === 'soStamp') { const u = await stampOf(t.id); const pv = $('#rvStampPrev'); if (pv && u) { pv.src = u; pv.classList.remove('hidden'); } }
  });
  document.addEventListener('submit', async e => {
    const fid = e.target.id;
    if (fid === 'loginForm') {
      e.preventDefault(); const email = e.target.email.value.trim().toLowerCase(), msg = $('#loginMsg'); if (!email) { msg.innerHTML = '<span class="bad">Enter your e-mail address.</span>'; return; }
      msg.textContent = 'Sending...'; const { error } = await CLOUD.sendLink(email);
      msg.innerHTML = error ? `<span class="bad">${esc(niceErr(error))}</span>` : '<b>Check your e-mail.</b> Open the link on this phone to finish signing in.'; return;
    }
    if (fid === 'nameForm') { e.preventDefault(); const name = e.target.name.value.trim(); if (!name) return; const { error } = await CLOUD.sb.from('profiles').update({ display_name: name }).eq('id', ME.id); if (error) return toast(niceErr(error), true); ME.name = name; toast('Name saved'); renderHeader(); return; }
    if (fid === 'pwForm') { e.preventDefault(); const pw = e.target.pw.value; if (pw.length < 8) return toast('Use at least 8 characters', true); const { error } = await CLOUD.setPassword(pw); if (error) return toast(niceErr(error), true); e.target.reset(); NOTICE = ''; toast('Password saved'); return; }
    if (fid === 'inviteForm') {
      e.preventDefault(); const f = e.target, msg = $('#inviteMsg'); msg.textContent = 'Working...';
      try { const r = await CLOUD.admin({ action: 'invite', email: f.email.value, display_name: f.name.value, role: f.role.value, mode: f.mode.value, password: f.password.value, redirectTo: location.origin + location.pathname });
        NOTICE = (r.warning || r.note || 'Added.') + ' ' + f.email.value.trim(); await render(); NOTICE = ''; } catch (err) { msg.innerHTML = `<span class="bad">${esc(err.message)}</span>`; }
      return;
    }
    if (fid !== 'projForm') return; e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target)), id = e.target.dataset.id;
    const old = id ? await DB.get('projects', id) : {};
    const p = { ...old, id: id || M.uid('pr'), name: fd.name.trim(), address: fd.address, jurisdiction: fd.jurisdiction, codeBasis: fd.codeBasis, gc: fd.gc, createdAt: old.createdAt || M.now(), reportRev: old.reportRev || 0,
      eor: { name: fd.eorName, firm: fd.eorFirm, pe: fd.eorPe, state: fd.eorState } };
    await DB.put('projects', p); location.hash = '#/p/' + p.id;
  });
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && VIEW) closeViewer(); });


  // ---------- sign-in, account, users (cloud mode) ----------
  const niceErr = e => { const m = (e && e.message) || String(e);
    if (/Database error saving new user|not been invited/i.test(m)) return 'That e-mail address has not been invited yet. Ask Daniel to add you.';
    if (/Invalid login/i.test(m)) return 'E-mail or password is not right. If you do not have a password yet, use "E-mail me a sign-in link".';
    if (/rate limit|too many|only request this after/i.test(m)) return 'Too many e-mails were requested. Wait a minute and try again, or sign in with your password.';
    return m; };
  async function viewLogin() {
    const st = await CLOUD.authSettings(), google = st.external && st.external.google;
    const blocked = AUTH.state === 'inactive' ? 'Your account is turned off. Ask Daniel to turn it back on.' : AUTH.state === 'noaccess' ? 'This e-mail address has no access to the app. Ask Daniel to add you.' : AUTH.state === 'error' ? 'Could not load your account: ' + AUTH.message : '';
    return `<h1>Sign in</h1>
      ${NOTICE ? `<div class="banner info">${esc(NOTICE)}</div>` : ''}${blocked ? `<div class="banner warn">${esc(blocked)} ${AUTH.state !== 'error' && AUTH.email ? `<br><button class="btn" data-act="signOut">Use a different account</button>` : ''}</div>` : ''}
      <form class="card" id="loginForm" novalidate>
        <label class="fld"><span>Your e-mail address</span><input name="email" type="email" autocomplete="username" inputmode="email" placeholder="name@company.com" required></label>
        <button class="btn primary big" type="submit">E-mail me a sign-in link</button>
        <p class="muted small">Tap the link in the e-mail on this phone and you are in. No password needed.</p>
        <details><summary>Sign in with a password instead</summary>
          <label class="fld"><span>Password</span><input name="password" type="password" autocomplete="current-password"></label>
          <div class="row gap"><button class="btn big" type="button" data-act="pwLogin">Sign in with password</button><button class="btn quiet" type="button" data-act="forgot">Forgot password</button></div>
        </details>
        <div id="loginMsg" class="small"></div>
      </form>
      ${google ? '<button class="btn big" data-act="googleIn">Continue with Google</button>' : ''}
      <p class="muted small">Only people Daniel has invited can sign in. Every photo, submission and decision is stamped with your name, e-mail and the server time.</p>
      <div class="card"><b>Just looking?</b><p class="muted small">The demo has sample data only. Nothing is saved to the cloud and no real project is shown.</p><button class="btn" data-act="demoIn">Try the demo</button></div>`;
  }
  async function viewMe() {
    if (!ME) return '<p>Sign in first.</p>';
    return `<a class="back" href="#/">&larr; Projects</a><h1>Your account</h1>
      ${NOTICE ? `<div class="banner info">${esc(NOTICE)}</div>` : ''}
      <form class="card" id="nameForm"><label class="fld"><span>Name shown on your photos and decisions</span><input name="name" value="${esc(ME.name)}" required></label>
        <div class="kv"><div class="k">E-mail</div><div class="v">${esc(ME.email)}</div></div><div class="kv"><div class="k">Role</div><div class="v">${esc(M.roleName(ME.role))}</div></div>
        <button class="btn primary" type="submit">Save name</button></form>
      <form class="card" id="pwForm"><h3>Password (optional)</h3><p class="muted small">You can always use an e-mailed sign-in link. A password lets you sign in without waiting for an e-mail.</p>
        <label class="fld"><span>New password (8+ characters)</span><input name="pw" type="password" autocomplete="new-password" minlength="8"></label><button class="btn" type="submit">Save password</button></form>
      <button class="btn quiet" data-act="signOut">Sign out</button>`;
  }
  async function viewUsers() {
    if (ROLE !== 'admin') return '<p>Only the admin can manage users. <a href="#/">Back</a></p>';
    const sb = CLOUD.sb;
    const [{ data: profs, error: e1 }, { data: invs, error: e2 }] = await Promise.all([sb.from('profiles').select('*').order('created_at'), sb.from('invites').select('*').is('accepted_at', null).order('created_at')]);
    if (e1 || e2) return `<div class="card err">${esc((e1 || e2).message)}</div>`;
    const roleSel = (id, v) => `<select data-roleuid="${id}">${['crew', 'engineer', 'admin'].map(r => `<option value="${r}" ${r === v ? 'selected' : ''}>${M.roleName(r)}</option>`).join('')}</select>`;
    const cards = profs.map(u => `<div class="card user ${u.active ? '' : 'off'}"><div class="row between"><b>${esc(u.display_name || u.email)}</b>${u.active ? '' : '<span class="chip s-rej">Off</span>'}</div>
        <div class="muted small">${esc(u.email)} &middot; last seen ${u.last_seen ? esc(M.fmtDT(u.last_seen)) : 'never'}</div>
        <div class="row gap" style="margin-top:8px">${roleSel(u.id, u.role)}<button class="btn" data-act="setTempPw" data-uid="${u.id}" data-email="${esc(u.email)}">Set password</button>${u.id === ME.id ? '' : `<button class="btn quiet" data-act="setActive" data-uid="${u.id}" data-on="${u.active ? 0 : 1}">${u.active ? 'Turn off' : 'Turn on'}</button>`}</div></div>`).join('');
    const pend = invs.map(i => `<div class="card"><div class="row between"><span><b>${esc(i.display_name || i.email)}</b> <span class="muted small">${esc(i.email)}</span></span><span class="chip s-draft">${esc(M.roleName(i.role))} &middot; not signed in yet</span></div>
        <button class="btn quiet" data-act="rmInvite" data-email="${esc(i.email)}">Remove invitation</button></div>`).join('');
    return `<a class="back" href="#/">&larr; Projects</a><h1>Users</h1>
      ${NOTICE ? `<div class="banner info">${esc(NOTICE)}</div>` : ''}
      <form class="card" id="inviteForm"><h3>Invite someone</h3>
        <label class="fld"><span>E-mail address</span><input name="email" type="email" required placeholder="name@gmail.com"></label>
        <label class="fld"><span>Name</span><input name="name" placeholder="First Last"></label>
        <label class="fld"><span>Role</span><select name="role"><option value="crew">Crew (upload photos, submit)</option><option value="engineer">Engineer (the only role that approves)</option><option value="admin">Admin (see everything, manage users)</option></select></label>
        <label class="fld"><span>How should they get in?</span><select name="mode"><option value="allow">Just allow this e-mail (they request a sign-in link themselves)</option><option value="email">Send an invitation e-mail now</option><option value="password">Create the account with a temporary password</option></select></label>
        <label class="fld hidden" id="tmpPwFld"><span>Temporary password (8+ characters, tell them in person)</span><input name="password" minlength="8" autocomplete="off"></label>
        <button class="btn primary big" type="submit">Add person</button><div id="inviteMsg" class="small"></div></form>
      ${pend ? '<h3>Waiting to sign in for the first time</h3>' + pend : ''}
      <h3>People (${profs.length})</h3>${cards}`;
  }
  function renderHeader() {
    const cloud = MODE === 'cloud';
    const simple = isSimple() && !(cloud && !ME);
    document.body.classList.toggle('simple', simple);
    $('#roles').classList.toggle('hidden', cloud || isSimple());
    $('#roleDesc').classList.toggle('hidden', cloud || isSimple());
    $('#who').classList.toggle('hidden', !(cloud && ME));
    if (cloud && ME) {
      $('#who').innerHTML = `<a href="#/me" class="whoname">${esc(ME.name)}</a> <span class="rolechip r-${ME.role}">${esc(M.roleName(ME.role))}</span>${ME.role === 'admin' ? ' <a href="#/users" class="navlink">Users</a>' : ''} <button class="btn quiet sm" data-act="signOut">Sign out</button>`;
      $('#roleDesc').textContent = ROLES[ROLE].desc;
    } else if (cloud) $('#roleDesc').textContent = '';
    else { document.querySelectorAll('#roles button').forEach(b => b.classList.toggle('on', b.dataset.r === ROLE)); $('#roleDesc').textContent = ROLES[ROLE].desc; }
    $('#demoBar').classList.toggle('hidden', MODE !== 'demo');
    $('#demoTag').classList.toggle('hidden', !(MODE === 'demo'));
    $('#leaveDemo').classList.toggle('hidden', MODE !== 'demo');
    document.title = MODE === 'demo' ? 'I-5 Connection Sign-off (demo)' : 'I-5 Connection Sign-off';
  }
  async function enterMode(m, landing) {
    sessionStorage.setItem('mode', m); URLS.clear(); closeViewer(); FILTER = null; LAYER = null; SELPIN = null; CREW.reset(); CREW.reset();
    if (m === 'demo') {
      await window.LOCALDB.open(); window.DB = window.LOCALDB; MODE = 'demo'; ME = null; AUTH = { state: 'out' };
      DDDATA = await MK.probe(); if (DDDATA && !(await DB.get('projects', DDDATA.project.id))) { try { await MK.loadLocal(DDDATA); } catch (e) { console.error(e); } } ENGP = (await kv.get('engProfile')) || {}; LASTINST = (await kv.get('lastInstaller')) || ''; if (landing) ROLE = 'crew'; else ROLE = ['crew', 'engineer', 'admin'].includes(ROLE) ? ROLE : 'crew';
    } else {
      window.DB = CLOUD.DB; MODE = 'cloud'; DDDATA = null; ME = null;
      const hs = await CLOUD.takeHashSession(); AUTH = await CLOUD.me(); ME = AUTH.state === 'ok' ? AUTH.me : null;
      if (ME) { ROLE = ME.role; ENGP = (await kv.get('engProfile')) || {}; ENGP.name = ENGP.name || ME.name; LASTINST = ME.name; CLOUD.touch(ME.id); }
      NOTICE = hs && hs.error ? 'That sign-in link did not work: ' + hs.error + ' Request a new one.' : '';
      if (ME && hs && (hs.type === 'invite' || hs.type === 'recovery')) { NOTICE = 'Welcome. You can set a password here if you want one (optional).'; location.hash = '#/me'; }
    }
    if (m === 'demo' && DDDATA && (landing || !location.hash || location.hash === '#/') && await DB.get('projects', DDDATA.project.id)) { const h = '#/m/' + DDDATA.project.id + '/' + DDDATA.marks[0].id; if (location.hash !== h) { location.hash = h; return; } }
    render();
  }

  // ---------- render ----------
  async function render() {
    const h = location.hash || '#/', parts = h.slice(2).split('/'), y = scrollY;
    const routeKey = parts[0] + '/' + (parts[1] || '') + '/' + (parts[2] || '');
    if (parts[0] !== 'c') { /* leaving connection */ if (VIEW) closeViewer(); }
    let html;
    if (isSimple() && !(MODE === 'cloud' && !ME) && parts[0] !== 'me') { try { await CREW.show(crewCtx); } catch (err) { console.error(err); $('#app').innerHTML = `<div class="card err">Something went wrong: ${esc(err.message)}</div>`; } renderHeader(); return; }
    try {
      if (MODE === 'cloud' && !ME) html = await viewLogin();
      else if (parts[0] === 'me') html = await viewMe();
      else if (parts[0] === 'users') html = await viewUsers();
      else if (parts[0] === 'p' && parts[1]) html = parts[2] === 'edit' ? await viewProjectForm(parts[1]) : parts[2] === 'signoff' ? await viewSignoff(parts[1]) : await viewProject(parts[1]);
      else if (parts[0] === 'c' && parts[1]) html = await viewConn(parts[1]);
      else if (parts[0] === 'm' && parts[1] && parts[2]) html = await viewMark(parts[1], decodeURIComponent(parts[2]));
      else if (parts[0] === 'new') html = await viewProjectForm();
      else html = await viewHome();
    } catch (err) { html = `<div class="card err">Something went wrong: ${esc(err.message)}</div>`; console.error(err); }
    $('#app').innerHTML = html; hydrate(); initSigs();
    renderHeader();
    scrollTo(0, routeKey === lastHash ? y : 0); lastHash = routeKey;
  }
  window.addEventListener('hashchange', render);
  (async () => {
    $('#roles').innerHTML = Object.entries(ROLES).map(([k, r]) => `<button data-act="role" data-r="${k}">${r.label}</button>`).join('');
    CLOUD.sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && MODE === 'cloud') setTimeout(() => { ME = null; AUTH = { state: 'out' }; URLS.clear(); render(); }, 0); });
    const authReturn = /(access_token|error_description|token_hash)=/.test(location.hash), stored = sessionStorage.getItem('mode'), hasSession = !!localStorage.getItem('i5-signoff-auth');
    await enterMode(authReturn || stored === 'cloud' || (stored !== 'demo' && hasSession) ? 'cloud' : 'demo', true);
  })();
  window.addEventListener('unhandledrejection', e => { toast((e.reason && e.reason.message) || 'Something went wrong', true); });
})();
