/* Photo stops: group nearby holes into one pin. One photo marks every hole in the stop done.
   Distances use the drawing scale (feet). Auto-group with complete-linkage at ~1 ft so a long
   seam does not collapse into one stop. Admin / engineer can split or merge; those edits live
   on the mark (project record) and are not overwritten by auto-grouping. */
window.ST = (() => {
  const DEFAULT_RADIUS_FT = 1;
  // Measured from 1x1 framing members on the DS19 / DS20 24x36 sheet
  // (107 PDF pt ≈ 23.746 in, 258 PDF pt ≈ 57.273 in). Snapshot is 1.5 px per PDF pt.
  const DD_FT_PER_PX = (0.22196 / 1.5) / 12;

  const scaleOf = mark => {
    const s = mark && mark.scale;
    if (s && typeof s.ftPerPx === 'number' && s.ftPerPx > 0) return { ftPerPx: s.ftPerPx, radiusFt: s.groupRadiusFt || DEFAULT_RADIUS_FT };
    if (mark && (mark.id === 'D19' || mark.id === 'D20') && mark.w && mark.h) return { ftPerPx: DD_FT_PER_PX, radiusFt: DEFAULT_RADIUS_FT };
    return null;
  };
  const xyFt = (p, mark, sc) => [p.x * mark.w * sc.ftPerPx, p.y * mark.h * sc.ftPerPx];
  const distFt = (a, b, mark, sc) => {
    const A = xyFt(a, mark, sc), B = xyFt(b, mark, sc);
    return Math.hypot(A[0] - B[0], A[1] - B[1]);
  };
  const diameterFt = (holes, mark, sc) => {
    let m = 0;
    for (let i = 0; i < holes.length; i++) for (let j = i + 1; j < holes.length; j++) m = Math.max(m, distFt(holes[i], holes[j], mark, sc));
    return m;
  };
  const centroid = holes => {
    const n = holes.length || 1;
    return { x: +(holes.reduce((s, p) => s + p.x, 0) / n).toFixed(4), y: +(holes.reduce((s, p) => s + p.y, 0) / n).toFixed(4) };
  };
  const sortHoles = holes => holes.slice().sort((a, b) => {
    const ka = a.kind === 'hang' ? 0 : a.kind === 'seam' ? 1 : 2;
    const kb = b.kind === 'hang' ? 0 : b.kind === 'seam' ? 1 : 2;
    return ka - kb || String(a.id).localeCompare(String(b.id), undefined, { numeric: true });
  });
  const labelOf = holes => {
    const h = sortHoles(holes);
    if (!h.length) return '?';
    if (h.length === 1) return h[0].label;
    return h[0].label + '·' + h.length;
  };
  const coverTxt = holes => {
    const h = sortHoles(holes);
    return h.map(p => p.label).join(', ');
  };
  const kindTxt = holes => {
    const nH = holes.filter(p => p.kind === 'hang').length, nS = holes.filter(p => p.kind === 'seam').length, nO = holes.length - nH - nS;
    const parts = [];
    if (nH) parts.push(nH + ' hang point' + (nH > 1 ? 's' : ''));
    if (nS) parts.push(nS + ' seam location' + (nS > 1 ? 's' : ''));
    if (nO) parts.push(nO + ' other');
    return parts.join(' and ') || 'Photo stop';
  };

  // Complete-linkage clustering: merge clusters only when the result still fits in radiusFt.
  function autoGroup(pins, mark) {
    const sc = scaleOf(mark);
    const items = (pins || []).map(p => [p]);
    if (!sc || items.length < 2) return items;
    const rad = sc.radiusFt;
    while (true) {
      let best = null;
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const d = diameterFt(items[i].concat(items[j]), mark, sc);
          if (d <= rad && (!best || d < best.d)) best = { d, i, j };
        }
      }
      if (!best) break;
      items[best.i] = items[best.i].concat(items[best.j]);
      items.splice(best.j, 1);
    }
    return items;
  }

  const nextId = (mark, used) => {
    let n = 1;
    while (used.has(mark.id + '-ST' + String(n).padStart(2, '0'))) n++;
    const id = mark.id + '-ST' + String(n).padStart(2, '0');
    used.add(id); return id;
  };
  function makeStop(mark, holes, id, used, source) {
    const h = sortHoles(holes), c = centroid(h);
    return { id: id || nextId(mark, used), label: labelOf(h), x: c.x, y: c.y, holeIds: h.map(p => p.id), source: source || 'auto' };
  }
  function fromPins(mark, pins, source) {
    const used = new Set();
    const groups = autoGroup(pins, mark);
    groups.sort((a, b) => {
      const ca = centroid(a), cb = centroid(b);
      return ca.x - cb.x || ca.y - cb.y;
    });
    return groups.map(g => makeStop(mark, g, null, used, source || 'auto'));
  }

  const pinOf = c => c && (c.pin || c);
  const holeId = c => (c && c.pin && (c.pin.id || (c.fields && c.fields.connId))) || (c && c.id);
  const holeIdOf = holeId;
  function pinsFrom(connsOrPins) {
    return (connsOrPins || []).map(x => {
      if (x.pin) return { id: x.pin.id || x.fields && x.fields.connId, label: x.pin.label, kind: x.pin.kind, x: x.pin.x, y: x.pin.y, conn: x };
      return x;
    }).filter(p => p && p.id && typeof p.x === 'number');
  }

  function validStops(mark, pins) {
    const stops = mark && mark.stops;
    if (!Array.isArray(stops) || !stops.length) return false;
    const ids = new Set(pins.map(p => p.id));
    const seen = new Set();
    for (const s of stops) {
      if (!s || !Array.isArray(s.holeIds) || !s.holeIds.length) return false;
      for (const id of s.holeIds) {
        if (!ids.has(id) || seen.has(id)) return false;
        seen.add(id);
      }
    }
    return seen.size === ids.size;
  }

  // Make sure mark.stops covers every pin. Returns true if the mark was changed.
  function ensure(mark, connsOrPins) {
    if (!mark) return false;
    const pins = pinsFrom(connsOrPins || mark.pins || []);
    if (!pins.length) { if (mark.stops && mark.stops.length) { mark.stops = []; return true; } return false; }
    if (mark.stopsManual && validStops(mark, pins)) return relabel(mark, pins);
    if (validStops(mark, pins)) return relabel(mark, pins);
    mark.stops = fromPins(mark, pins, 'auto');
    mark.stopsManual = false;
    return true;
  }
  function relabel(mark, pins) {
    const byId = Object.fromEntries(pins.map(p => [p.id, p]));
    let changed = false;
    (mark.stops || []).forEach(s => {
      const holes = s.holeIds.map(id => byId[id]).filter(Boolean);
      const lab = labelOf(holes), c = centroid(holes);
      if (s.label !== lab || s.x !== c.x || s.y !== c.y) { s.label = lab; s.x = c.x; s.y = c.y; changed = true; }
    });
    return changed;
  }

  function list(mark, conns) {
    const pins = pinsFrom(conns);
    ensure(mark, pins);
    const byId = Object.fromEntries(pins.map(p => [p.id, p]));
    return (mark.stops || []).map((s, i) => {
      const holes = s.holeIds.map(id => byId[id]).filter(Boolean);
      const members = holes.map(h => h.conn).filter(Boolean);
      return Object.assign({}, s, { order: i, holes, members, n: holes.length, cover: coverTxt(holes), kindText: kindTxt(holes) });
    }).filter(s => s.holes.length);
  }

  const primary = stop => (stop.members && stop.members[0]) || null;

  function split(mark, stopId, takeIds) {
    const pins = pinsFrom(mark.pins || []);
    const stop = (mark.stops || []).find(s => s.id === stopId);
    if (!stop) return null;
    const take = new Set(takeIds);
    const stay = stop.holeIds.filter(id => !take.has(id));
    const gone = stop.holeIds.filter(id => take.has(id));
    if (!stay.length || !gone.length) return null;
    const byId = Object.fromEntries((mark.stops || []).flatMap(s => []).concat([]));
    const allPins = {};
    (mark.pins || []).forEach(p => { allPins[p.id] = p; });
    const used = new Set((mark.stops || []).map(s => s.id));
    stop.holeIds = stay;
    Object.assign(stop, makeStop(mark, stay.map(id => allPins[id]).filter(Boolean), stop.id, used, 'manual'));
    const neu = makeStop(mark, gone.map(id => allPins[id]).filter(Boolean), null, used, 'manual');
    const idx = mark.stops.indexOf(stop);
    mark.stops.splice(idx + 1, 0, neu);
    mark.stopsManual = true;
    return neu;
  }

  function merge(mark, idA, idB) {
    if (idA === idB) return null;
    const a = (mark.stops || []).find(s => s.id === idA), b = (mark.stops || []).find(s => s.id === idB);
    if (!a || !b) return null;
    const allPins = {};
    (mark.pins || []).forEach(p => { allPins[p.id] = p; });
    const holes = a.holeIds.concat(b.holeIds).map(id => allPins[id]).filter(Boolean);
    const used = new Set((mark.stops || []).map(s => s.id));
    Object.assign(a, makeStop(mark, holes, a.id, used, 'manual'));
    mark.stops = mark.stops.filter(s => s.id !== idB);
    mark.stopsManual = true;
    return a;
  }

  function addHole(mark, pin) {
    if (!mark.stops) mark.stops = [];
    const used = new Set(mark.stops.map(s => s.id));
    const s = makeStop(mark, [pin], null, used, 'manual');
    mark.stops.push(s);
    return s;
  }
  function removeHole(mark, holeId) {
    if (!mark.stops) return;
    mark.stops.forEach(s => { s.holeIds = s.holeIds.filter(id => id !== holeId); });
    mark.stops = mark.stops.filter(s => s.holeIds.length);
  }
  function stopOf(mark, holeId) {
    return (mark.stops || []).find(s => (s.holeIds || []).includes(holeId)) || null;
  }

  // Copy a photo onto every member of the stop that is still editable.
  async function applyPhoto(members, rec, hist, db, whoMsg) {
    const out = [];
    for (const c of members) {
      if (!M.isEditable(c)) continue;
      if ((c.photos || []).some(p => p.id === rec.id && p.rev === c.rev)) { out.push(c); continue; }
      c.photos = c.photos || [];
      c.photos.push(Object.assign({}, rec, { rev: c.rev }));
      if (hist) hist(c, whoMsg);
      await db.put('connections', c);
      out.push(c);
    }
    return out;
  }
  async function removePhoto(members, pid, hist, db, delBlob) {
    let left = 0;
    for (const c of members) {
      const before = (c.photos || []).length;
      c.photos = (c.photos || []).filter(p => p.id !== pid);
      if (c.photos.length !== before) {
        if (hist) hist(c, 'Removed a photo from this photo stop');
        await db.put('connections', c);
      }
    }
    // Drop the blob only if no remaining connection (in this stop) still references it.
    if (delBlob && members.every(c => !(c.photos || []).some(p => p.id === pid))) await db.del('blobs', pid);
  }

  const statusOf = members => {
    if (!members.length) return 'todo';
    const st = c => (M.isApproved(c) ? 'ok' : c.status === 'submitted' ? 'sent' : M.photosOfRev(c, c.rev).length ? 'done' : M.REWORK.includes(c.status) ? 'redo' : 'todo');
    const ss = members.map(st);
    if (ss.every(s => s === 'ok')) return 'ok';
    if (ss.every(s => s === 'sent' || s === 'ok')) return 'sent';
    if (ss.some(s => s === 'redo')) return 'redo';
    if (ss.every(s => s === 'done' || s === 'sent' || s === 'ok')) return 'done';
    return 'todo';
  };
  const isDone = members => ['done', 'sent', 'ok'].includes(statusOf(members));


  function syncPins(mark, conns) {
    mark.pins = (conns || []).filter(c => c && c.pin).map(c => ({ id: c.pin.id || (c.fields && c.fields.connId), label: c.pin.label, kind: c.pin.kind, x: c.pin.x, y: c.pin.y }));
    return mark.pins;
  }
  return {
    DEFAULT_RADIUS_FT, DD_FT_PER_PX, scaleOf, distFt, diameterFt, centroid, labelOf, coverTxt, kindTxt,
    autoGroup, fromPins, ensure, list, primary, split, merge, addHole, removeHole, stopOf, syncPins,
    applyPhoto, removePhoto, statusOf, isDone, pinsFrom, sortHoles, holeId
  };
})();
