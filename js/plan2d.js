// 2D-ritningen: rita rum/väggar, placera och dra saker, kalibrera bakgrundsbild.
import { S, home, emit, commit, proj, addWall, addRoom, findWall, snapToWall, makeItem, makeOpening, movePoint,
  polyArea, centroid, inPoly, wallLen, splitWalls, rebuildRooms, touchRooms, trackAt, trackProj, panelS, trackLen, curtainParts } from './store.js?v=1797537846';
import { footShape } from './furnbridge.js?v=1797537846';
import { ITEMS, OPENINGS } from './catalog.js?v=1797537846';

export function createPlan(canvas, ui) {
  const ctx = canvas.getContext('2d');
  let scale = 40, ox = 0, oy = 0, dpr = 1;
  const ts = p => ({ x: p.x * scale + ox, y: p.y * scale + oy });
  const tw = (sx, sy) => ({ x: (sx - ox) / scale, y: (sy - oy) / scale });
  let free = false, track = null; let drag = null, mouse = null, chain = null, rect = null, ghost = null, calib = null;
  const bgImg = new Image(); let bgSrc = null;

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = canvas.clientWidth * dpr; canvas.height = canvas.clientHeight * dpr; draw();
  }
  function fit() {
    const h = home(); const pts = [...h.walls.flatMap(w => [w.a, w.b]), ...h.rooms.flatMap(r => r.pts)];
    let x0 = 0, y0 = 0, x1 = 10, y1 = 8;
    if (pts.length) { x0 = Math.min(...pts.map(p => p.x)); x1 = Math.max(...pts.map(p => p.x)); y0 = Math.min(...pts.map(p => p.y)); y1 = Math.max(...pts.map(p => p.y)); }
    const W = canvas.clientWidth, H = canvas.clientHeight; if (!W || !H) return;
    scale = Math.max(8, Math.min(W / (x1 - x0 + 3), H / (y1 - y0 + 3), 120));
    ox = W / 2 - (x0 + x1) / 2 * scale; oy = H / 2 - (y0 + y1) / 2 * scale; draw();
  }

  // ---------- snäpp ----------
  function snap(p, step = 0.1) {
    const h = home(), R = (free ? 7 : 12) / scale;
    for (const w of h.walls) for (const q of [w.a, w.b]) if (Math.hypot(q.x - p.x, q.y - p.y) < R) return { ...q, snapped: true };
    for (const r of h.rooms) for (const q of r.pts) if (Math.hypot(q.x - p.x, q.y - p.y) < R) return { ...q, snapped: true };
    if (S.tool === 'wall' || S.tool === 'divider') for (const w of h.walls) { const pr = proj(p, w.a, w.b);   // fäst mitt på en vägg
      if (pr.t > 0 && pr.t < pr.L && Math.abs(pr.d) < Math.max(R, w.t / 2)) return { x: Math.round((w.a.x + pr.ux * pr.t) * 1000) / 1000, y: Math.round((w.a.y + pr.uy * pr.t) * 1000) / 1000, snapped: true }; }
    if (free) return { x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 };
    return { x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step };
  }
  function ortho(from, p) {
    if (free || p.snapped) return p;
    const dx = p.x - from.x, dy = p.y - from.y;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dy) < Math.abs(dx) * 0.14) return { x: p.x, y: from.y };
    if (Math.abs(dy) >= Math.abs(dx) && Math.abs(dx) < Math.abs(dy) * 0.14) return { x: from.x, y: p.y };
    return p;
  }

  // ---------- träff ----------
  function hitItem(p) {
    const h = home(); const last = it => it.type === 'innertak' ? 1 : ITEMS[it.type]?.zb ? -1 : 0; const list = [...h.items].sort((a, b) => last(a) - last(b) || (b.elev + b.h) - (a.elev + a.h));
    for (const it of list) {
      if (it.type === 'skena') { if ((it.pts || []).length > 1 && trackProj(it.pts, p).d < Math.max(.12, 8 / scale)) return it; continue; }
      const a = -it.rot * Math.PI / 180, dx = p.x - it.x, dy = p.y - it.y;
      const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
      const fp = footShape(it)?.parts; if (fp) { if (fp.some(q => Math.abs(lx - q.x) <= q.w / 2 && Math.abs(ly - q.z) <= q.d / 2)) return it; continue; }
      const mn = ITEMS[it.type].zb ? 26 / scale : .2;
      if (Math.abs(lx) <= Math.max(it.w, mn) / 2 && Math.abs(ly) <= Math.max(it.d, mn) / 2) return it;
    }
  }
  function hitOpening(p) {
    const h = home();
    for (const o of h.openings) { const w = h.walls.find(w => w.id === o.wall); if (!w) continue;
      const pr = proj(p, w.a, w.b); if (Math.abs(pr.d) < w.t / 2 + .15 && Math.abs(pr.t - o.t) < o.w / 2) return o; }
  }
  function hitWall(p) { const f = findWall(home(), p, 0.25); return f && f.d < f.wall.t / 2 + .1 ? f.wall : null; }
  function hitHandle(p) {
    const h = home(), sel = S.sel; if (!sel || sel.type !== 'wall') return null;
    const w = h.walls.find(w => w.id === sel.id); if (!w) return null;
    for (const q of [w.a, w.b]) if (Math.hypot(q.x - p.x, q.y - p.y) < 10 / scale) return q;
  }
  function hitRoom(p) { const h = home(); return [...h.rooms].reverse().find(r => !r.hidden && inPoly(p, r.pts)); }

  // ---------- rita ----------
  function draw() {
    const h = home(); if (!h) return;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0f2238'; ctx.fillRect(0, 0, W, H);
    // bakgrundsbild
    if (h.bg && !h.bg.hidden) {
      if (bgSrc !== h.bg.src) { bgSrc = h.bg.src; bgImg.src = h.bg.src; bgImg.onload = draw; }
      if (bgImg.complete && bgImg.naturalWidth) {
        const p = ts(h.bg); ctx.globalAlpha = h.bg.opacity ?? .5;
        ctx.drawImage(bgImg, p.x, p.y, bgImg.naturalWidth * h.bg.mpp * scale, bgImg.naturalHeight * h.bg.mpp * scale); ctx.globalAlpha = 1;
      }
    }
    // rutnät
    const step = scale > 60 ? .1 : scale > 20 ? .5 : 1;
    const a = tw(0, 0), b = tw(W, H);
    ctx.lineWidth = 1;
    for (let x = Math.floor(a.x / step) * step; x <= b.x; x += step) { const sx = Math.round(x * scale + ox) + .5;
      ctx.strokeStyle = Math.abs(x - Math.round(x)) < 1e-6 ? 'rgba(156,200,255,.14)' : 'rgba(156,200,255,.05)'; ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, H); ctx.stroke(); }
    for (let y = Math.floor(a.y / step) * step; y <= b.y; y += step) { const sy = Math.round(y * scale + oy) + .5;
      ctx.strokeStyle = Math.abs(y - Math.round(y)) < 1e-6 ? 'rgba(156,200,255,.14)' : 'rgba(156,200,255,.05)'; ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(W, sy); ctx.stroke(); }
    // rum
    for (const r of h.rooms) { if (r.hidden) continue;
      const sel = S.sel?.type === 'room' && S.sel.id === r.id;
      ctx.beginPath(); r.pts.forEach((q, i) => { const s = ts(q); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); }); ctx.closePath();
      ctx.fillStyle = hexA(r.floor, sel ? .5 : .28); ctx.fill();
      if (sel) { ctx.strokeStyle = '#ff7a2f'; ctx.lineWidth = 2; ctx.stroke(); }
    }
    // våningen under, svagt
    { const raw = h.__raw, li = raw ? raw.levels.indexOf(h.__level) : -1;
      if (li > 0) { ctx.strokeStyle = 'rgba(255,255,255,.16)'; for (const w of raw.levels[li - 1].walls) { if (w.virtual) continue; const a = ts(w.a), b = ts(w.b); ctx.lineWidth = Math.max(2, w.t * scale); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); } } }
    // saker (golv först)
    const items = [...h.items].sort((a, b) => a.elev - b.elev);
    for (const it of items) drawItem(it, S.sel?.type === 'item' && S.sel.id === it.id);
    // väggar
    for (const w of h.walls) drawWall(h, w);
    // rumsnamn
    ctx.textAlign = 'center';
    for (const r of h.rooms) { if (r.hidden) continue; const c = ts(labelPoint(h, r));
      ctx.font = '600 13px system-ui'; ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillText(r.name, c.x + 1, c.y - 3);
      ctx.fillStyle = '#e6f0ff'; ctx.fillText(r.name, c.x, c.y - 4);
      ctx.font = '11px system-ui'; ctx.fillStyle = '#9cc8ff'; ctx.fillText(polyArea(r.pts).toFixed(1).replace('.', ',') + ' m²', c.x, c.y + 11); }
    // mått på väggar
    const cx = h.walls.length ? centroid(h.walls.flatMap(w => [w.a, w.b])) : { x: 0, y: 0 };
    ctx.font = '11px system-ui';
    for (const w of h.walls) {
      const L = wallLen(w); if (L * scale < 45) continue;
      const m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 }, ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L;
      let nx = -uy, ny = ux; if ((m.x - cx.x) * nx + (m.y - cx.y) * ny < 0) { nx = -nx; ny = -ny; }
      const off = w.t / 2 + 12 / scale, s = ts({ x: m.x + nx * off, y: m.y + ny * off });
      let ang = Math.atan2(uy, ux); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(ang); ctx.fillStyle = '#9cc8ff'; ctx.fillText(L.toFixed(2).replace('.', ',') + ' m', 0, 4); ctx.restore();
    }
    // smarta prylar med status, och Zigbee-nätet när det är påslaget
    ui.overlay?.(ctx, ts, scale);
    // verktygs-förhandsvisning
    if (rect) { const p0 = ts(rect.a), p1 = ts(rect.b); ctx.strokeStyle = '#ff7a2f'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      ctx.strokeRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y); ctx.setLineDash([]);
      label(`${Math.abs(rect.b.x - rect.a.x).toFixed(1)} × ${Math.abs(rect.b.y - rect.a.y).toFixed(1)} m`, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2); }
    if (track && mouse && S.tool === 'track') { const last = ts(track.pts[track.pts.length - 1]), q = trackSnap(mouse), m = ts(q); ctx.strokeStyle = '#ff7a2f'; ctx.lineWidth = 3; ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(m.x, m.y); ctx.stroke(); ctx.setLineDash([]); dot(m, q.snapped ? '#7bd88f' : '#ff7a2f'); }
    if (S.tool === 'track' && mouse && !track) { const q = trackSnap(mouse); dot(ts(q), q.snapped ? '#7bd88f' : '#ff7a2f'); }
    if (chain && mouse) { const last = chain[chain.length - 1], p = ortho(last, snap(mouse)), s0 = ts(last), s1 = ts(p);
      ctx.strokeStyle = '#ff7a2f'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(s0.x, s0.y); ctx.lineTo(s1.x, s1.y); ctx.stroke();
      label(Math.hypot(p.x - last.x, p.y - last.y).toFixed(2).replace('.', ',') + ' m', (s0.x + s1.x) / 2, (s0.y + s1.y) / 2 - 14); }
    if (ghost) drawGhost();
    if (guides) drawGuides();
    // varningar från rumskontrollen: liten orange bricka på möbeln
    for (const w of S.mode === 'bygg' ? S.warns || [] : []) { const it = h.items.find(i => i.id === w.id); if (!it) continue; const p2 = ts(it);
      ctx.fillStyle = '#ffb02e'; ctx.beginPath(); ctx.arc(p2.x + 10, p2.y - 10, 8, 0, 7); ctx.fill(); ctx.fillStyle = '#1a0d05'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', p2.x + 10, p2.y - 9); ctx.textBaseline = 'alphabetic'; }
    // flytande meny ovanför vald sak
    { const it = S.sel?.type === 'item' && !drag?.item && !drag?.rot ? h.items.find(i => i.id === S.sel.id) : null;
      if (it && it.type !== 'skena') { const r = it.rot * Math.PI / 180, ey = Math.abs(Math.sin(r)) * it.w / 2 + Math.abs(Math.cos(r)) * it.d / 2, sp = ts(it); ui.selbar?.({ x: sp.x, y: sp.y + ey * scale + 18 }); } else ui.selbar?.(null); }
    // hörn på markerat rum
    const sr = S.sel?.type === 'room' && h.rooms.find(r => r.id === S.sel.id);
    if (sr && S.tool === 'select') sr.pts.forEach((q, i) => { const s1 = ts(q), q2 = sr.pts[(i + 1) % sr.pts.length], m = ts({ x: (q.x + q2.x) / 2, y: (q.y + q2.y) / 2 });
      ctx.fillStyle = 'rgba(255,122,47,.85)'; ctx.beginPath(); ctx.arc(m.x, m.y, 7, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; ctx.fillText('+', m.x, m.y + 4);
      const on = S.selPt?.room === sr.id && S.selPt.i === i; ctx.fillStyle = on ? '#ff7a2f' : '#fff'; ctx.strokeStyle = on ? '#fff' : '#ff7a2f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s1.x, s1.y, on ? 9 : 7, 0, 7); ctx.fill(); ctx.stroke(); });
    if (calib?.p1) { const s = ts(calib.p1); dot(s, '#ff7a2f'); if (mouse) { const m = ts(mouse); ctx.strokeStyle = '#ff7a2f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(m.x, m.y); ctx.stroke(); } }
    if ((S.tool === 'wall' || S.tool === 'divider') && mouse && !chain) { const p = snap(mouse); dot(ts(p), p.snapped ? '#7bd88f' : '#ff7a2f'); }
  }
  function label(t, x, y) { ctx.font = '600 12px system-ui'; const w = ctx.measureText(t).width + 12;
    ctx.fillStyle = 'rgba(10,14,10,.85)'; ctx.fillRect(x - w / 2, y - 10, w, 20); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(t, x, y + 4); }
  function dot(s, c) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(s.x, s.y, 5, 0, 7); ctx.fill(); }

  function drawWall(h, w) {
    const L = wallLen(w); if (L < .01) return;
    if (w.virtual) { const sel = S.sel?.type === 'wall' && S.sel.id === w.id, a = ts(w.a), b = ts(w.b);
      ctx.strokeStyle = sel ? '#ff7a2f' : 'rgba(255,192,97,.85)'; ctx.lineWidth = sel ? 3 : 2; ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
      if (sel) for (const q of [w.a, w.b]) { const s1 = ts(q); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#ff7a2f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s1.x, s1.y, 7, 0, 7); ctx.fill(); ctx.stroke(); }
      return; }
    const ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, nx = -uy, ny = ux, t2 = w.t / 2;
    const ops = h.openings.filter(o => o.wall === w.id).sort((a, b) => a.t - b.t);
    const sel = S.sel?.type === 'wall' && S.sel.id === w.id;
    const seg = (s, e, fill) => { const P = (t, d) => ts({ x: w.a.x + ux * t + nx * d, y: w.a.y + uy * t + ny * d });
      const q = [P(s, -t2), P(e, -t2), P(e, t2), P(s, t2)]; ctx.beginPath(); q.forEach((v, i) => i ? ctx.lineTo(v.x, v.y) : ctx.moveTo(v.x, v.y)); ctx.closePath();
      ctx.fillStyle = fill; ctx.fill(); };
    let cur = -t2;
    const wallFill = sel ? '#ff9a5c' : '#eaf3ff';
    for (const o of ops) { const s = o.t - o.w / 2, e = o.t + o.w / 2; if (s > cur) seg(cur, s, wallFill); cur = Math.max(cur, e); }
    if (L + t2 > cur) seg(cur, L + t2, wallFill);
    for (const o of ops) {
      const os = S.sel?.type === 'opening' && S.sel.id === o.id, col = os ? '#ff7a2f' : '#9cc8ff';
      const P = (t, d) => ts({ x: w.a.x + ux * t + nx * d, y: w.a.y + uy * t + ny * d });
      ctx.strokeStyle = col; ctx.lineWidth = os ? 2.5 : 1.3;
      if (o.kind === 'window') {
        seg(o.t - o.w / 2, o.t + o.w / 2, os ? 'rgba(255,122,47,.25)' : 'rgba(156,200,255,.18)');
        for (const d of [-t2, 0, t2]) { const p0 = P(o.t - o.w / 2, d), p1 = P(o.t + o.w / 2, d); ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); }
        { const n = o.panes || (o.w > 1 ? 2 : 1); for (let i = 1; i < n; i++) { const x = o.t - o.w / 2 + o.w * i / n, p0 = P(x, -t2), p1 = P(x, t2); ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); } }
        if (o.blind !== 'none') { const p0 = P(o.t - o.w / 2, (t2 + .05) * insideSign(h, w, o)), p1 = P(o.t + o.w / 2, (t2 + .05) * insideSign(h, w, o));
          ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); ctx.setLineDash([]); }
      } else if (o.kind === 'door') {
        const hingeT = o.hinge === 'L' ? o.t - o.w / 2 : o.t + o.w / 2, other = o.hinge === 'L' ? o.t + o.w / 2 : o.t - o.w / 2, sd = o.swing;
        const hp = P(hingeT, 0), tip = P(hingeT, sd * o.w), op = P(other, 0);
        ctx.beginPath(); ctx.moveTo(hp.x, hp.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
        if (o.glass) for (const d of [-t2 / 2, t2 / 2]) { const p0 = P(o.t - o.w / 2, d), p1 = P(o.t + o.w / 2, d); ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); }
        const a0 = Math.atan2(tip.y - hp.y, tip.x - hp.x), a1 = Math.atan2(op.y - hp.y, op.x - hp.x);
        let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        ctx.beginPath(); ctx.arc(hp.x, hp.y, o.w * scale, a0, a1, da < 0); ctx.stroke();
        if (o.state?.open > .5) { ctx.fillStyle = '#ff6b5b'; const c = P(o.t, 0); ctx.beginPath(); ctx.arc(c.x, c.y, 4, 0, 7); ctx.fill(); }
      } else if (o.kind === 'garage') {
        ctx.setLineDash([6, 4]); const p0 = P(o.t - o.w / 2, 0), p1 = P(o.t + o.w / 2, 0); ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); ctx.setLineDash([]);
      } else if (os) { seg(o.t - o.w / 2, o.t + o.w / 2, 'rgba(255,122,47,.25)'); }
    }
    if (sel) for (const q of [w.a, w.b]) { const s = ts(q); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#ff7a2f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s.x, s.y, 7, 0, 7); ctx.fill(); ctx.stroke(); }
  }

  function drawTrack(it, sel) {
    const pts = it.pts || []; if (pts.length < 1) return;
    ctx.strokeStyle = sel ? '#ff7a2f' : '#ffc061'; ctx.lineWidth = sel ? 4 : 3; ctx.lineCap = 'round'; ctx.beginPath();
    pts.forEach((p, i) => { const s1 = ts(p); i ? ctx.lineTo(s1.x, s1.y) : ctx.moveTo(s1.x, s1.y); }); ctx.stroke();
    for (const p of it.panels || []) { const sel2 = S.panelSel === p.id, pos = p.pos || 0, parts = curtainParts(home(), it, p), col = hexA(p.color || '#d8cfc0', .95);
      const seg = (s0, s1, c2, lw) => { ctx.strokeStyle = c2; ctx.lineWidth = lw; ctx.beginPath(); for (let k = 0; k <= 8; k++) { const a = ts(trackAt(pts, s0 + (s1 - s0) * k / 8)); k ? ctx.lineTo(a.x, a.y) : ctx.moveTo(a.x, a.y); } ctx.stroke(); };
      for (const q of parts) seg(q.anchor, q.anchor + q.dir * q.closed, sel2 ? 'rgba(255,122,47,.45)' : 'rgba(255,255,255,.18)', 10);
      for (const q of parts) seg(q.anchor, q.anchor + q.dir * (q.open + (q.closed - q.open) * pos), col, 7); }
    ctx.lineCap = 'butt';
  }
  function drawItem(it, sel, alpha = 1) {
    if (it.type === 'skena') return drawTrack(it, sel);
    if (ITEMS[it.type].zb) { if (alpha < 1) ui.zbNode?.(ctx, it, ts(it), false, alpha); return; }   // smarta prylar ritas ovanpå allt i ui.overlay
    const c = ITEMS[it.type], s = ts(it);
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(it.rot * Math.PI / 180); ctx.globalAlpha = alpha;
    const w = it.w * scale, d = it.d * scale;
    if (c.dev === 'light' && it.state?.on) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, scale * 1.6); g.addColorStop(0, `rgba(255,190,100,${.45 * it.state.bri + .1})`); g.addColorStop(1, 'rgba(255,190,100,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, scale * 1.6, 0, 7); ctx.fill();
    }
    if ((c.ceil || c.dev === 'light') && it.type !== 'innertak') {
      ctx.fillStyle = it.state?.on ? '#ffc061' : 'rgba(0,0,0,.25)'; ctx.strokeStyle = '#ffc061'; ctx.lineWidth = 1.6;
      if (it.type === 'ledlist') { ctx.fillRect(-w / 2, -3, w, 6); ctx.strokeRect(-w / 2, -3, w, 6); }
      else { const r = Math.max(6, Math.min(w, d) / 2.5); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-r * .7, -r * .7); ctx.lineTo(r * .7, r * .7); ctx.moveTo(r * .7, -r * .7); ctx.lineTo(-r * .7, r * .7); ctx.stroke(); }
    } else {
      ctx.fillStyle = hexA(it.color, it.type === 'matta' || it.type === 'altan' || it.type === 'gang' ? .55 : .9);
      ctx.strokeStyle = 'rgba(200,225,255,.75)'; ctx.lineWidth = 1;
      const fsh = footShape(it);
      if (fsh?.parts) { for (const q of fsh.parts) { ctx.fillStyle = q.tak ? 'rgba(255,122,47,.13)' : q.ikea ? 'rgba(127,178,255,.35)' : hexA(it.color || '#f2f2f0', .7); if (q.tak) ctx.setLineDash([6, 4]); roundRect((q.x - q.w / 2) * scale, (q.z - q.d / 2) * scale, q.w * scale, q.d * scale, 2); ctx.fill(); ctx.stroke(); ctx.setLineDash([]); } }
      else if (fsh?.round) { ctx.beginPath(); ctx.ellipse(0, 0, w / 2, d / 2, 0, 0, 7); ctx.fill(); ctx.stroke(); }
      else if (fsh?.oval) { const r = Math.min(w, d) / 2; roundRect(-w / 2, -d / 2, w, d, r); ctx.fill(); ctx.stroke(); }
      else { roundRect(-w / 2, -d / 2, w, d, Math.min(4, w / 4, d / 4)); ctx.fill(); ctx.stroke(); }
      if (fsh?.extra) { const e = fsh.extra; roundRect((e.x - e.w / 2) * scale, (e.z - e.d / 2) * scale, e.w * scale, e.d * scale, 3); ctx.fill(); ctx.stroke(); }
      // fronten
      if (it.d > .05 && !['matta', 'altan', 'gang', 'pool', 'trad', 'buske', 'vaxt'].includes(it.type)) {
        ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-w / 2 + 2, d / 2 - 2); ctx.lineTo(w / 2 - 2, d / 2 - 2); ctx.stroke(); }
      if (it.type === 'sang' || it.type === 'sang90') { ctx.fillStyle = hexA(it.color2 || '#fff', .95); ctx.fillRect(-w / 2 + 2, -d / 2 + d * .3, w - 4, d * .68);
        ctx.fillStyle = '#fff'; const n = it.w > 1.2 ? 2 : 1; for (let i = 0; i < n; i++) ctx.fillRect(-w / 2 + 4 + i * (w - 8) / n + 2, -d / 2 + 4, (w - 8) / n - 4, d * .16); }
      const fs = Math.min(w, d) * .6;
      if (fs > 11 && !fsh?.parts) { ctx.font = `${Math.min(fs, 26)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.rotate(-it.rot * Math.PI / 180);
        ctx.globalAlpha = alpha * .9; ctx.fillText(c.icon, 0, 1); ctx.textBaseline = 'alphabetic'; }
    }
    ctx.restore();
    if (sel && it.type !== 'skena') { ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(it.rot * Math.PI / 180); ctx.strokeStyle = '#ff7a2f'; ctx.lineWidth = 2; ctx.setLineDash([5, 3]);
      ctx.strokeRect(-Math.max(w, 10) / 2 - 3, -Math.max(d, 10) / 2 - 3, Math.max(w, 10) + 6, Math.max(d, 10) + 6); ctx.setLineDash([]);
      const hy = -Math.max(d, 10) / 2 - 26; ctx.beginPath(); ctx.moveTo(0, -Math.max(d, 10) / 2 - 3); ctx.lineTo(0, hy + 9); ctx.stroke();   // vridhandtag
      ctx.fillStyle = '#ff7a2f'; ctx.beginPath(); ctx.arc(0, hy, 9, 0, 7); ctx.fill(); ctx.rotate(-it.rot * Math.PI / 180); ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const hp = { x: -Math.sin(-it.rot * Math.PI / 180) * hy, y: Math.cos(-it.rot * Math.PI / 180) * hy }; ctx.fillText('⟳', hp.x, hp.y + 1); ctx.textBaseline = 'alphabetic'; ctx.restore(); }
  }
  // ---------- hjälplinjer när man drar en möbel: linjera med andra möbler + avstånd till väggar och möbler ----------
  let guides = null;
  const ext = it => { const r = it.rot * Math.PI / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r)); return { ex: c * it.w / 2 + s * it.d / 2, ey: s * it.w / 2 + c * it.d / 2 }; };
  const solid = (o, it) => o !== it && o.type !== 'skena' && !ITEMS[o.type].ceil && !ITEMS[o.type].area && !['matta', 'altan', 'gang', 'pool', 'uteyta'].includes(o.type)
    && !(o.grp && o.grp === it.id) && !(it.grp && (o.id === it.grp || o.grp === it.grp)) && (o.elev || 0) < 1.2;
  function alignSnap(h, it, q) {
    const T = .06, E = ext(it), lines = []; let bx = null, by = null;
    for (const o of h.items) { if (!solid(o, it)) continue; const F = ext(o);
      for (const [a, b] of [[q.x, o.x], [q.x - E.ex, o.x - F.ex], [q.x + E.ex, o.x + F.ex], [q.x - E.ex, o.x + F.ex], [q.x + E.ex, o.x - F.ex]]) { const d = b - a; if (Math.abs(d) < T && (!bx || Math.abs(d) < Math.abs(bx.d))) bx = { d, x: b, o }; }
      for (const [a, b] of [[q.y, o.y], [q.y - E.ey, o.y - F.ey], [q.y + E.ey, o.y + F.ey], [q.y - E.ey, o.y + F.ey], [q.y + E.ey, o.y - F.ey]]) { const d = b - a; if (Math.abs(d) < T && (!by || Math.abs(d) < Math.abs(by.d))) by = { d, y: b, o }; } }
    if (bx) { q.x += bx.d; lines.push({ x: bx.x, a: Math.min(q.y - E.ey, bx.o.y - ext(bx.o).ey), b: Math.max(q.y + E.ey, bx.o.y + ext(bx.o).ey) }); }
    if (by) { q.y += by.d; lines.push({ y: by.y, a: Math.min(q.x - E.ex, by.o.x - ext(by.o).ex), b: Math.max(q.x + E.ex, by.o.x + ext(by.o).ex) }); }
    return lines;
  }
  function measure(h, it) {
    const E = ext(it), dims = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ox = it.x + dx * E.ex, oy = it.y + dy * E.ey; let best = 6, hit = null;
      for (const w of h.walls) { const sx = w.b.x - w.a.x, sy = w.b.y - w.a.y, den = dx * sy - dy * sx; if (Math.abs(den) < 1e-9) continue;
        const t = ((w.a.x - ox) * sy - (w.a.y - oy) * sx) / den, u = ((w.a.x - ox) * dy - (w.a.y - oy) * dx) / den;
        if (u < 0 || u > 1) continue; const L = Math.hypot(sx, sy), tt = t - (w.t || .1) / 2 / Math.max(Math.abs(den) / L, .25);
        if (t > -.02 && tt < best) { best = Math.max(0, tt); hit = 'vägg'; } }
      for (const o of h.items) { if (!solid(o, it)) continue; const F = ext(o);
        const along = dx ? Math.abs(oy - o.y) < F.ey + E.ey * .6 : Math.abs(ox - o.x) < F.ex + E.ex * .6; if (!along) continue;
        const tt = dx > 0 ? o.x - F.ex - ox : dx < 0 ? ox - (o.x + F.ex) : dy > 0 ? o.y - F.ey - oy : oy - (o.y + F.ey);
        if (tt > -.01 && tt < best) { best = Math.max(0, tt); hit = 'möbel'; } }
      if (hit && best > .01) dims.push({ ox, oy, dx, dy, d: best, hit }); }
    return dims;
  }
  function drawGuides() {
    ctx.save(); ctx.lineWidth = 1.5;
    for (const l of guides.lines) { ctx.strokeStyle = '#ff7a2f'; ctx.setLineDash([6, 4]); ctx.beginPath();
      if (l.x !== undefined) { const a = ts({ x: l.x, y: l.a - .3 }), b = ts({ x: l.x, y: l.b + .3 }); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
      else { const a = ts({ x: l.a - .3, y: l.y }), b = ts({ x: l.b + .3, y: l.y }); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); } ctx.stroke(); }
    ctx.setLineDash([]);
    for (const g of guides.dims) { const a = ts({ x: g.ox, y: g.oy }), b = ts({ x: g.ox + g.dx * g.d, y: g.oy + g.dy * g.d }), tight = g.d < .6, col = tight ? '#ffb02e' : '#cfe3ff';
      ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      const px = -g.dy * 5, py = g.dx * 5; for (const p of [a, b]) { ctx.moveTo(p.x - px, p.y - py); ctx.lineTo(p.x + px, p.y + py); } ctx.stroke();
      const t = `${tight ? '⚠ ' : ''}${Math.round(g.d * 100)} cm`, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      ctx.font = 'bold 12px system-ui'; const tw2 = ctx.measureText(t).width + 10; ctx.fillStyle = tight ? 'rgba(60,35,0,.92)' : 'rgba(10,25,45,.9)';
      roundRect(mx - tw2 / 2, my - 10, tw2, 20, 6); ctx.fill(); ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, mx, my + 1); ctx.textBaseline = 'alphabetic'; }
    ctx.restore();
  }
  function drawGhost() {
    const h = home();
    if (ghost.item) drawItem(ghost.item, false, .55);
    if (ghost.opening) { const { wall, t, w } = ghost.opening; const L = wallLen(wall), ux = (wall.b.x - wall.a.x) / L, uy = (wall.b.y - wall.a.y) / L;
      const p0 = ts({ x: wall.a.x + ux * (t - w / 2), y: wall.a.y + uy * (t - w / 2) }), p1 = ts({ x: wall.a.x + ux * (t + w / 2), y: wall.a.y + uy * (t + w / 2) });
      ctx.strokeStyle = '#ff7a2f'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); }
  }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  // ---------- mus ----------
  const pos = e => { const r = canvas.getBoundingClientRect(); return { sx: e.clientX - r.left, sy: e.clientY - r.top }; };
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId); free = e.altKey || S.snap === false;
    const { sx, sy } = pos(e), p = tw(sx, sy), h = home();
    if (e.button === 1 || e.button === 2) { drag = { pan: true, sx, sy, ox, oy }; return; }
    if (S.placing) { place(p, e.shiftKey); return; }
    if (S.tool === 'room') { const q = snap(p); rect = { a: q, b: q }; return; }
    if (S.tool === 'track') { const q = trackSnap(p);
      if (!track) { commit(); track = makeItem(h, 'skena', q.x, q.y, 0, { pts: [q], panels: [] }); }
      else { const last = track.pts[track.pts.length - 1]; if (Math.hypot(q.x - last.x, q.y - last.y) < .05) { finishTrack(); return; } track.pts.push(q); }
      emit('full', 'drag'); return; }
    if (S.tool === 'wall' || S.tool === 'divider') {
      const q = chain ? ortho(chain[chain.length - 1], snap(p)) : snap(p);
      if (!chain) { chain = [q]; draw(); return; }
      const last = chain[chain.length - 1];
      if (Math.hypot(q.x - last.x, q.y - last.y) < .05) { chain = null; draw(); return; }
      commit(); addWall(h, last, q, S.tool === 'divider' ? { t: .02, virtual: true } : {}); splitWalls(h); touchRooms(h, [[last, q]]); rebuildRooms(h); chain.push(q);
      if (Math.hypot(q.x - chain[0].x, q.y - chain[0].y) < .01) chain = null;
      emit('full'); return;
    }
    if (S.tool === 'bild') { bgDown(p, sx, sy); return; }
    // välj
    const rot = hitRotHandle(p); if (rot) { commit(); drag = { rot }; return; }
    const hp = hitPanel(p); if (hp) { commit(); S.sel = { type: 'item', id: hp.it.id }; S.panelSel = hp.p.id; emit('sel'); drag = { panel: hp }; return; }
    const rh = hitRoomHandle(p);
    if (rh) { commit(); if (!rh.room.outdoor) rh.room.custom = true; if (rh.mid) { rh.room.pts.splice(rh.i + 1, 0, { ...rh.pt }); rh.i++; } S.selPt = { room: rh.room.id, i: rh.i }; drag = { rpt: rh }; emit('full', 'drag'); ui.ptSel?.(); return; }
    const hd = hitHandle(p); if (hd) { commit(); const w = h.walls.find(w => w.id === S.sel.id); drag = { end: hd, wallE: w, rooms: roomRefs(h, hd) }; return; }
    const it = hitItem(p);
    if (it) { commit(); select({ type: 'item', id: it.id }); drag = { item: it, dx: p.x - it.x, dy: p.y - it.y, moved: false }; return; }
    const o = hitOpening(p); if (o) { commit(); select({ type: 'opening', id: o.id }); drag = { opening: o }; return; }
    const w = hitWall(p); if (w) { commit(); select({ type: 'wall', id: w.id }); drag = wallDrag(h, w, p); return; }
    const r = hitRoom(p);
    if (r && r.outdoor && S.sel?.type === 'room' && S.sel.id === r.id) { commit(); drag = { room: r, start: p, pts: r.pts.map(q => ({ ...q })) }; return; }
    select(r ? { type: 'room', id: r.id } : null);
    drag = { pan: true, sx, sy, ox, oy };
  });
  canvas.addEventListener('pointermove', e => {
    const { sx, sy } = pos(e), p = tw(sx, sy), h = home(); mouse = p; free = e.altKey || S.snap === false;
    if (drag?.pan) { ox = drag.ox + sx - drag.sx; oy = drag.oy + sy - drag.sy; draw(); ui.onPan?.(); return; }
    if (rect) { rect.b = snap(p); draw(); return; }
    if (drag?.rot) { const it = drag.rot, a = Math.atan2(p.x - it.x, -(p.y - it.y)) * 180 / Math.PI, stp = free ? 1 : 15;
      it.rot = ((Math.round(a / stp) * stp) % 360 + 360) % 360; emit('item', it.id); ui.rotated?.(it); return; }
    if (drag?.panel && drag.panel.p.split && drag.panel.p.cstyle !== 'vanster' && drag.panel.p.cstyle !== 'hoger') { const d = drag.panel, sp = trackProj(d.it.pts, p).s; let off = d.off0 + (sp - d.s0) * d.sx; off = free ? off : Math.round(off / .01) * .01;
      d.p[d.sx < 0 ? 'offL' : 'offR'] = Math.round(off * 1000) / 1000; drag.moved = true; emit('full', 'drag'); return; }
    if (drag?.panel) { const { it, p: pn, ds } = drag.panel, L = trackLen(it.pts); let s = trackProj(it.pts, p).s - ds;
      s = Math.max(pn.w / 2, Math.min(L - pn.w / 2, s)); if (!free) s = Math.round(s / .05) * .05;
      if (pn.window && Math.abs(s - panelS(h, it, pn)) > .03) { pn.window = null; window.toast?.('🧵 Gardinen är lossad från fönstret – placera den fritt'); }
      if (!pn.window) pn.s = Math.round(s * 1000) / 1000; drag.moved = true; emit('full', 'drag'); return; }
    if (drag?.item) {
      const it = drag.item; const st = free ? .001 : .05; let q = { x: Math.round((p.x - drag.dx) / st) * st, y: Math.round((p.y - drag.dy) / st) * st };
      if (ITEMS[it.type].snap && !e.altKey) { const sw = snapToWall(h, it, q); if (sw) { q = sw; it.rot = sw.rot; } }
      if (it.type === 'skena') { const dx = q.x - it.x, dy = q.y - it.y; it.pts = it.pts.map(pt => ({ x: Math.round((pt.x + dx) * 1000) / 1000, y: Math.round((pt.y + dy) * 1000) / 1000 })); it.x = q.x; it.y = q.y; drag.moved = true; emit('full', 'drag'); return; }
      const lines = free || (ITEMS[it.type].snap && !e.altKey && snapToWall(h, it, q)) ? [] : alignSnap(h, it, q);
      it.x = Math.round(q.x * 1000) / 1000; it.y = Math.round(q.y * 1000) / 1000; guides = { lines, dims: measure(h, it) }; drag.moved = true; emit('item', it.id); return;
    }
    if (drag?.opening) { const o = drag.opening, w = h.walls.find(w => w.id === o.wall); const pr = proj(p, w.a, w.b);
      o.t = Math.round(Math.min(Math.max(pr.t, o.w / 2), pr.L - o.w / 2) / (free ? .001 : .05)) * (free ? .001 : .05); emit('full', 'drag'); return; }
    if (drag?.wall) { moveWall(drag, p, e.altKey, free); emit('full', 'drag'); return; }
    if (drag?.end) { const w = drag.wallE, key = (w.a.x === drag.end.x && w.a.y === drag.end.y) ? 'a' : 'b', prevEnd = { ...w[key] };
      w[key] = { x: NaN, y: NaN }; drag.rooms.forEach(([r, i]) => r.pts[i] = { x: NaN, y: NaN }); const q = snap(p, .05); w[key] = { x: q.x, y: q.y }; drag.end = w[key];
      drag.rooms.forEach(([r, i]) => r.pts[i] = { x: q.x, y: q.y }); curHome = h; keepOpenings(w, key, prevEnd); emit('full', 'drag'); return; }
    if (drag?.rpt) { const pts = drag.rpt.room.pts; pts[drag.rpt.i] = { x: NaN, y: NaN }; const q = snap(p, .05); pts[drag.rpt.i] = { x: q.x, y: q.y }; emit('full', 'drag'); return; }
    if (drag?.room) { const dx = Math.round((p.x - drag.start.x) / .05) * .05, dy = Math.round((p.y - drag.start.y) / .05) * .05;
      drag.room.pts = drag.pts.map(q => ({ x: Math.round((q.x + dx) * 1000) / 1000, y: Math.round((q.y + dy) * 1000) / 1000 })); emit('full', 'drag'); return; }
    if (drag?.bg) { h.bg.x = drag.bx + p.x - drag.p.x; h.bg.y = drag.by + p.y - drag.p.y; draw(); return; }
    // spöke vid placering
    if (S.placing) updateGhost(p, e.altKey);
    canvas.style.cursor = S.placing || S.tool !== 'select' ? 'crosshair' : hitRotHandle(p) || hitPanel(p) ? 'grab' : (hitRoomHandle(p) || hitHandle(p) || hitItem(p) || hitOpening(p) || hitWall(p)) ? 'move' : 'default';
    if (chain || S.tool === 'wall' || S.tool === 'divider' || S.tool === 'track' || calib) draw();
  });
  canvas.addEventListener('pointerup', () => {
    const h = home(); if (guides) { guides = null; requestAnimationFrame(draw); }
    if (rect) { const x0 = Math.min(rect.a.x, rect.b.x), y0 = Math.min(rect.a.y, rect.b.y), w = Math.abs(rect.b.x - rect.a.x), d = Math.abs(rect.b.y - rect.a.y);
      rect = null;
      if (w >= .5 && d >= .5) { commit(); const r = addRoom(h, x0, y0, w, d, 'Rum ' + (h.rooms.length + 1)); splitWalls(h); rebuildRooms(h); S.sel = h.rooms.some(x => x.id === r.id) ? { type: 'room', id: r.id } : null; emit('full'); ui.toolDone?.(); }
      else draw(); return; }
    if (drag && (drag.wall || drag.end)) { const w = drag.wall || drag.wallE; if (w) touchRooms(h, [[w.a, w.b], ...(drag.ends ? [[drag.ends[0].P, drag.ends[1].P]] : [])]); splitWalls(h); rebuildRooms(h); const r = S.sel; if (r?.type === 'room' && !h.rooms.some(x => x.id === r.id)) S.sel = null; }
    if (drag && !drag.pan && !drag.bg) emit('full');
    if (drag?.bg) emit('full');
    drag = null;
  });
  canvas.addEventListener('dblclick', e => { if (track) { finishTrack(); return; } if (chain) { chain = null; draw(); return; }
    const { sx, sy } = pos(e), rh = hitRoomHandle(tw(sx, sy));
    if (rh && !rh.mid && rh.room.pts.length > 3) { commit(); rh.room.pts.splice(rh.i, 1); emit('full'); } });
  // Skenan läggs en bit ut från väggen (i taket); i hörn där två väggar möts hamnar punkten i skärningen
  function trackSnap(p) {
    const h = home(), gap = .12, lines = [];
    for (const w of h.walls) { if (w.virtual) continue; const pr = proj(p, w.a, w.b); if (pr.t < -.4 || pr.t > pr.L + .4 || Math.abs(pr.d) > .7) continue;
      const sg = Math.sign(pr.d) || 1, off = w.t / 2 + gap, nx = -pr.uy * sg, ny = pr.ux * sg;
      lines.push({ P: { x: w.a.x + nx * off, y: w.a.y + ny * off }, u: { x: pr.ux, y: pr.uy }, d: Math.abs(pr.d) }); }
    lines.sort((a, b) => a.d - b.d);
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) { const A = lines[i], Bl = lines[j], cr = A.u.x * Bl.u.y - A.u.y * Bl.u.x; if (Math.abs(cr) < .3) continue;
      const t = ((Bl.P.x - A.P.x) * Bl.u.y - (Bl.P.y - A.P.y) * Bl.u.x) / cr, X = { x: A.P.x + A.u.x * t, y: A.P.y + A.u.y * t };
      if (Math.hypot(X.x - p.x, X.y - p.y) < .6) return { x: Math.round(X.x * 1000) / 1000, y: Math.round(X.y * 1000) / 1000, snapped: true }; }
    if (lines.length) { const L = lines[0], t = (p.x - L.P.x) * L.u.x + (p.y - L.P.y) * L.u.y; return { x: Math.round((L.P.x + L.u.x * t) * 1000) / 1000, y: Math.round((L.P.y + L.u.y * t) * 1000) / 1000, snapped: true }; }
    return snap(p);
  }
  function finishTrack() { const h = home(), t = track; track = null;
    if (t && (t.pts || []).length < 2) h.items = h.items.filter(i => i !== t);
    else if (t) { S.sel = { type: 'item', id: t.id }; ui.trackDone?.(t); }
    S.tool = 'select'; emit('full'); ui.toolDone?.(); }
  function hitPanel(p) {
    const h = home();
    for (const it of h.items) { if (it.type !== 'skena' || (it.pts || []).length < 2) continue; const pr = trackProj(it.pts, p); if (pr.d > Math.max(.15, 10 / scale)) continue;
      for (const pn of it.panels || []) { const s = panelS(h, it, pn), ends = curtainParts(h, it, pn).flatMap(q => [q.anchor, q.anchor + q.dir * q.closed]), lo = Math.min(...ends), hi = Math.max(...ends);
        if (pr.s > lo && pr.s < hi) { const sx = pr.s < s ? -1 : 1; return { it, p: pn, ds: pr.s - s, sx, s0: pr.s, off0: sx < 0 ? (pn.offL || 0) : (pn.offR || 0) }; } } }
    return null;
  }
  function hitRotHandle(p) {
    const it = S.sel?.type === 'item' && home().items.find(i => i.id === S.sel.id); if (!it || S.tool !== 'select' || it.type === 'skena') return null;
    const hy = Math.max(it.d * scale, 10) / 2 + 26, a = it.rot * Math.PI / 180, hx = it.x + Math.sin(a) * hy / scale, hyw = it.y - Math.cos(a) * hy / scale;
    return Math.hypot(p.x - hx, p.y - hyw) < 12 / scale ? it : null;
  }
  function hitRoomHandle(p) {
    const r = S.sel?.type === 'room' && home().rooms.find(r => r.id === S.sel.id); if (!r || S.tool !== 'select') return null;
    const R = 10 / scale;
    for (let i = 0; i < r.pts.length; i++) { const q = r.pts[i]; if (Math.hypot(q.x - p.x, q.y - p.y) < R) return { room: r, i }; }
    for (let i = 0; i < r.pts.length; i++) { const q = r.pts[i], q2 = r.pts[(i + 1) % r.pts.length], m = { x: (q.x + q2.x) / 2, y: (q.y + q2.y) / 2 };
      if (Math.hypot(m.x - p.x, m.y - p.y) < R) return { room: r, i, mid: true, pt: m }; }
    return null;
  }
  canvas.addEventListener('wheel', e => {
    e.preventDefault(); const { sx, sy } = pos(e), p = tw(sx, sy);
    scale = Math.min(300, Math.max(8, scale * Math.exp(-e.deltaY * .0015))); ox = sx - p.x * scale; oy = sy - p.y * scale; draw();
  }, { passive: false });

  function select(sel) { S.sel = sel; emit('sel'); }

  function updateGhost(p, alt) {
    const h = home(), pl = S.placing;
    if (pl.kind === 'item') {
      const c = ITEMS[pl.key], ex = pl.extra || {}, it = { type: pl.key, x: p.x, y: p.y, rot: pl.rot || 0, w: ex.w || c.w, d: ex.d || c.d, h: ex.h || c.h, elev: c.elev || 0, color: c.color, color2: c.color2, state: c.dev ? { on: true, bri: .8 } : null, o: ex.o, m: ex.m };
      if (c.snap && !alt) { const sw = snapToWall(h, it, p); if (sw) Object.assign(it, sw); }
      ghost = { item: it };
    } else { const f = findWall(h, p, .5), c = OPENINGS[pl.key];
      ghost = f ? { opening: { wall: f.wall, t: Math.min(Math.max(f.t, c.w / 2), wallLen(f.wall) - c.w / 2), w: c.w } } : null; }
    draw();
  }
  function place(p, keep) {
    const h = home(), pl = S.placing; updateGhost(p, false);
    if (pl.kind === 'item' && pl.key === 'uteyta') { commit(); const x = Math.round(p.x * 10) / 10 - 2, y = Math.round(p.y * 10) / 10 - 1.5;
      const r = { id: Math.random().toString(36).slice(2, 10), name: 'Uteplats', pts: [{ x, y }, { x: x + 4, y }, { x: x + 4, y: y + 3 }, { x, y: y + 3 }], floor: '#8a6440', style: 'tra', outdoor: true };
      h.rooms.push(r); S.sel = { type: 'room', id: r.id }; }
    else if (pl.kind === 'item' && ghost?.item) { commit(); const g = ghost.item; const it = makeItem(h, pl.key, Math.round(g.x * 100) / 100, Math.round(g.y * 100) / 100, g.rot, pl.extra ? JSON.parse(JSON.stringify(pl.extra)) : {});
      if (it.state) it.state.on = true; S.sel = { type: 'item', id: it.id }; }
    else if (pl.kind === 'opening' && ghost?.opening) { commit(); const o = makeOpening(h, pl.key, ghost.opening.wall, Math.round(ghost.opening.t * 20) / 20); S.sel = { type: 'opening', id: o.id }; }
    else { ui.toast?.('Klicka på en vägg'); return; }
    if (!keep) { S.placing = null; ghost = null; }
    emit('full'); ui.toolDone?.();
  }

  // ---------- bakgrundsbild ----------
  function bgDown(p) {
    const h = home(); if (!h.bg) return;
    if (calib) {
      if (!calib.p1) { calib.p1 = p; draw(); return; }
      const d = Math.hypot(p.x - calib.p1.x, p.y - calib.p1.y);
      const real = parseFloat((prompt('Hur långt är det mellan punkterna i verkligheten? (meter)', d.toFixed(2)) || '').replace(',', '.'));
      if (real > 0 && d > 0) { commit(); const k = real / d, p1 = calib.p1;
        h.bg.x = p1.x - (p1.x - h.bg.x) * k; h.bg.y = p1.y - (p1.y - h.bg.y) * k; h.bg.mpp *= k; ui.toast?.('Bilden har rätt skala nu ✔'); }
      calib = null; emit('full'); return;
    }
    commit(); drag = { bg: true, p, bx: h.bg.x, by: h.bg.y };
  }

  return {
    draw, resize, fit, ts, tw,
    cancel() { if (track) finishTrack(); chain = null; rect = null; ghost = null; calib = null; draw(); },
    calibrate() { calib = {}; draw(); },
    // Flytta en vägg rakt ut/in en sträcka (grannar i hörnen följer med), räkna om rummen
    moveWallBy(w, dist) { const h = home(), d = wallDrag(h, w, { x: 0, y: 0 }); moveWall(d, { x: d.n.x * dist, y: d.n.y * dist }, false, true);
      touchRooms(h, [[w.a, w.b], [d.ends[0].P, d.ends[1].P]]); splitWalls(h); rebuildRooms(h); },
    zoom(f) { const W = canvas.clientWidth / 2, H = canvas.clientHeight / 2, p = tw(W, H); scale = Math.min(300, Math.max(8, scale * f)); ox = W - p.x * scale; oy = H - p.y * scale; draw(); },
  };
}

// en punkt mitt inne i rummet (fungerar även för L-formade ytor)
function labelPoint(h, r) {
  const c = centroid(r.pts); if (inPoly(c, r.pts) && !h.rooms.some(o => o !== r && inPoly(c, o.pts))) return c;
  const xs = r.pts.map(p => p.x), ys = r.pts.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  let best = c, bd = -1;
  for (let i = 1; i < 20; i++) for (let j = 1; j < 20; j++) { const p = { x: x0 + (x1 - x0) * i / 20, y: y0 + (y1 - y0) * j / 20 };
    if (!inPoly(p, r.pts) || h.rooms.some(o => o !== r && inPoly(p, o.pts))) continue;
    let d = Infinity; for (let k = 0; k < r.pts.length; k++) { const a = r.pts[k], b = r.pts[(k + 1) % r.pts.length], pr = proj(p, a, b);
      const t = Math.max(0, Math.min(pr.L, pr.t)); d = Math.min(d, Math.hypot(p.x - (a.x + pr.ux * t), p.y - (a.y + pr.uy * t))); }
    if (d > bd) { bd = d; best = p; } }
  return best;
}

// Rumshörn som ligger på en viss punkt
function roomRefs(h, pt) { const out = []; for (const r of h.rooms) r.pts.forEach((q, i) => { if (Math.abs(q.x - pt.x) < 1e-3 && Math.abs(q.y - pt.y) < 1e-3) out.push([r, i]); }); return out; }
// Förbered att flytta en vägg: kom ihåg grannar i hörnen
function wallDrag(h, w, p) {
  const L = wallLen(w), n = { x: -(w.b.y - w.a.y) / L, y: (w.b.x - w.a.x) / L }, ends = [];
  for (const k of ['a', 'b']) { const P = { ...w[k] }, nbs = [];
    for (const o of h.walls) { if (o === w) continue; for (const ok of ['a', 'b']) { const q = o[ok]; if (Math.abs(q.x - P.x) > 1e-3 || Math.abs(q.y - P.y) > 1e-3) continue;
      const other = o[ok === 'a' ? 'b' : 'a'], ol = Math.hypot(other.x - P.x, other.y - P.y) || 1, u = { x: (other.x - P.x) / ol, y: (other.y - P.y) / ol };
      nbs.push({ o, ok, u, dot: u.x * n.x + u.y * n.y }); } }
    ends.push({ k, P, nbs, rooms: roomRefs(h, P) }); }
  // väggar som slutar mot väggens sida (T-korsning som inte är exakt i en punkt) ska också följa med
  const touch = [];
  for (const o of h.walls) { if (o === w) continue; for (const ok of ['a', 'b']) { const q = o[ok], pr = proj(q, w.a, w.b);
    if (pr.t <= .05 || pr.t >= L - .05 || Math.abs(pr.d) > w.t / 2 + .08) continue;
    if (ends.some(e => e.nbs.some(nb => nb.o === o && nb.ok === ok))) continue;
    const other = o[ok === 'a' ? 'b' : 'a'], ol = Math.hypot(other.x - q.x, other.y - q.y) || 1, u = { x: (other.x - q.x) / ol, y: (other.y - q.y) / ol };
    touch.push({ o, ok, Q: { ...q }, u, dot: u.x * n.x + u.y * n.y, rooms: roomRefs(h, q) }); } }
  return { wall: w, start: p, n, ends, touch };
}
// När en väggs startpunkt (a) flyttas längs väggen ska fönster/dörrar stå kvar där de är (deras läge mäts från a)
let curHome = null;
function keepOpenings(w, key, prev) { if (key !== 'a' || !curHome) return; const L = wallLen(w); if (L < .01) return;
  const shift = ((prev.x - w.a.x) * (w.b.x - w.a.x) + (prev.y - w.a.y) * (w.b.y - w.a.y)) / L;
  if (Math.abs(shift) > 1e-4) curHome.openings.forEach(o => { if (o.wall === w.id) o.t = Math.round((o.t + shift) * 1000) / 1000; }); }
function moveWall(d, p, any, free) {
  curHome = home();
  const st = free ? .001 : .05;
  const w = d.wall, dx = p.x - d.start.x, dy = p.y - d.start.y;
  let mx, my; if (any) { mx = Math.round(dx / st) * st; my = Math.round(dy / st) * st; }
  else { const dist = Math.round((dx * d.n.x + dy * d.n.y) / st) * st; mx = d.n.x * dist; my = d.n.y * dist; }
  const r3 = v => Math.round(v * 1000) / 1000;
  for (const e of d.ends) {
    const np = { x: r3(e.P.x + mx), y: r3(e.P.y + my) }; w[e.k] = np;
    e.rooms.forEach(([r, i]) => r.pts[i] = np);
    for (const nb of e.nbs) { const along = mx * d.n.x + my * d.n.y;
      if (any || Math.abs(nb.dot) < .35) { nb.o[nb.ok] = { ...e.P }; continue; }   // rak fortsättning: rörs inte
      const s = along / nb.dot, prev = nb.o[nb.ok]; nb.o[nb.ok] = { x: r3(e.P.x + nb.u.x * s), y: r3(e.P.y + nb.u.y * s) }; keepOpenings(nb.o, nb.ok, prev); }
  }
  for (const tc of d.touch || []) { const along = mx * d.n.x + my * d.n.y;
    if (any || Math.abs(tc.dot) < .35) { tc.o[tc.ok] = { ...tc.Q }; continue; }
    const s = along / tc.dot, np = { x: r3(tc.Q.x + tc.u.x * s), y: r3(tc.Q.y + tc.u.y * s) }, prev = tc.o[tc.ok]; tc.o[tc.ok] = np; keepOpenings(tc.o, tc.ok, prev); tc.rooms.forEach(([r, i]) => r.pts[i] = np); }
}

export function insideSign(h, w, o) {
  const L = wallLen(w), ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, nx = -uy, ny = ux;
  const c = { x: w.a.x + ux * o.t, y: w.a.y + uy * o.t }, off = w.t / 2 + .3, inside = h.rooms.filter(r => !r.outdoor && !r.hidden);
  const a = inside.some(r => inPoly({ x: c.x + nx * off, y: c.y + ny * off }, r.pts));
  const b = inside.some(r => inPoly({ x: c.x - nx * off, y: c.y - ny * off }, r.pts));
  if (a !== b) return a ? 1 : -1;
  // oklart (inga rum eller rum på båda sidor): sidan mot husets mitt är insidan
  const pts = h.walls.filter(x => !x.virtual).flatMap(x => [x.a, x.b]); if (!pts.length) return 1;
  const m = { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
  return (m.x - c.x) * nx + (m.y - c.y) * ny >= 0 ? 1 : -1;
}
export function hexA(hex, a) { const n = parseInt((hex || '#888888').slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; }
