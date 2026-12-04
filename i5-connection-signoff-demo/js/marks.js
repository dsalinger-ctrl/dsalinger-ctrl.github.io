/* Mark level: Project > Mark > snapshot with numbered pins. One pin = one connection record.
   Redrawn D19 / D20 snapshots + pin data are published in dd-local/ as a public demo (approved by Daniel). Live records live in Supabase behind login. */
window.MK = (() => {
  const KIND = { hang: { label: 'Hang points', prefix: 'H', type: 'Hanging rod / point', cat: 'Structural' }, seam: { label: 'Seams', prefix: 'S', type: 'Wall / bolting seam', cat: 'Decor' }, other: { label: 'Other', prefix: 'X', type: '', cat: '' } };
  const STATUS_LABEL = { none: 'Not started', prog: 'Photos in progress', sub: 'Submitted', ok: 'Approved', rev: 'Revise', rej: 'Rejected' };
  async function probe() {
    let data = null;
    try { const r = await fetch('dd-local/data.json', { cache: 'no-store' }); if (r.ok) data = await r.json(); } catch (e) { return null; }
    if (data && !window.DD_SNAPS) {
      await new Promise(res => { const s = document.createElement('script'); s.src = 'dd-local/snaps.js'; s.onload = s.onerror = res; document.head.appendChild(s); });
    }
    return data;
  }
  // Build a connection record for one pin. spec = engineer's callout data (read-only in the UI).
  function makeConn(project, mark, pin, order, who) {
    const k = KIND[pin.kind] || KIND.other, sp = pin.spec || {};
    const f = {};
    CFG.fieldList.forEach(fl => { if (fl.def) f[fl.key] = fl.def; });
    Object.assign(f, { markId: mark.id, area: pin.area || mark.area || '', connId: pin.id, category: k.cat, type: k.type, installDate: M.localInput() });
    if (pin.kind === 'hang') Object.assign(f, { fastenerDia: '1/4" eyebolt [confirm]', rodSize: '#3 Gripple cable', designer: 'Exeltech/Bowman', sheetDetail: (mark.id === 'D19' ? 'DS19' : 'DS20') + ' / DS0.2-3' });
    if (pin.kind === 'seam') Object.assign(f, { fastenerDia: '1/4" bolts [confirm hardware]', designer: 'Exeltech/Bowman', sheetDetail: mark.id === 'D19' ? 'DS19 seam note' : 'DS20 seam note' });
    const c = { id: 'cn-' + project.id + '-' + pin.id, projectId: project.id, status: 'draft', rev: 0, fields: f, photos: [], revisions: [], comments: [], history: [], designLoad: '', createdAt: M.now(),
      pin: { id: pin.id, mark: mark.id, label: pin.label, kind: pin.kind, x: pin.x, y: pin.y, order, locConfirm: !!pin.locConfirm, locNote: pin.locNote || '', added: !!pin.added },
      spec: { type: sp.type || '', callout: sp.callout || '', hardware: sp.hardware || '', detail: sp.detail || '', load: sp.load || '[confirm]', confirm: sp.confirm || [] } };
    c.history.push({ ts: M.now(), who: who || 'System', role: 'admin', action: pin.added ? 'Pin added on the snapshot' : 'Record created from the engineer\'s drawing' });
    return c;
  }
  async function loadLocal(data) {
    const pr = data.project;
    for (const old of await DB.byProject(pr.id)) { for (const p of old.photos || []) await DB.del('blobs', p.id); await DB.del('connections', old.id); }
    const marks = [];
    for (const m of data.marks) {
      const src = (window.DD_SNAPS && window.DD_SNAPS[m.id]) || ('dd-local/' + m.snap);
      const blob = await (await fetch(src)).blob(), snapId = 'snap-' + pr.id + '-' + m.id;
      await DB.put('blobs', { id: snapId, blob });
      const mk = { id: m.id, name: m.name, area: m.area, w: m.w, h: m.h, snapId, source: m.source, banner: m.banner, confirm: m.confirm, scale: m.scale || null, pins: m.pins || [], stops: m.stops || [], stopsManual: !!m.stopsManual };
      if (window.ST) ST.ensure(mk, mk.pins);
      marks.push(mk);
    }
    const project = { ...pr, createdAt: M.now(), reportRev: 0, marks };
    await DB.put('projects', project);
    for (const m of data.marks) { let n = 0; for (const pin of m.pins) { n++; await DB.put('connections', makeConn(project, marks.find(x => x.id === m.id), pin, n)); } }
    return project.id;
  }
  return { KIND, STATUS_LABEL, probe, makeConn, loadLocal };
})();
