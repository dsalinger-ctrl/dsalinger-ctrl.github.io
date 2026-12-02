/* Demo data: one SAMPLE project, 7 connections in mixed states, canvas-drawn placeholder photos. No real data. */
window.DEMO = (() => {
  const ENG = { name: 'Sample Engineer, PE', firm: 'Sample Engineering Co.', pe: 'PE-00000', state: 'AZ' };
  const ago = (days, h = 8, m = 0) => { const d = new Date(); d.setDate(d.getDate() - days); d.setHours(h, m, 0, 0); return d.toISOString(); };
  async function load() {
    const pid = 'demo-dd';
    // wipe previous demo
    for (const old of await DB.byProject(pid)) { for (const p of old.photos || []) await DB.del('blobs', p.id); await DB.del('connections', old.id); }
    const project = { id: pid, demo: true, name: 'Desert Diamond Tucson - Food Hall & High Limit', address: '123 Sample Rd, Tucson, AZ (demo address)',
      jurisdiction: 'Sample County (demo)', codeBasis: 'IBC 2021 (demo)', gc: 'Sample General Contractor (demo)', eor: { ...ENG }, createdAt: ago(9), reportRev: 0 };
    await DB.put('projects', project);
    const hist = (ts, who, role, action) => ({ ts, who, role, action });
    let seed = 1;
    async function photo(conn, slot, rev, day, pins) {
      const id = M.uid('ph'); const mark = conn.fields.markId;
      const im = await IMG.sample(slot, `${M.slotLabel(slot)} - ${mark}`, seed++);
      await DB.put('blobs', { id, blob: im.blob });
      conn.photos.push({ id, slot, rev, w: im.w, h: im.h, takenAt: ago(day, 9, 5 + seed).replace('Z', '').slice(0, 19), uploadedAt: ago(day, 9, 20 + seed), gps: null, pins: pins || [] });
    }
    const base = (markId, area, grid, connId, cat, type, sk, ss, fields, day) => ({
      id: M.uid('cn'), projectId: pid, status: 'draft', rev: 0, photos: [], revisions: [], comments: [], history: [], designLoad: '',
      createdAt: ago(day),
      fields: { markId, area, gridline: grid, connId, category: cat, type, supportKind: sk, supportSize: ss, designer: 'Exeltech/Bowman', calcRev: 'A',
        installer: 'Sample Installer', crewLead: 'Sample Lead', installDate: ago(day, 10, 30), deviation: 'No', ...fields }
    });
    const subm = (c, day) => { c.status = 'submitted'; c.revisions.push({ rev: c.rev, submittedAt: ago(day, 14, 0), decision: null }); c.history.push(hist(ago(day, 14, 0), 'Sample Installer', 'crew', `Submitted Rev ${c.rev} for review`)); };
    const decide = (c, key, day, comment, load) => {
      const r = c.revisions[c.revisions.length - 1];
      r.decision = { key, name: ENG.name, firm: ENG.firm, pe: ENG.pe, peState: ENG.state, comment, at: ago(day, 16, 10), signature: ['approved', 'approved_noted'].includes(key) ? IMG.sampleSignature('Sample Engineer') : null, stamp: null };
      c.history.push(hist(ago(day, 16, 10), ENG.name, 'engineer', CFG.status[key].label + (comment ? ': ' + comment : '')));
      c.status = key; if (['revise', 'rejected'].includes(key)) c.rev += 1; if (load) c.designLoad = load;
    };
    const conns = [];

    let c = base('DD-FC D01', 'Food Hall - Bar', 'C/4', 'C-01', 'Decor', 'Hanging rod / point', 'Joist', '24K7', { fastenerMake: 'Sample Co', fastenerModel: 'Beam clamp BC-1', rodSize: '3/8" all-thread', clipModel: 'BC-1 beam clamp', calcNo: 'DEMO-101', sheetDetail: 'S-501 / 4', notes: 'Rod plumb, jam nuts tight.' }, 8);
    for (const s of ['wide', 'medium', 'closeup', 'tape']) await photo(c, s, 0, 8);
    subm(c, 8); decide(c, 'approved', 7, 'Connection matches detail.', 'SAMPLE 150 lb (engineer-entered)'); conns.push(c);

    c = base('DD-FC D02', 'Food Hall - Seating', 'D/5-6', 'S-02', 'Structural', 'Joist or joist girder attachment', 'Joist girder', 'JG 28G', { fastenerMake: 'Sample Co', fastenerModel: 'Top-chord clip TC-2', fastenerDia: '1/2"', calcNo: 'DEMO-101', sheetDetail: 'S-501 / 7' }, 7);
    for (const s of ['wide', 'medium', 'closeup', 'tape', 'cover']) await photo(c, s, 0, 7);
    subm(c, 7); decide(c, 'approved_noted', 6, 'Approved. Add second jam nut at next similar location.', 'SAMPLE 220 lb (engineer-entered)'); conns.push(c);

    c = base('DD-HS D03', 'High Limit - Entry', 'B/2', 'E-03', 'Structural', 'Embed / anchor', 'Slab', '6" slab', { fastenerMake: 'Sample Co', fastenerModel: 'Wedge anchor WA-38', fastenerDia: '3/8"', embedDepth: '2-1/2"', calcNo: 'DEMO-102', sheetDetail: 'S-502 / 2' }, 3);
    for (const s of ['wide', 'medium', 'closeup', 'tape']) await photo(c, s, 0, 3);
    subm(c, 3); conns.push(c);

    c = base('DD-HS D04', 'High Limit - Bar wall', 'A/3', 'W-04', 'Decor', 'Wall / bolting seam', 'Wall', 'CMU 8"', { fastenerMake: 'Sample Co', fastenerModel: 'Sleeve anchor SA-12', fastenerDia: '1/2"', embedDepth: '3"', calcNo: 'DEMO-102', sheetDetail: 'S-502 / 5', deviation: 'Yes', deviationDesc: 'Moved 2 in. right to clear conduit (sample note).', notes: 'Seam bolts snug.' }, 2);
    for (const s of ['wide', 'closeup', 'tape']) await photo(c, s, 0, 2);
    subm(c, 2); conns.push(c);

    c = base('DD-HS D05', 'High Limit - Cage', 'B/4', 'T-05', 'Decor', 'Strut / trapeze', 'Joist', '20K5', { strutType: '1-5/8" x 1-5/8" channel', clipModel: 'Sample beam clamp', rodSize: '1/2" all-thread', calcNo: 'DEMO-102', sheetDetail: 'S-503 / 1' }, 5);
    await photo(c, 'wide', 0, 5); await photo(c, 'closeup', 0, 5, [{ x: 0.5, y: 0.5, note: 'Head marking not legible. Re-shoot with marking facing camera.' }]);
    subm(c, 5); decide(c, 'revise', 4, 'Close-up does not show the head marking. Re-shoot and add tape-measure photo of rod spacing.'); c.history.push(hist(ago(4, 16, 11), 'Sample Installer', 'crew', 'Returned to crew for Rev 1')); conns.push(c);

    c = base('DD-BB D06', 'Brass Barrel - Back bar', 'E/7', 'H-06', 'Decor', 'Spring hanger / isolator', 'Beam', 'W12x26', { fastenerMake: 'Sample Co', fastenerModel: 'Isolator ISO-2', rodSize: '5/8"' }, 1);
    await photo(c, 'wide', 0, 1); c.history.push(hist(ago(1, 9, 30), 'Sample Installer', 'crew', 'Added photo: Wide / context')); conns.push(c);

    c = base('DD-BB D07', 'Brass Barrel - Ceiling cloud', 'F/6', 'H-07', 'Decor', 'Hanging rod / point', 'Joist', '24K7', { rodSize: '3/8" all-thread', clipModel: 'BC-1 beam clamp', calcNo: 'DEMO-103', sheetDetail: 'S-504 / 3', deviation: 'Yes', deviationDesc: 'Used a different clamp than the detail (sample).' }, 4);
    await photo(c, 'wide', 0, 4); await photo(c, 'closeup', 0, 4, [{ x: 0.45, y: 0.4, note: 'Clamp model does not match detail.' }]);
    subm(c, 4); decide(c, 'rejected', 3, 'Installed clamp is not the clamp shown on the detail. Replace and re-photograph.'); conns.push(c);

    for (const k of conns) await DB.put('connections', k);
    return pid;
  }
  return { load };
})();
