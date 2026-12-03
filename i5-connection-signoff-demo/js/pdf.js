/* PDF report (jsPDF). Letter portrait, mm. DRAFT watermark until every connection is approved. */
window.PDF = (() => {
  const S = s => String(s == null ? '' : s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/[^\x09\x0a\x20-\x7e\xa0-\xff]/g, '?');
  const W = 215.9, H = 279.4, MX = 14, TOP = 22, BOT = H - 18, CW = W - 2 * MX;
  const COL = { ink: [29, 31, 33], mute: [105, 110, 115], line: [200, 200, 195], head: [58, 66, 72], pin: [192, 57, 43],
    ok: [46, 110, 60], rev: [160, 100, 0], rej: [160, 40, 40], sub: [40, 80, 130], draft: [100, 100, 100] };
  const stCol = k => ({ approved: COL.ok, approved_noted: COL.ok, submitted: COL.sub, revise: COL.rev, reopened: COL.rev, rejected: COL.rej }[k] || COL.draft);

  const PINCOL = { none: [123, 129, 134], prog: [255, 255, 255], sub: [42, 111, 214], ok: [46, 139, 62], rev: [224, 123, 0], rej: [198, 40, 40] };
  const PINLBL = { none: 'Not started', prog: 'Photos in progress', sub: 'Submitted', ok: 'Approved', rev: 'Revise', rej: 'Rejected' };
  // one numbered pin on the snapshot. Hang = circle, seam = square, loc = dashed purple ring (location to confirm)
  function drawPin(doc, c, px, py, o = {}) {
    const st = M.pinStatus(c), col = PINCOL[st], sq = c.pin.kind === 'seam', r = o.r || (sq ? 2.1 : 3);
    if (c.pin.locConfirm) { doc.setDrawColor(122, 31, 162); doc.setLineWidth(0.45); doc.setLineDashPattern([0.9, 0.7], 0); doc.circle(px, py, r + 1.5, 'S'); doc.setLineDashPattern([], 0); }
    doc.setFillColor(...col); doc.setDrawColor(...(st === 'prog' ? [29, 79, 145] : [255, 255, 255])); doc.setLineWidth(st === 'prog' ? 0.5 : 0.35);
    if (sq) doc.roundedRect(px - r, py - r, 2 * r, 2 * r, 0.6, 0.6, 'FD'); else doc.circle(px, py, r, 'FD');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(o.fs || (sq ? 4.4 : 6.2)); doc.setTextColor(...(st === 'prog' ? [29, 79, 145] : [255, 255, 255]));
    doc.text(S(c.pin.label), px, py + (o.fs || (sq ? 4.4 : 6.2)) * 0.125 + 0.05, { align: 'center' });
  }

  async function build(project, conns, blobs, opts) {
    const gen = opts && opts.by;
    // blobs: id -> Blob
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'letter', compress: true });
    const st = M.stats(conns), final = st.complete, rev = project.reportRev || 1;
    const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    let y = TOP;
    const urls = {};
    const dataUrl = async id => urls[id] || (urls[id] = await IMG.blobToDataUrl(blobs[id]));
    const fs = (n, b, c) => { doc.setFont('helvetica', b ? 'bold' : 'normal'); doc.setFontSize(n); doc.setTextColor(...(c || COL.ink)); };
    const lines = (t, w, size) => { doc.setFontSize(size); return doc.splitTextToSize(S(t) || '-', w); };
    const page = () => { doc.addPage(); y = TOP; };
    const need = h => { if (y + h > BOT) page(); };
    const rule = (yy, c) => { doc.setDrawColor(...(c || COL.line)); doc.setLineWidth(0.2); doc.line(MX, yy, W - MX, yy); };
    const para = (t, size, opt = {}) => {
      fs(size, opt.bold, opt.color); const ls = lines(t, opt.w || CW, size); const lh = size * 0.42;
      need(ls.length * lh + 1); doc.text(ls, opt.x || MX, y + size * 0.3); y += ls.length * lh + (opt.gap == null ? 1.5 : opt.gap);
    };
    const h2 = t => { need(14); y += 2; fs(11, true); doc.text(S(t), MX, y + 3); y += 5; rule(y); y += 2; };
    const imgFit = (data, fmt, x0, y0, bw, bh, iw, ih) => {
      const k = Math.min(bw / iw, bh / ih), w = iw * k, h = ih * k, x = x0 + (bw - w) / 2, yy = y0 + (bh - h) / 2;
      doc.addImage(data, fmt, x, yy, w, h); return { x, y: yy, w, h };
    };
    // generic table with repeating header
    function table(cols, rows, o = {}) {
      const fsz = o.fs || 8, lh = fsz * 0.42, pad = 1.6;
      const head = () => {
        need(8); doc.setFillColor(...COL.head); doc.rect(MX, y, CW, 6, 'F'); fs(fsz, true, [255, 255, 255]);
        let x = MX; cols.forEach(c => { doc.text(S(c.h), x + 1.5, y + 4.1); x += c.w; }); y += 6;
      };
      head();
      rows.forEach((r, i) => {
        const cells = r.map((v, j) => { const t = (v && v.t !== undefined) ? v.t : v; return lines(t, cols[j].w - 3, fsz); });
        const rh = Math.max(...cells.map(c => c.length)) * lh + pad * 2;
        if (y + rh > BOT) { page(); head(); }
        if (i % 2) { doc.setFillColor(244, 244, 241); doc.rect(MX, y, CW, rh, 'F'); }
        let x = MX; cells.forEach((c, j) => {
          const v = r[j]; fs(fsz, v && v.b, v && v.c); doc.text(c, x + 1.5, y + pad + fsz * 0.3); x += cols[j].w;
        });
        y += rh; rule(y);
      });
      y += 3;
    }
    const dec = c => M.decisionOf(c);
    const reviewerOf = c => { const d = dec(c); return d ? d.name : ''; };
    const dateOf = c => { const d = dec(c); return d ? M.fmtD(d.at) : ''; };
    const stLabel = c => CFG.status[c.status].label;

    // ================= COVER =================
    fs(9, true, COL.mute); doc.text('I-5 DESIGN | BUILD', MX, y); y += 14;
    fs(26, true); doc.text('Connection Sign-off Report', MX, y); y += 9;
    fs(13, false, COL.mute); doc.text(S(project.name), MX, y); y += 8;
    const badge = final ? 'FINAL' : 'DRAFT - NOT ALL CONNECTIONS APPROVED';
    doc.setFillColor(...(final ? COL.ok : COL.rev)); const bw = doc.getTextWidth(badge) + 12;
    fs(12, true, [255, 255, 255]); doc.setFillColor(...(final ? COL.ok : COL.rev)); doc.rect(MX, y, Math.max(bw, 30), 9, 'F'); doc.text(badge, MX + 6, y + 6.2); y += 16;
    const all = conns.flatMap(c => [c.fields.installDate, ...(c.history || []).map(h => h.ts)]).filter(Boolean).map(t => new Date(t)).filter(d => !isNaN(d));
    const d0 = all.length ? new Date(Math.min(...all)) : null, d1 = all.length ? new Date(Math.max(...all)) : null;
    const eor = project.eor || {};
    const kv = [
      ['Project', project.name], ['Address', project.address], ['Jurisdiction / code basis', [project.jurisdiction, project.codeBasis].filter(Boolean).join(' / ')],
      ['General contractor', project.gc], ['Engineer of record', [eor.name, eor.firm].filter(Boolean).join(', ') + (eor.pe ? '  (PE ' + eor.pe + (eor.state ? ', ' + eor.state : '') + ')' : '')],
      ['Date range', d0 ? M.fmtD(d0) + ' to ' + M.fmtD(d1) : '-'], ['Report revision / date', 'Rev ' + rev + ' / ' + today]
    ].concat(gen ? [['Report generated by', gen.name + ' <' + gen.email + '> (' + M.roleName(gen.role) + ')'], ['Record stamps', 'Every photo, submission and decision below is stamped with the signed-in user\'s name, e-mail and the server time.']] : []);
    kv.forEach(([k, v]) => { fs(7.5, true, COL.mute); doc.text(S(k).toUpperCase(), MX, y); fs(10.5); const ls = lines(v, CW - 50, 10.5); doc.text(ls, MX + 50, y); y += Math.max(ls.length * 4.6, 5) + 2.5; });
    y += 4; h2('Status counts');
    const cnt = k => conns.filter(c => c.status === k).length;
    table([{ h: 'Status', w: 90 }, { h: 'Connections', w: 40 }], [
      ['Approved', String(cnt('approved'))], ['Approved as Noted', String(cnt('approved_noted'))], ['Submitted (awaiting review)', String(cnt('submitted'))],
      ['Revise & Resubmit', String(cnt('revise'))], ['Rejected', String(cnt('rejected'))], ['Reopened (approval voided)', String(cnt('reopened'))],
      ['Draft (not submitted)', String(cnt('draft'))], [{ t: 'Total', b: 1 }, { t: String(st.total), b: 1 }]], { fs: 9.5 });
    fs(10, true); doc.text(`${st.approved} of ${st.total} approved (${st.pct}%)`, MX, y + 2); y += 5;
    doc.setFillColor(225, 225, 220); doc.rect(MX, y, CW, 4, 'F'); doc.setFillColor(...COL.ok); doc.rect(MX, y, CW * st.pct / 100, 4, 'F'); y += 12;
    para(CFG.disclaimer, 8.5, { color: COL.mute });

    // ================= INDEX =================
    page(); h2('Index of connections');
    table([{ h: 'Mark', w: 24 }, { h: 'Location', w: 34 }, { h: 'Type', w: 32 }, { h: 'Design reference', w: 36 }, { h: 'Status', w: 24 }, { h: 'Reviewer', w: 22 }, { h: 'Date', w: 15.9 }],
      conns.map(c => [{ t: (c.pin ? c.fields.connId : c.fields.markId) || c.fields.connId, b: 1 }, [c.fields.area, c.fields.gridline && 'Grid ' + c.fields.gridline].filter(Boolean).join(', '), c.fields.type,
        [c.fields.designer, c.fields.calcNo && '#' + c.fields.calcNo + (c.fields.calcRev ? ' r' + c.fields.calcRev : ''), c.fields.sheetDetail].filter(Boolean).join(' '),
        { t: stLabel(c), c: stCol(c.status), b: 1 }, reviewerOf(c), dateOf(c)]), { fs: 7.5 });

    // ================= OPEN ITEMS =================
    h2('Open / rejected items');
    const open = conns.filter(c => !M.isApproved(c));
    if (!open.length) para('None. All connections are approved.', 9.5, { color: COL.ok, bold: true });
    else table([{ h: 'Mark', w: 26 }, { h: 'Status', w: 34 }, { h: 'What is needed', w: CW - 60 }], open.map(c => {
      const d = dec(c);
      const why = c.status === 'draft' ? 'Not yet submitted by the crew.' : c.status === 'submitted' ? 'Awaiting engineer review.' : (d && d.comment ? d.comment : 'Crew to correct and resubmit.');
      return [{ t: (c.pin ? c.fields.connId : c.fields.markId) || c.fields.connId, b: 1 }, { t: stLabel(c), c: stCol(c.status), b: 1 }, why];
    }), { fs: 8.5 });
    const flagged = conns.filter(c => (c.comments || []).some(k => k.kind === 'flag'));
    if (flagged.length) { para('Advisory flags from the admin or engineer (not approvals): ' + flagged.map(c => (c.pin ? c.fields.connId : c.fields.markId) || c.fields.connId).join(', '), 8.5, { color: COL.mute }); }

    // ================= MARK SNAPSHOTS =================
    for (const m of (project.marks || [])) {
      const mc = conns.filter(c => c.pin && c.pin.mark === m.id).sort((a, b) => a.pin.order - b.pin.order); if (!mc.length) continue;
      page(); h2(`Mark ${m.id} - ${m.name}: snapshot with inspection pins`);
      para(m.source, 7.5, { color: COL.mute }); para(m.banner, 8, { color: COL.rev, gap: 2 });
      const ih = CW * m.h / m.w; need(ih + 8);
      const r = imgFit(await dataUrl(m.snapId), 'PNG', MX, y, CW, ih, m.w, m.h);
      doc.setDrawColor(...COL.line); doc.setLineWidth(0.2); doc.rect(MX, y, CW, ih);
      mc.filter(c => c.pin.kind !== 'seam').concat(mc.filter(c => c.pin.kind === 'seam')).forEach(c => drawPin(doc, c, r.x + c.pin.x * r.w, r.y + c.pin.y * r.h));
      y += ih + 3;
      // legend
      let lx = MX; ['none', 'prog', 'sub', 'ok', 'rev', 'rej'].forEach(k => { doc.setFillColor(...PINCOL[k]); doc.setDrawColor(...(k === 'prog' ? [29, 79, 145] : [255, 255, 255])); doc.circle(lx + 1.6, y + 1.4, 1.6, 'FD'); fs(7, false, COL.mute); doc.text(PINLBL[k], lx + 4, y + 2.1); lx += 6 + doc.getTextWidth(PINLBL[k]) + 3; });
      doc.setDrawColor(122, 31, 162); doc.setLineWidth(0.4); doc.setLineDashPattern([0.9, 0.7], 0); doc.circle(lx + 1.8, y + 1.4, 2.2, 'S'); doc.setLineDashPattern([], 0); fs(7, false, COL.mute); doc.text('Location to confirm', lx + 5.5, y + 2.1);
      y += 7;
      fs(7.5, false, COL.mute); doc.text('Circle = hang point, square = seam. Pin colors show the status at the time of this report.', MX, y); y += 5;
      h2(`Pin list - ${m.id}`);
      table([{ h: 'Pin', w: 11 }, { h: 'Connection ID', w: 25 }, { h: 'Type / detail reference', w: 76 }, { h: 'Status', w: 28 }, { h: 'Flags', w: CW - 140 }],
        mc.map(c => [{ t: c.pin.label, b: 1 }, c.fields.connId, [(c.spec || {}).type, (c.spec || {}).detail].filter(Boolean).join(' - '), { t: PINLBL[M.pinStatus(c)], c: stCol(c.status), b: 1 },
          [c.pin.locConfirm ? 'Location to confirm' : '', ((c.spec || {}).confirm || []).length ? ((c.spec || {}).confirm || []).length + ' [confirm]' : ''].filter(Boolean).join('; ') || '-']), { fs: 7 });
      if ((m.confirm || []).length) { fs(8, true); need(10); doc.text(`Open items for ${m.id} [confirm]`, MX, y + 2); y += 4; m.confirm.forEach(t => para('- ' + t, 8, { gap: 0.6 })); }
    }

    // ================= CONNECTION PAGES =================
    for (const c of conns) {
      page();
      const f = c.fields, rr = M.reviewRev(c);
      doc.setFillColor(...COL.head); doc.rect(MX, y, CW, 11, 'F');
      fs(13, true, [255, 255, 255]); doc.text(c.pin ? S(f.connId) + '   |   Pin ' + S(c.pin.label) + ' on ' + S(c.pin.mark) : S(f.markId || '(no mark)') + (f.connId ? '   |   ' + f.connId : ''), MX + 3, y + 7.4);
      fs(9, true, [255, 255, 255]); doc.text(S(stLabel(c)) + '  |  Rev ' + rr, W - MX - 3, y + 7, { align: 'right' }); y += 14;
      if (c.pin) {
        const m = (project.marks || []).find(x => x.id === c.pin.mark), sp = c.spec || {};
        if (m && blobs[m.snapId]) {
          const bw2 = 88, bh2 = bw2 * m.h / m.w; need(bh2 + 4);
          const r = imgFit(await dataUrl(m.snapId), 'PNG', MX, y, bw2, bh2, m.w, m.h); doc.setDrawColor(...COL.line); doc.setLineWidth(0.2); doc.rect(MX, y, bw2, bh2);
          drawPin(doc, c, r.x + c.pin.x * r.w, r.y + c.pin.y * r.h, { r: 3.6, fs: 7 });
          let ty = y + 1; const tx = MX + bw2 + 4, tw = CW - bw2 - 4;
          fs(6.5, true, COL.mute); doc.text('PIN ON ' + S(c.pin.mark), tx, ty + 2); fs(11, true); doc.text('Pin ' + S(c.pin.label) + '  /  ' + S(f.connId), tx, ty + 7); ty += 10;
          if (c.pin.locConfirm) { fs(8, true, [122, 31, 162]); doc.text('LOCATION TO CONFIRM', tx, ty + 1); ty += 4; fs(7, false, COL.mute); const nl = lines(c.pin.locNote || '', tw, 7); doc.text(nl, tx, ty + 1); ty += nl.length * 3 + 1; }
          fs(6.5, true, COL.mute); doc.text('TYPE', tx, ty + 2); fs(8.5); const tl = lines(sp.type || '-', tw, 8.5); doc.text(tl, tx, ty + 5.5); ty += tl.length * 3.6 + 5;
          fs(6.5, true, COL.mute); doc.text('DETAIL REFERENCE', tx, ty + 2); fs(8); const dl = lines(sp.detail || '-', tw, 8); doc.text(dl, tx, ty + 5.5);
          y += Math.max(bh2, 0) + 3;
        }
        const blk = [["ENGINEER'S CALLOUT", sp.callout], ['HARDWARE PER DETAIL', sp.hardware], ['DESIGN LOAD PER POINT (ENGINEER\'S DRAWING)', sp.load]];
        blk.forEach(([k, v]) => { if (!v) return; fs(6.5, true, COL.mute); need(10); doc.text(k, MX, y + 2); y += 3; para(v, 8.5, { gap: 1.5 }); });
        if ((sp.confirm || []).length) { fs(6.5, true, COL.rev); need(10); doc.text('TO CONFIRM', MX, y + 2); y += 3; sp.confirm.forEach(t => para('- ' + t, 8, { gap: 0.5, color: COL.rev })); y += 1; }
        rule(y); y += 3;
      }
      const fastener = [[f.fastenerMake, f.fastenerModel].filter(Boolean).join(' '), f.fastenerDia && 'dia ' + f.fastenerDia, f.embedDepth && 'embed ' + f.embedDepth].filter(Boolean).join(', ');
      const pairs = [
        ['Project', project.name], ['Area / room / gridline', [f.area, f.gridline && 'grid ' + f.gridline].filter(Boolean).join(', ')],
        ['Category / connection type', [f.category, f.type].filter(Boolean).join(' - ')], ['Supporting member', [f.supportKind, f.supportSize].filter(Boolean).join(', ')],
        ['Fastener / anchor', fastener], ['Rod / strut / clip', [f.rodSize && 'rod ' + f.rodSize, f.strutType && 'strut ' + f.strutType, f.clipModel && 'clip ' + f.clipModel].filter(Boolean).join('; ')],
        ['Designer / calc or letter', [f.designer, f.calcNo && '#' + f.calcNo, f.calcRev && 'rev ' + f.calcRev].filter(Boolean).join(' ')], ['Sheet / detail', f.sheetDetail],
        ['Revizto link', f.reviztoLink], ['Design load per point (entered by engineer)', c.designLoad],
        ['Installer / crew lead', [f.installer, f.crewLead && '/ ' + f.crewLead].filter(Boolean).join(' ')], ['Install date', M.fmtDT(f.installDate)],
        ['Deviation from detail', f.deviation === 'Yes' ? 'YES - ' + (f.deviationDesc || '') : 'No']
      ];
      for (let i = 0; i < pairs.length; i += 2) {
        const a = pairs[i], b = pairs[i + 1], cw = CW / 2 - 2;
        const la = lines(a[1], cw, 9), lb = b ? lines(b[1], cw, 9) : [''];
        const rh = Math.max(la.length, lb.length) * 3.8 + 5; need(rh);
        [[a, MX, la], [b, MX + CW / 2 + 2, lb]].forEach(([p, x, ls]) => { if (!p) return; fs(6.5, true, COL.mute); doc.text(S(p[0]).toUpperCase(), x, y + 2); fs(9); doc.text(ls, x, y + 5.8); });
        y += rh;
      }
      if (f.notes) { fs(6.5, true, COL.mute); need(10); doc.text('FIELD NOTES', MX, y + 2); y += 3; para(f.notes, 9, { gap: 2 }); }
      rule(y); y += 3;

      // photos of the reviewed revision
      const cur = M.photosOfRev(c, rr);
      h2(`Photos - Rev ${rr}`);
      const slots = CFG.slots.filter(s => s.req || cur.some(p => p.slot === s.key));
      const items = []; slots.forEach(s => { const ps = cur.filter(p => p.slot === s.key); if (ps.length) ps.forEach(p => items.push({ s, p })); else items.push({ s, p: null }); });
      const bw = 58, bh = 43, gap = 4;
      for (let i = 0; i < items.length; i += 3) {
        need(bh + 20);
        for (let j = 0; j < 3 && i + j < items.length; j++) {
          const { s, p } = items[i + j], x = MX + j * (bw + gap);
          doc.setDrawColor(...COL.line); doc.setFillColor(246, 246, 243); doc.rect(x, y, bw, bh, 'FD');
          if (!p) { fs(8, false, COL.rej); doc.text('No photo', x + bw / 2, y + bh / 2, { align: 'center' }); }
          else {
            const r = imgFit(await dataUrl(p.id), 'JPEG', x, y, bw, bh, p.w, p.h);
            (p.pins || []).forEach((pin, n) => {
              const px = r.x + pin.x * r.w, py = r.y + pin.y * r.h; doc.setFillColor(...COL.pin); doc.setDrawColor(255, 255, 255); doc.circle(px, py, 2.4, 'FD');
              fs(7, true, [255, 255, 255]); doc.text(String(n + 1), px, py + 0.95, { align: 'center' });
            });
          }
          fs(7, true); doc.text(S(s.label), x, y + bh + 3.2);
          if (p) { fs(6.3, false, COL.mute); const up = p.up ? M.who(p) : null;
            const meta = [up ? 'Uploaded by ' + M.whoTxt(up) : '', up ? 'Server time ' + M.fmtDT(up.ts) : 'Uploaded ' + M.fmtDT(p.uploadedAt), p.takenAt ? 'Taken ' + M.fmtDT(p.takenAt) : 'Taken: not in file', p.gps ? `GPS ${p.gps.lat}, ${p.gps.lon}` : ''].filter(Boolean);
            doc.text(meta.flatMap(t => lines(t, bw, 6.3)).slice(0, 5), x, y + bh + 6, { lineHeightFactor: 1.15 }); }
        }
        y += bh + 18;
      }
      const pinLines = []; cur.forEach(p => (p.pins || []).forEach((pin, n) => pinLines.push(`${M.slotLabel(p.slot)}, pin ${n + 1}: ${pin.note || '(no note)'}`)));
      if (pinLines.length) { fs(8, true); need(8); doc.text('Engineer markups', MX, y + 2); y += 4; pinLines.forEach(t => para(t, 8.5, { gap: 0.8 })); y += 1; }
      const inprog = M.photosOfRev(c, c.rev).length; if (rr !== c.rev) para(`Rev ${c.rev} in progress: ${inprog} photo(s) not yet submitted.`, 8.5, { color: COL.rev });

      // decision
      h2('Engineer decision');
      const dsn = dec(c);
      if (!dsn) para(c.status === 'draft' ? 'Not yet submitted.' : 'Awaiting engineer review.', 9.5, { color: COL.mute });
      else {
        const boxH = 41; need(boxH + 14);
        const y0 = y; doc.setDrawColor(...COL.line); doc.rect(MX, y, CW, boxH);
        fs(11, true, stCol(dsn.key)); doc.text(S(CFG.status[dsn.key].label) + (dsn.voided ? '  (VOIDED - record reopened)' : ''), MX + 3, y + 6);
        fs(8.5); const info = [`Reviewer: ${dsn.name}, ${dsn.firm || ''}`, `PE license: ${dsn.pe || '-'}${dsn.peState ? ' (' + dsn.peState + ')' : ''}`, `Date / time entered: ${M.fmtDT(dsn.at)}`].concat(dsn.by ? [`Recorded by: ${M.whoTxt(M.who(dsn))} - server time ${M.fmtDT(dsn.by.at)}`] : []);
        info.forEach((t, i) => doc.text(S(t), MX + 3, y + 11.5 + i * 4.3));
        fs(8.5); const cl = lines('Comment: ' + (dsn.comment || '-'), CW - 75, 8.5).slice(0, 5); doc.text(cl, MX + 3, y + 29);
        if (dsn.signature) { try { doc.addImage(dsn.signature, 'PNG', W - MX - 68, y + 3, 40, 13.3); } catch (e) {} fs(6.5, false, COL.mute); doc.text('Signature', W - MX - 68, y + 19); doc.line(W - MX - 68, y + 17, W - MX - 28, y + 17); }
        if (dsn.stamp) { try { doc.addImage(dsn.stamp, 'JPEG', W - MX - 24, y + 3, 21, 21); } catch (e) {} }
        y = y0 + boxH + 3;
      }
      // comments
      const cm = c.comments || [];
      if (cm.length) { h2('Comments'); table([{ h: 'When' + (cm.some(k => k.by) ? ' (server)' : ''), w: 34 }, { h: 'Who', w: 60 }, { h: 'Comment', w: CW - 94 }], cm.map(k => { const w = M.who(k); return [M.fmtDT(w.ts), `${M.whoTxt(w)} (${M.roleName(w.role)})${k.kind === 'flag' ? ' FLAG' : ''}`, k.text]; }), { fs: 8 }); }
      // revision history
      h2('Revision history');
      table([{ h: 'Rev', w: 10 }, { h: 'Submitted by / server time', w: 48 }, { h: 'Decision', w: 28 }, { h: 'Reviewer / server time', w: 48 }, { h: 'Comment', w: CW - 134 }],
        (c.revisions || []).map(r => [String(r.rev), r.submittedBy ? `${M.whoTxt(M.who({ by: r.submittedBy }))}, ${M.fmtDT(r.submittedBy.at)}` : M.fmtDT(r.submittedAt), r.decision ? { t: CFG.status[r.decision.key].label + (r.voided ? ' (voided)' : ''), c: stCol(r.decision.key), b: 1 } : 'Pending',
          r.decision ? (r.decision.by ? `${M.whoTxt(M.who(r.decision))}, ${M.fmtDT(r.decision.by.at)}` : `${r.decision.name}, ${M.fmtD(r.decision.at)}`) : '-', r.decision ? r.decision.comment || '-' : '-']).concat(c.revisions && c.revisions.length ? [] : [['-', 'Not yet submitted', '-', '-', '-']]), { fs: 8 });
      // earlier revision photos (small)
      const older = (c.photos || []).filter(p => p.rev < rr);
      if (older.length) {
        fs(8, true); need(30); doc.text('Earlier revision photos (read-only record)', MX, y + 2); y += 4;
        const tw = 32, th = 24;
        for (let i = 0; i < older.length; i += 5) {
          need(th + 8);
          for (let j = 0; j < 5 && i + j < older.length; j++) {
            const p = older[i + j], x = MX + j * (tw + 6);
            doc.setDrawColor(...COL.line); doc.rect(x, y, tw, th);
            const r = imgFit(await dataUrl(p.id), 'JPEG', x, y, tw, th, p.w, p.h);
            (p.pins || []).forEach((pin, n) => { const px = r.x + pin.x * r.w, py = r.y + pin.y * r.h; doc.setFillColor(...COL.pin); doc.circle(px, py, 1.8, 'F'); fs(5.5, true, [255, 255, 255]); doc.text(String(n + 1), px, py + 0.7, { align: 'center' }); });
            fs(6, false, COL.mute); doc.text(`Rev ${p.rev} - ${S(M.slotLabel(p.slot))}`.slice(0, 34), x, y + th + 3);
          }
          y += th + 7;
        }
        const olderPins = []; older.forEach(p => (p.pins || []).forEach((pin, n) => olderPins.push(`Rev ${p.rev} ${M.slotLabel(p.slot)}, pin ${n + 1}: ${pin.note || ''}`)));
        olderPins.forEach(t => para(t, 8, { gap: 0.5, color: COL.mute }));
      }
      // activity log
      if ((c.history || []).length) {
        fs(8, true); need(14); y += 1; doc.text('Activity log', MX, y + 2); y += 4;
        c.history.forEach(h => { const w = M.who(h); para(`${M.fmtDT(w.ts)} - ${M.whoTxt(w)} (${M.roleName(w.role)}): ${h.action}`, 7.5, { gap: 0.6, color: COL.mute }); });
      }
    }

    // ================= SIGN-OFF =================
    page(); h2('Final sign-off');
    para(CFG.disclaimer, 9, { color: COL.mute, gap: 4 });
    para(final ? `All ${st.total} connections are approved by the engineer of record.` : `NOT READY: ${st.total - st.approved} of ${st.total} connections are not yet approved. This sign-off page is for reference only until every connection is approved.`, 10.5, { bold: true, color: final ? COL.ok : COL.rej, gap: 6 });
    const so = project.signoff;
    const block = (title, name, sub, sig, stamp, at, by) => {
      need(60); fs(10, true); doc.text(S(title), MX, y + 3); y += 6; doc.setDrawColor(...COL.line); doc.rect(MX, y, CW, 46);
      fs(9); doc.text(S(name || 'Name: ____________________________'), MX + 4, y + 8); fs(8.5, false, COL.mute); doc.text(S(sub || ''), MX + 4, y + 13);
      doc.text('Date: ' + (at ? S(M.fmtDT(at)) : '____________________'), MX + 100, y + 36);
      doc.setDrawColor(...COL.ink); doc.line(MX + 4, y + 36, MX + 84, y + 36); fs(7, false, COL.mute); doc.text('Signature', MX + 4, y + 40);
      if (by) { fs(6.8, false, COL.mute); doc.text(S('Recorded by ' + M.whoTxt(M.who({ by })) + ', server time ' + M.fmtDT(by.at)), MX + 4, y + 44); }
      if (sig) { try { doc.addImage(sig, 'PNG', MX + 4, y + 18, 60, 18); } catch (e) {} }
      if (stamp) { try { doc.addImage(stamp, 'JPEG', W - MX - 38, y + 6, 32, 32); } catch (e) {} fs(7, false, COL.mute); doc.text('PE stamp (applied by engineer)', W - MX - 38, y + 41); }
      y += 52;
    };
    const e2 = so || eor;
    block('Engineer of record', so ? `${so.name}, ${so.firm}` : [eor.name, eor.firm].filter(Boolean).join(', ') + ' (not yet signed)', e2.pe ? `PE license ${e2.pe}${(so ? so.state : eor.state) ? ', ' + (so ? so.state : eor.state) : ''}` : '', so && so.signature, so && so.stamp, so && so.at, so && so.by);
    block('General contractor (optional)', so && so.gcName ? so.gcName : (project.gc ? project.gc + ' (not yet signed)' : ''), so && so.gcTitle || '', null, null, so && so.gcName ? so.at : null);

    // ============ header / footer / watermark on every page ============
    const n = doc.getNumberOfPages();
    for (let p = 1; p <= n; p++) {
      doc.setPage(p);
      if (!final) {
        doc.saveGraphicsState(); doc.setGState(new doc.GState({ opacity: 0.12 })); fs(96, true, [90, 90, 90]);
        const tw = doc.getTextWidth('DRAFT'), k = Math.SQRT1_2; doc.text('DRAFT', W / 2 - tw / 2 * k, H / 2 + tw / 2 * k, { angle: 45 }); doc.restoreGraphicsState();
      }
      if (p > 1) { fs(7.5, false, COL.mute); doc.text('I-5 Design | Build - Connection Sign-off Report', MX, 11); doc.text(final ? 'FINAL' : 'DRAFT', W - MX, 11, { align: 'right' }); rule(13); }
      rule(H - 13); fs(7.5, false, COL.mute);
      doc.text(`Page ${p} of ${n}`, MX, H - 8.5); doc.text(S(project.name), W / 2, H - 8.5, { align: 'center', maxWidth: 110 });
      doc.text(`Report Rev ${rev} - ${today}${final ? '' : ' - DRAFT'}`, W - MX, H - 8.5, { align: 'right' });
    }
    return { doc, final, pages: n };
  }
  return { build, drawPin };
})();
