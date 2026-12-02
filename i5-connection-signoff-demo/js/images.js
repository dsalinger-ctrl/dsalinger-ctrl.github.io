/* Photo helpers: EXIF (time + GPS), client-side compression, placeholder ("sample") image generation. */
window.IMG = (() => {
  function readExif(buf) {
    try {
      const v = new DataView(buf);
      if (v.getUint16(0) !== 0xFFD8) return {};
      let off = 2;
      while (off < v.byteLength - 4) {
        const m = v.getUint16(off);
        if (m === 0xFFE1) {
          if (v.getUint32(off + 4) === 0x45786966) return parseTiff(v, off + 10);
          off += 2 + v.getUint16(off + 2);
        } else if ((m & 0xFF00) !== 0xFF00) break;
        else off += 2 + v.getUint16(off + 2);
      }
    } catch (e) { /* no exif */ }
    return {};
  }
  function parseTiff(v, s) {
    const le = v.getUint16(s) === 0x4949;
    const u16 = o => v.getUint16(s + o, le), u32 = o => v.getUint32(s + o, le);
    const ascii = (o, n) => { let t = ''; for (let i = 0; i < n - 1; i++) t += String.fromCharCode(v.getUint8(s + o + i)); return t; };
    const entries = ifd => {
      const out = {}; const n = u16(ifd);
      for (let i = 0; i < n; i++) {
        const e = ifd + 2 + i * 12;
        out[u16(e)] = { type: u16(e + 2), count: u32(e + 4), off: e + 8 };
      }
      return out;
    };
    const valOff = e => (e.type === 2 ? e.count > 4 : e.type === 5 ? true : false) ? u32(e.off) : e.off - 0;
    const rats = e => { const o = u32(e.off); const r = []; for (let i = 0; i < e.count; i++) r.push(u32(o + i * 8) / (u32(o + i * 8 + 4) || 1)); return r; };
    const res = {};
    const ifd0 = entries(u32(4));
    if (ifd0[0x8769]) {
      const ex = entries(u32(ifd0[0x8769].off));
      const t = ex[0x9003] || ex[0x9004];
      if (t) {
        const str = ascii(t.count > 4 ? u32(t.off) : t.off, t.count);
        const m = str.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
        if (m) res.takenAt = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
      }
    }
    if (ifd0[0x8825]) {
      const g = entries(u32(ifd0[0x8825].off));
      if (g[2] && g[4]) {
        const c = r => r[0] + r[1] / 60 + r[2] / 3600;
        const ref = e => String.fromCharCode(v.getUint8(e.off + 0 + s));
        let lat = c(rats(g[2])), lon = c(rats(g[4]));
        if (g[1] && ref(g[1]) === 'S') lat = -lat;
        if (g[3] && ref(g[3]) === 'W') lon = -lon;
        res.gps = { lat: +lat.toFixed(6), lon: +lon.toFixed(6) };
      }
    }
    return res;
  }
  async function compress(file, max = 1600, q = 0.8) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) {
      bmp = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
    }
    const w0 = bmp.width, h0 = bmp.height, k = Math.min(1, max / Math.max(w0, h0));
    const w = Math.round(w0 * k), h = Math.round(h0 * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    return { blob, w, h };
  }
  async function process(file) {
    let exif = {};
    try { exif = readExif(await file.slice(0, 262144).arrayBuffer()); } catch (e) {}
    const { blob, w, h } = await compress(file);
    return { blob, w, h, takenAt: exif.takenAt || null, gps: exif.gps || null, origBytes: file.size };
  }
  function dataUrlToBlob(u) {
    const [h, b] = u.split(','); const mime = h.match(/:(.*?);/)[1];
    const bin = atob(b); const a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin[i].charCodeAt(0);
    return new Blob([a], { type: mime });
  }
  const blobToDataUrl = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });

  // ---- placeholder images, clearly labeled SAMPLE ----
  function sample(slot, label, seed = 1) {
    const W = 800, H = 600, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const rnd = (() => { let s = seed * 9301 + 49297; return () => (s = (s * 9301 + 49297) % 233280) / 233280; })();
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#c9c7c0'); bg.addColorStop(1, '#8f8d86');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.05})`; g.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 6, 2); }
    g.lineCap = 'round';
    const bar = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); g.strokeStyle = '#333'; g.lineWidth = 2; g.strokeRect(x, y, w, h); };
    if (slot === 'wide') {
      for (let i = 0; i < 5; i++) bar(0, 60 + i * 55, W, 14, '#56606b');             // joists
      for (let i = 0; i < 6; i++) { g.strokeStyle = '#444'; g.lineWidth = 3; g.beginPath(); g.moveTo(40 + i * 150, 60); g.lineTo(40 + i * 150, 300); g.stroke(); }
      bar(150 + rnd() * 60, 330, 300, 60, '#d9d0b8');                                  // fixture
      g.strokeStyle = '#e0b000'; g.lineWidth = 6; g.strokeRect(130, 310, 360, 100);   // highlight box
      g.fillStyle = '#222'; g.beginPath(); g.arc(700, 120, 38, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.fillText('C/4', 700, 130);
    } else if (slot === 'medium') {
      bar(0, 70, W, 40, '#56606b');
      g.strokeStyle = '#333'; g.lineWidth = 9; g.beginPath(); g.moveTo(400, 110); g.lineTo(400, 360); g.stroke();
      bar(375, 95, 50, 28, '#b0b6bd');                                               // clamp
      bar(380, 360, 40, 18, '#b0b6bd');
      bar(210, 380, 380, 90, '#d9d0b8');
    } else if (slot === 'closeup') {
      g.fillStyle = '#9aa0a6'; g.beginPath(); g.arc(400, 300, 230, 0, 7); g.fill();
      g.fillStyle = '#c4c9ce'; g.strokeStyle = '#333'; g.lineWidth = 6; g.beginPath();
      for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i; g.lineTo(400 + 170 * Math.cos(a), 300 + 170 * Math.sin(a)); }
      g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#333'; g.font = 'bold 54px sans-serif'; g.textAlign = 'center'; g.fillText('8.8  M12', 400, 318);
    } else if (slot === 'tape') {
      bar(60, 250, 680, 80, '#e8c437');
      g.fillStyle = '#222'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center';
      for (let i = 0; i <= 16; i++) { const x = 80 + i * 40; g.fillRect(x, 250, 3, i % 4 === 0 ? 40 : 22); if (i % 4 === 0) g.fillText(String(i / 4), x, 305); }
      bar(300, 160, 200, 60, '#b0b6bd');
    } else if (slot === 'torque') {
      g.fillStyle = '#eee'; g.strokeStyle = '#222'; g.lineWidth = 10; g.beginPath(); g.arc(400, 300, 190, 0, 7); g.fill(); g.stroke();
      g.lineWidth = 8; g.beginPath(); g.moveTo(400, 300); g.lineTo(520, 200); g.stroke();
      g.fillStyle = '#222'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.fillText('TORQUE', 400, 400);
    } else {
      bar(0, 40, W, 90, '#b9b4a6'); bar(0, 130, W, 300, '#d2cfc6');
      for (let i = 0; i < 8; i++) { g.strokeStyle = '#999'; g.lineWidth = 2; g.beginPath(); g.moveTo(i * 110, 130); g.lineTo(i * 110, 430); g.stroke(); }
      bar(300, 430, 200, 30, '#56606b');
    }
    // SAMPLE watermark + caption
    g.save(); g.translate(W / 2, H / 2); g.rotate(-0.4); g.fillStyle = 'rgba(255,255,255,.28)'; g.font = 'bold 150px sans-serif'; g.textAlign = 'center'; g.fillText('SAMPLE', 0, 50); g.restore();
    g.fillStyle = 'rgba(20,22,24,.85)'; g.fillRect(0, H - 52, W, 52);
    g.fillStyle = '#fff'; g.font = 'bold 24px sans-serif'; g.textAlign = 'left'; g.fillText('SAMPLE - ' + label, 16, H - 18);
    return new Promise(r => c.toBlob(b => r({ blob: b, w: W, h: H }), 'image/jpeg', 0.8));
  }
  function sampleSignature(name) {
    const c = document.createElement('canvas'); c.width = 600; c.height = 200;
    const g = c.getContext('2d'); g.strokeStyle = '#1a2b6d'; g.lineWidth = 4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(30, 130);
    for (let i = 0; i < 12; i++) g.quadraticCurveTo(60 + i * 40, 40 + (i % 3) * 50, 80 + i * 40, 130 - (i % 2) * 30);
    g.stroke();
    g.fillStyle = '#1a2b6d'; g.font = 'italic 30px "Brush Script MT", cursive'; g.fillText(name + ' (sample)', 40, 180);
    return c.toDataURL('image/png');
  }
  function typedSignature(name) {
    const c = document.createElement('canvas'); c.width = 600; c.height = 200;
    const g = c.getContext('2d'); g.fillStyle = '#1a2b6d';
    g.font = 'italic 64px "Segoe Script","Brush Script MT","Snell Roundhand","Apple Chancery",cursive';
    g.textBaseline = 'middle'; g.fillText(name, 20, 100, 560);
    return c.toDataURL('image/png');
  }
  return { process, compress, readExif, dataUrlToBlob, blobToDataUrl, sample, sampleSignature, typedSignature };
})();
