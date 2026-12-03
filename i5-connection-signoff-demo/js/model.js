/* Shared record logic (used by UI and PDF). */
window.M = (() => {
  const EDITABLE = ['draft', 'revise', 'rejected', 'reopened'];
  const APPROVED = ['approved', 'approved_noted'];
  const REWORK = ['revise', 'rejected', 'reopened'];
  const uid = p => p + '-' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const now = () => new Date().toISOString();
  const pad = n => String(n).padStart(2, '0');
  const localInput = d => { d = d ? new Date(d) : new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const fmtDT = t => { if (!t) return '-'; const d = new Date(t); return isNaN(d) ? String(t) : d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };
  const fmtD = t => { if (!t) return '-'; const d = new Date(t); return isNaN(d) ? String(t) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
  const isEditable = c => EDITABLE.includes(c.status);
  const isApproved = c => APPROVED.includes(c.status);
  const reviewRev = c => (REWORK.includes(c.status) ? c.rev - 1 : c.rev);
  function stats(conns) {
    const s = { total: conns.length, draft: 0, submitted: 0, approved: 0, needsRev: 0 };
    conns.forEach(c => {
      if (c.status === 'draft') s.draft++;
      else if (c.status === 'submitted') s.submitted++;
      else if (isApproved(c)) s.approved++;
      else s.needsRev++;
    });
    s.pct = s.total ? Math.round(s.approved / s.total * 100) : 0;
    s.complete = s.total > 0 && s.approved === s.total;
    return s;
  }
  const latestRevision = c => (c.revisions || []).filter(r => r.rev === reviewRev(c)).slice(-1)[0] || null;
  const decisionOf = c => { const r = latestRevision(c); return r && r.decision ? { ...r.decision, voided: !!r.voided, rev: r.rev } : null; };
  const photosOfRev = (c, rev) => (c.photos || []).filter(p => p.rev === rev);
  const slotLabel = k => (CFG.slots.find(s => s.key === k) || { label: k }).label;
  function missing(c) {
    const out = [];
    CFG.fieldList.forEach(f => {
      if (!f.required) return;
      if (f.showIf && !Object.entries(f.showIf).every(([k, v]) => (c.fields[k] || '') === v)) return;
      if (!String(c.fields[f.key] || '').trim()) out.push(f.label);
    });
    CFG.slots.filter(s => s.req).forEach(s => {
      if (!photosOfRev(c, c.rev).some(p => p.slot === s.key)) out.push('Photo: ' + s.label);
    });
    return out;
  }
  // Pin status colour key for the snapshot map: none | prog | sub | ok | rev | rej
  const pinStatus = c => (isApproved(c) ? 'ok' : c.status === 'submitted' ? 'sub' : c.status === 'rejected' ? 'rej' : (c.status === 'revise' || c.status === 'reopened') ? 'rev' : ((c.photos || []).length ? 'prog' : 'none'));
  const sortConns = (a, b) => a.fields.markId.localeCompare(b.fields.markId, undefined, { numeric: true }) || (((a.pin || {}).order || 0) - ((b.pin || {}).order || 0));
  const summary = c => c.fields.markId || '(no mark yet)';
  const roleName = r => ({ crew: 'Crew', engineer: 'Engineer', admin: 'Admin', staff: 'Admin' }[r] || r || '');
  // Who did it: the server stamp (by / up) when the record came from the cloud, otherwise the name typed in the demo.
  const who = e => { const b = e && (e.by || e.up); return b ? { name: b.name, email: b.email, role: b.role, ts: b.at, server: true } : { name: (e && e.who) || '', email: (e && e.email) || '', role: e && e.role, ts: e && (e.ts || e.uploadedAt), server: false }; };
  const whoTxt = w => w.name + (w.email ? ' <' + w.email + '>' : '');
  return { roleName, who, whoTxt, EDITABLE, APPROVED, REWORK, uid, now, localInput, fmtDT, fmtD, isEditable, isApproved, reviewRev, stats, latestRevision, decisionOf, photosOfRev, slotLabel, missing, summary, pinStatus, sortConns };
})();
