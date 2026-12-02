/* UI. Hash routes: #/ (projects) #/new #/p/ID #/p/ID/edit #/p/ID/signoff #/c/ID. Roles are a demo toggle, not real auth. */
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ROLES = {
    crew: { label: 'Crew', desc: 'Add connections, take photos, submit for review.' },
    engineer: { label: 'Engineer', desc: 'Review submitted connections. Only this role can approve.' },
    staff: { label: 'I-5 staff', desc: 'View everything. Advisory comments and flags only; cannot approve.' }
  };
  let ROLE = localStorage.getItem('role') || 'crew';
  let FILTER = null, VIEW = null, lastHash = null, DDDATA = null;
  let MAPZ = 1, LAYER = null, PEDIT = { on: false, add: false, sel: null, kind: 'hang' };
  const URLS = new Map();
  const kv = { get: k => DB.get('kv', k), set: (k, v) => DB.put('kv', v, k) };
  const stChip = k => `<span class="chip ${CFG.status[k].cls}">${esc(CFG.status[k].label)}</span>`;
  const routeId = () => (location.hash.match(/#\/[pc]\/([^/]+)/) || [])[1];
  const curConn = async () => DB.get('connections', routeId());
  const toastEl = $('#toast'); let tt;
  function toast(msg, bad) { toastEl.textContent = msg; toastEl.className = 'show' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => toastEl.className = '', 3200); }
  async function urlOf(pid) {
    if (URLS.has(pid)) return URLS.get(pid);
    const b = await DB.get('blobs', pid); if (!b) return ''; const u = URL.createObjectURL(b.blob); URLS.set(pid, u); return u;
  }
  async function hydrate(root = document) { for (const im of root.querySelectorAll('img[data-pid]')) { if (!im.getAttribute('src')) im.src = await urlOf(im.dataset.pid); } }
  const addHist = (c, action) => c.history.push({ ts: M.now(), who: whoName(), role: ROLE, action });
  function whoName() { return ROLE === 'engineer' ? (ENGP.name || 'Engineer') : ROLE === 'staff' ? 'I-5 staff' : (LASTINST || 'Crew'); }
  let ENGP = {}, LASTINST = '';

  // ---------- views ----------
  async function viewHome() {
    const ps = (await DB.all('projects')).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    let cards = '';
    for (const p of ps) {
      const s = M.stats(await DB.byProject(p.id));
      cards += `<a class="card proj" href="#/p/${p.id}"><div class="row between"><div class="ptitle">${esc(p.name)}</div>${s.complete ? '<span class="chip s-ok">Complete</span>' : ''}</div>
        <div class="muted">${esc([p.jurisdiction, p.codeBasis].filter(Boolean).join(' / ') || 'No jurisdiction entered')}</div>
        <div class="bar"><i style="width:${s.pct}%"></i></div><div class="muted">${s.approved} of ${s.total} approved${p.demo ? ' &middot; demo data' : ''}</div></a>`;
    }
    return `<h1>Projects</h1>
      ${ps.length ? cards : `<div class="card empty"><h3>Nothing here yet</h3><p>Load the sample project to click through the whole flow, or start a new project.</p></div>`}
      <div class="stack">${DDDATA ? '<button class="btn primary big" data-act="loadDD">Load Desert Diamond D19 / D20 (this computer only)</button><p class="muted small">Real client drawings. Loaded from a local folder that is never published.</p>' : ''}<button class="btn ${DDDATA ? '' : 'primary '}big" data-act="loadDemo">Load demo data</button>
      <a class="btn big" href="#/new">New project</a>
      ${ps.length ? '<button class="btn quiet" data-act="resetAll">Reset all data on this device</button>' : ''}</div>
      <p class="muted small">Demo: everything is stored only in this browser (IndexedDB). Nothing is uploaded anywhere.</p>`;
  }


  // ---------- mark level: snapshot + pins ----------
  const pinBtn = (c, act) => { const pn = c.pin, st = M.pinStatus(c); if (LAYER.k !== 'all' && LAYER.k !== pn.kind) return '';
    return `<button class="mpin k-${pn.kind} st-${st} ${pn.locConfirm ? 'loc' : ''} ${PEDIT.sel === c.id ? 'sel' : ''}" style="left:${pn.x * 100}%;top:${pn.y * 100}%" data-act="${act}" data-cid="${c.id}" aria-label="Pin ${esc(pn.label)}, ${esc(MK.STATUS_LABEL[st])}${pn.locConfirm ? ', location to confirm' : ''}">${esc(pn.label)}</button>`; };
  async function viewMark(pid, mid) {
    const p = await DB.get('projects', pid), m = p && (p.marks || []).find(x => x.id === mid);
    if (!m) return '<p>Mark not found. <a href="#/">Back</a></p>';
    const conns = (await DB.byProject(pid)).filter(c => c.pin && c.pin.mark === mid).sort((a, b) => a.pin.order - b.pin.order);
    const kinds = [...new Set(conns.map(c => c.pin.kind))];
    if (!LAYER || LAYER.mark !== mid) { LAYER = { mark: mid, k: kinds.includes('hang') ? 'hang' : 'all' }; MAPZ = 1; PEDIT = { on: false, add: false, sel: null, kind: 'hang' }; }
    const canEdit = ROLE !== 'crew'; if (!canEdit) PEDIT = { on: false, add: false, sel: null, kind: PEDIT.kind };
    const s = M.stats(conns), lc = conns.filter(c => c.pin.locConfirm);
    const chips = [['all', 'All', conns.length], ...kinds.map(k => [k, (MK.KIND[k] || MK.KIND.other).label, conns.filter(c => c.pin.kind === k).length])].map(([k, l, n]) => `<button class="fchip ${LAYER.k === k ? 'on' : ''}" data-act="layer" data-k="${k}">${l} <b>${n}</b></button>`).join('');
    const zoom = [1, 2, 4, 6].map(z => `<button class="fchip ${MAPZ === z ? 'on' : ''}" data-act="zoom" data-z="${z}">${z === 1 ? 'Fit' : z + 'x'}</button>`).join('');
    const sel = PEDIT.sel && conns.find(c => c.id === PEDIT.sel);
    const legend = ['none', 'prog', 'sub', 'ok', 'rev', 'rej'].map(k => `<span class="lg"><i class="mpin st-${k} lgdot"></i>${MK.STATUS_LABEL[k]}</span>`).join('') + '<span class="lg"><i class="mpin st-none loc lgdot"></i>Location to confirm</span>';
    const list = conns.map(c => `<a class="card conn pinrowc" href="#/c/${c.id}"><div class="row between"><span><i class="mpin lgdot k-${c.pin.kind} st-${M.pinStatus(c)} ${c.pin.locConfirm ? 'loc' : ''}">${esc(c.pin.label)}</i> <b>${esc(c.fields.connId)}</b></span>${stChip(c.status)}</div>
      <div class="muted small">${esc((c.spec && c.spec.type) || c.fields.type)}${c.pin.locConfirm ? ' &middot; <span class="flag">location to confirm</span>' : ''}${c.spec && c.spec.confirm && c.spec.confirm.length ? ' &middot; ' + c.spec.confirm.length + ' item(s) [confirm]' : ''}</div></a>`).join('');
    const editPanel = PEDIT.on ? `<div class="banner warn small"><b>Edit pins.</b> ${PEDIT.add ? 'Tap the snapshot where the new pin goes.' : sel ? `Tap the snapshot to move <b>${esc(sel.pin.label)}</b>, or tap another pin.` : 'Tap a pin to select it, then tap the snapshot to move it. Or add a new pin.'}
        <div class="row gap" style="margin-top:8px"><select data-pk>${Object.entries(MK.KIND).map(([k, v]) => `<option value="${k}" ${PEDIT.kind === k ? 'selected' : ''}>${v.label.replace(/s$/, '')}</option>`).join('')}</select><button class="btn ${PEDIT.add ? 'primary' : ''}" data-act="pinAdd">${PEDIT.add ? 'Cancel add' : '+ Add pin'}</button>
        ${sel ? `<button class="btn" data-act="pinLoc">${sel.pin.locConfirm ? 'Clear "location to confirm"' : 'Flag "location to confirm"'}</button>${sel.pin.added && !sel.photos.length && sel.status === 'draft' ? '<button class="btn quiet" data-act="pinRm">Remove pin</button>' : ''}` : ''}</div></div>` : '';
    return `<a class="back" href="#/p/${pid}">&larr; ${esc(p.name)}</a>
      <div class="row between mhd"><h1>${esc(m.id)} <span class="muted h1s">${esc(m.name)}</span></h1>${canEdit ? `<button class="btn ${PEDIT.on ? 'primary' : ''}" data-act="pinEdit">${PEDIT.on ? 'Done' : 'Edit pins'}</button>` : ''}</div>
      <div class="muted small">${s.approved} of ${s.total} approved &middot; ${s.submitted} submitted &middot; ${s.needsRev} need revision${lc.length ? ` &middot; <span class="flag">${lc.length} location to confirm</span>` : ''}</div>
      <div class="fchips sm">${chips}</div>
      <div class="fchips sm">${zoom}</div>
      ${editPanel}
      <div class="mapscroll ${PEDIT.on ? 'editing' : ''}" id="mapscroll"><div class="mapin ${MAPZ >= 4 ? 'zl' : ''}" id="mapin" style="--z:${MAPZ}"><img id="mapimg" data-pid="${m.snapId}" alt="Snapshot of ${esc(m.id)} with inspection pins">${conns.map(c => pinBtn(c, PEDIT.on ? 'selPin' : 'openPin')).join('')}</div></div>
      <div class="legend">${legend}</div>
      <p class="muted small">Tap a pin to open its record and add photos. ${canEdit ? '' : 'Placing or moving pins is for the engineer and I-5 staff.'}</p>
      <details class="card"><summary><b>Source and open items [confirm]</b></summary><p class="small"><b>Source.</b> ${esc(m.source)}</p><p class="small">${esc(m.banner)}</p><ul class="small">${(m.confirm || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>${lc.length ? `<p class="small"><b>Location to confirm:</b> ${lc.map(c => esc(c.pin.label)).join(', ')}</p>` : ''}</details>
      <h3>Inspection points (${conns.length})</h3>${list}`;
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
      <div class="muted small">${esc([p.address, [p.jurisdiction, p.codeBasis].filter(Boolean).join(' / '), p.gc && 'GC: ' + p.gc, p.eor && p.eor.name && 'EOR: ' + p.eor.name + (p.eor.firm ? ', ' + p.eor.firm : '')].filter(Boolean).join('  |  '))} <a href="#/p/${id}/edit">Edit info</a></div>
      <div class="card"><div class="row between"><b>${s.complete ? 'Complete' : 'In progress'}</b><span class="chip ${s.complete ? 's-ok' : 's-draft'}">${s.complete ? 'Complete' : s.approved + ' of ' + s.total + ' approved'}</span></div>
        <div class="bar big"><i style="width:${s.pct}%"></i></div>
        <div class="tiles"><div><b>${s.total}</b>Total</div><div><b>${s.submitted}</b>Submitted</div><div><b>${s.approved}</b>Approved</div><div><b>${s.needsRev}</b>Needs revision</div></div>
        ${s.draft ? `<div class="muted small">${s.draft} draft(s) not yet submitted</div>` : ''}</div>
      ${(p.marks || []).length ? '<h3>Marks &mdash; tap one to see the snapshot and inspection points</h3>' + p.marks.map(m => { const mc = conns.filter(c => c.pin && c.pin.mark === m.id), ms = M.stats(mc), lc = mc.filter(c => c.pin.locConfirm).length;
        return `<a class="card mark" href="#/m/${id}/${m.id}"><div class="row between"><b class="mark">${esc(m.id)}</b><span class="muted">${ms.approved} of ${ms.total} approved</span></div><div>${esc(m.name)}</div><div class="bar"><i style="width:${ms.pct}%"></i></div><div class="muted small">${mc.length} inspection points &middot; ${ms.submitted} submitted &middot; ${ms.needsRev} need revision${lc ? ` &middot; <span class="flag">${lc} location to confirm</span>` : ''}</div></a>`; }).join('') : ''}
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

  const thumb = (c, p, del) => `<div class="thumbwrap"><button class="thumb" data-act="viewPhoto" data-pid="${p.id}" aria-label="Open photo"><img data-pid="${p.id}" alt="${esc(M.slotLabel(p.slot))}">${(p.pins || []).length ? `<span class="pc">${p.pins.length} pin${p.pins.length > 1 ? 's' : ''}</span>` : ''}</button>${del ? `<button class="x" data-act="delPhoto" data-pid="${p.id}" aria-label="Delete photo">&times;</button>` : ''}</div>`;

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
    if (c.status === 'submitted') s.push(`<div class="banner info"><b>Submitted for review.</b> ${ROLE === 'crew' ? 'Locked while the engineer reviews.' : ''}</div>`);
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
      <div class="kvgrid"><div class="kv"><div class="k">Reviewer</div><div class="v">${esc(dec.name)}, ${esc(dec.firm)}</div></div><div class="kv"><div class="k">PE license</div><div class="v">${esc(dec.pe || '-')} ${esc(dec.peState || '')}</div></div><div class="kv"><div class="k">Date / time</div><div class="v">${esc(M.fmtDT(dec.at))}</div></div></div>
      <div class="kv"><div class="k">Comment</div><div class="v">${esc(dec.comment || '-')}</div></div>${dec.signature ? `<div class="kv"><div class="k">Signature</div><img class="sigimg" src="${dec.signature}" alt="signature"></div>` : ''}${dec.stamp ? `<div class="kv"><div class="k">PE stamp</div><img class="sigimg" src="${dec.stamp}" alt="stamp"></div>` : ''}</section>`);
    // review panel
    if (c.status === 'submitted') s.push(reviewPanel(c, p));
    // comments
    s.push(`<section class="card"><h3>Comments</h3>${(c.comments || []).map(k => `<div class="cm ${k.kind === 'flag' ? 'flagged' : ''}"><div class="muted small">${esc(k.who)} (${k.role === 'staff' ? 'I-5 staff' : esc(k.role)}) &middot; ${esc(M.fmtDT(k.ts))}${k.kind === 'flag' ? ' &middot; <b>FLAG</b>' : ''}</div>${esc(k.text)}</div>`).join('') || '<p class="muted">No comments yet.</p>'}
      ${ROLE === 'engineer' ? '<p class="muted small">Engineer comments on the decision go in the review panel.</p>' : ''}
      <label class="fld"><span>${ROLE === 'staff' ? 'Advisory comment (does not approve or reject)' : 'Add a comment'}</span><textarea id="newComment" rows="2"></textarea></label>
      ${ROLE === 'staff' ? '<label class="chk"><input type="checkbox" id="newFlag"> Flag this connection as an issue</label>' : ''}
      <button class="btn" data-act="addComment">Post comment</button></section>`);
    s.push(`<details class="card"><summary><b>History</b> (${c.history.length})</summary>${[...c.history].reverse().map(h => `<div class="hist"><span class="muted small">${esc(M.fmtDT(h.ts))}</span> ${esc(h.who)} (${h.role === 'staff' ? 'I-5 staff' : esc(h.role)}): ${esc(h.action)}</div>`).join('')}</details>`);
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
    return `<section class="card spec"><div class="row between"><h3>Pin ${esc(c.pin.label)} on ${esc(c.pin.mark)}</h3>${c.pin.locConfirm ? '<span class="chip s-rev">Location to confirm</span>' : ''}</div>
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
      <div class="muted small meta">Taken: ${p.takenAt ? esc(M.fmtDT(p.takenAt)) : 'not in file (no EXIF time)'} &middot; Uploaded: ${esc(M.fmtDT(p.uploadedAt))}${p.gps ? ` &middot; GPS ${p.gps.lat}, ${p.gps.lon}` : ' &middot; no GPS'}</div>
      ${canPin ? `<button class="btn ${VIEW.pin ? 'primary' : ''} big" data-act="togglePin">${VIEW.pin ? 'Tap the photo to place a pin (tap here to stop)' : 'Add pin markup'}</button>` : ''}
      ${(p.pins || []).map((pn, n) => `<div class="pinrow"><span class="pinb">${n + 1}</span>${canPin ? `<input data-pinnote="${n}" value="${esc(pn.note)}" placeholder="Note for pin ${n + 1}"><button class="btn quiet" data-act="delPin" data-n="${n}">Remove</button>` : `<span>${esc(pn.note || '(no note)')}</span>`}</div>`).join('')}</div>`;
    $('#modal').classList.add('open'); document.body.classList.add('noscroll'); hydrate($('#modal'));
  }
  function closeViewer() { VIEW = null; $('#modal').classList.remove('open'); $('#modal').innerHTML = ''; document.body.classList.remove('noscroll'); }

  // ---------- actions ----------
  const ACT = {
    role(el) { ROLE = el.dataset.r; localStorage.setItem('role', ROLE); FILTER = null; closeViewer(); render(); },
    filter(el) { FILTER = el.dataset.k; render(); },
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
      const id = await MK.loadLocal(DDDATA); FILTER = null; location.hash = '#/p/' + id; toast('D19 / D20 loaded (stays on this computer)');
    },
    layer(el) { LAYER.k = el.dataset.k; render(); },
    zoom(el) {
      const z = +el.dataset.z, sc = $('#mapscroll'), mi = $('#mapin'); if (!sc || !mi) return;
      const cx = (sc.scrollLeft + sc.clientWidth / 2) / mi.offsetWidth, cy = (sc.scrollTop + sc.clientHeight / 2) / mi.offsetHeight;
      MAPZ = z; mi.style.setProperty('--z', z); mi.classList.toggle('zl', z >= 4);
      document.querySelectorAll('[data-act=zoom]').forEach(b => b.classList.toggle('on', +b.dataset.z === z));
      sc.scrollLeft = cx * mi.offsetWidth - sc.clientWidth / 2; sc.scrollTop = cy * mi.offsetHeight - sc.clientHeight / 2;
    },
    openPin(el) { location.hash = '#/c/' + el.dataset.cid; },
    gotoPin(el) { if (el.dataset.cid) location.hash = '#/c/' + el.dataset.cid; },
    pinEdit() { if (ROLE === 'crew') return; PEDIT.on = !PEDIT.on; PEDIT.add = false; PEDIT.sel = null; render(); },
    pinAdd() { PEDIT.add = !PEDIT.add; PEDIT.sel = null; render(); },
    selPin(el) { PEDIT.sel = el.dataset.cid; PEDIT.add = false; render(); },
    async pinLoc() {
      const c = await DB.get('connections', PEDIT.sel); if (!c) return; c.pin.locConfirm = !c.pin.locConfirm; if (!c.pin.locConfirm) c.pin.locNote = '';
      addHist(c, c.pin.locConfirm ? 'Pin flagged: location to confirm' : 'Pin location confirmed'); await DB.put('connections', c); render();
    },
    async pinRm() {
      const c = await DB.get('connections', PEDIT.sel); if (!c || !c.pin.added) return; if (!confirm('Remove this pin and its empty record?')) return;
      await DB.del('connections', c.id); PEDIT.sel = null; render();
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
      const p = await DB.get('projects', c.projectId); if (p.signoff) { delete p.signoff; await DB.put('projects', p); }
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
      const c = await curConn(); const flag = ROLE === 'staff' && $('#newFlag') && $('#newFlag').checked;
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
      const blobs = {}; for (const c of conns) for (const ph of c.photos) blobs[ph.id] = (await DB.get('blobs', ph.id)).blob;
      for (const m of (p.marks || [])) { const b = await DB.get('blobs', m.snapId); if (b) blobs[m.snapId] = b.blob; }
      p.reportRev = (p.reportRev || 0) + 1; await DB.put('projects', p);
      const { doc, final, pages } = await PDF.build(p, conns, blobs);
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
        locNote: `Placed by ${ROLE === 'engineer' ? 'the engineer' : 'I-5 staff'} on the snapshot; confirm against the drawing.`,
        spec: { type: '[confirm]', callout: 'Added on the snapshot. Not taken from the engineer\'s drawing [confirm].', hardware: '[confirm]', detail: '[confirm]', load: '[confirm]', confirm: ['Connection details for this added pin [confirm]'] } };
      const c = MK.makeConn(p, m, pin, conns.reduce((a, c2) => Math.max(a, c2.pin.order), 0) + 1, whoName()); c.history[0].role = ROLE;
      await DB.put('connections', c); PEDIT.add = false; PEDIT.sel = c.id; toast('Pin ' + label + ' added (flagged: location to confirm)');
    } else if (PEDIT.sel) {
      const c = await DB.get('connections', PEDIT.sel); if (!c) return; c.pin.x = x; c.pin.y = y; addHist(c, `Pin ${c.pin.label} moved on the snapshot`); await DB.put('connections', c); toast('Pin ' + c.pin.label + ' moved');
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
    if (t.dataset.pk !== undefined) { PEDIT.kind = t.value; return; }
    if (t.dataset.pinnote !== undefined) { const c = await curConn(), p = c.photos.find(x => x.id === VIEW.pid); p.pins[+t.dataset.pinnote].note = t.value; await DB.put('connections', c); return; }
    if (t.dataset.f) {
      const c = await curConn(); if (!M.isEditable(c)) return; const fl = CFG.fieldList.find(x => x.key === t.dataset.f);
      if (c.fields[fl.key] === t.value) return; c.fields[fl.key] = t.value;
      if (c.rev > 0) addHist(c, `Edited: ${fl.label}`);
      await DB.put('connections', c); if (fl.key === 'deviation') render(); return;
    }
    if (t.dataset.slot && t.files.length) {
      const c = await curConn(); if (!M.isEditable(c)) return; toast('Compressing photo...');
      for (const file of t.files) {
        const r = await IMG.process(file), id = M.uid('ph');
        await DB.put('blobs', { id, blob: r.blob });
        c.photos.push({ id, slot: t.dataset.slot, rev: c.rev, w: r.w, h: r.h, takenAt: r.takenAt, gps: r.gps, uploadedAt: M.now(), pins: [], bytes: r.blob.size, origBytes: r.origBytes });
        addHist(c, `Added photo: ${M.slotLabel(t.dataset.slot)} (Rev ${c.rev})`);
        toast(`Photo added (${Math.round(r.origBytes / 1024)} KB to ${Math.round(r.blob.size / 1024)} KB)`);
      }
      await DB.put('connections', c); render(); return;
    }
    if (t.id === 'rvStamp' || t.id === 'soStamp') { const u = await stampOf(t.id); const pv = $('#rvStampPrev'); if (pv && u) { pv.src = u; pv.classList.remove('hidden'); } }
  });
  document.addEventListener('submit', async e => {
    if (e.target.id !== 'projForm') return; e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target)), id = e.target.dataset.id;
    const old = id ? await DB.get('projects', id) : {};
    const p = { ...old, id: id || M.uid('pr'), name: fd.name.trim(), address: fd.address, jurisdiction: fd.jurisdiction, codeBasis: fd.codeBasis, gc: fd.gc, createdAt: old.createdAt || M.now(), reportRev: old.reportRev || 0,
      eor: { name: fd.eorName, firm: fd.eorFirm, pe: fd.eorPe, state: fd.eorState } };
    await DB.put('projects', p); location.hash = '#/p/' + p.id;
  });
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && VIEW) closeViewer(); });

  // ---------- render ----------
  async function render() {
    const h = location.hash || '#/', parts = h.slice(2).split('/'), y = scrollY;
    const routeKey = parts[0] + '/' + (parts[1] || '') + '/' + (parts[2] || '');
    if (parts[0] !== 'c') { /* leaving connection */ if (VIEW) closeViewer(); }
    let html;
    try {
      if (parts[0] === 'p' && parts[1]) html = parts[2] === 'edit' ? await viewProjectForm(parts[1]) : parts[2] === 'signoff' ? await viewSignoff(parts[1]) : await viewProject(parts[1]);
      else if (parts[0] === 'c' && parts[1]) html = await viewConn(parts[1]);
      else if (parts[0] === 'm' && parts[1] && parts[2]) html = await viewMark(parts[1], decodeURIComponent(parts[2]));
      else if (parts[0] === 'new') html = await viewProjectForm();
      else html = await viewHome();
    } catch (err) { html = `<div class="card err">Something went wrong: ${esc(err.message)}</div>`; console.error(err); }
    $('#app').innerHTML = html; hydrate(); initSigs();
    document.querySelectorAll('#roles button').forEach(b => b.classList.toggle('on', b.dataset.r === ROLE));
    $('#roleDesc').textContent = ROLES[ROLE].desc;
    scrollTo(0, routeKey === lastHash ? y : 0); lastHash = routeKey;
  }
  window.addEventListener('hashchange', render);
  (async () => {
    await DB.open(); DDDATA = await MK.probe(); ENGP = (await kv.get('engProfile')) || {}; LASTINST = (await kv.get('lastInstaller')) || '';
    $('#roles').innerHTML = Object.entries(ROLES).map(([k, r]) => `<button data-act="role" data-r="${k}">${r.label}</button>`).join('');
    render();
  })();
})();
