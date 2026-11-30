// 3D-vyn: bygger huset från datan, animerar lampor/dörrar/gardiner, klick och dra i 3D.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { S, home, emit, commit, snapToWall, findWall, makeItem, makeOpening, wallLen, roomAt, inPoly, proj, levelView, trackAt, panelS, curtainParts } from './store.js?v=1796078977';
import { ITEMS, OPENINGS } from './catalog.js?v=1796078977';
import { lightRGB, power } from './ljus.js?v=1796078977';
import { furnKey, buildF, onTopElev } from './furnbridge.js?v=1796078977';
import { insideSign } from './plan2d.js?v=1796078977';

export function createView(host, api) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;   // skuggorna räknas om bara när något ändras
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
  cam.position.set(20, 18, 24);
  const controls = new OrbitControls(cam, renderer.domElement);
  controls.enableDamping = true; controls.maxPolarAngle = 1.48; controls.minDistance = 2; controls.maxDistance = 90;
  controls.screenSpacePanning = false;

  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x3a3226, 1); scene.add(hemi);
  const amb = new THREE.AmbientLight(0xffffff, .5); scene.add(amb);   // jämnt grundljus så tak och väggar i samma färg ser lika ut
  const sun = new THREE.DirectionalLight(0xffe2c0, 2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  scene.add(sun); scene.add(sun.target);
  const world = new THREE.Group(); scene.add(world);
  // reflektioner bara för möblerna från möbelmotorn (metall, glas, lack ska glänsa)
  const envTex = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(renderer), .04).texture;
  scene.environment = envTex;   // mjukt rumsljus och reflektioner på allt (väggar, golv, möbler)
  // mjuka skuggor i hörn och under möbler (samma som demon)
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType }));
  composer.addPass(new RenderPass(scene, cam));
  const gtao = new GTAOPass(scene, cam, 1, 1); gtao.blendIntensity = .85;
  gtao.updateGtaoMaterial({ radius: .4, distanceExponent: 1.5, thickness: 1, scale: 1.2, samples: 12 });
  // båda sidor av tunna ytor (gardiner, tyg) måste ritas, annars syns saker bakom tyget som mörka fläckar
  if (gtao.normalMaterial) gtao.normalMaterial.side = THREE.DoubleSide;
  composer.addPass(gtao); composer.addPass(new OutputPass());
  const envK = () => S.day ? .5 : .06;
  const setEnv = root => root.traverse(o => { const m = o.material; if (!m) return; for (const x of Array.isArray(m) ? m : [m]) if ('envMapIntensity' in x && !x.userData?.ownEnv) x.envMapIntensity = envK(); });
  let refs = { items: {}, openings: {}, pick: [] };
  let selBox = null, built = false, need = false, lastSig = '', buildCut = 0;

  // ---------- material & texturer ----------
  const mats = new Map();
  function M(color, o = {}) {
    const k = color + JSON.stringify(o); if (mats.has(k)) return mats.get(k);
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: .75, ...o }); mats.set(k, m); return m;
  }
  // ---------- texturer (ritas i kod) ----------
  const texCache = new Map();
  const TEX_SIZE = { grus: 1.5, tra: 1.8, fiskben: .9, klinker: 1.2, grass: 4, kakel: 1, tegel: 1, panel: 1, tapet: .6, betong: 2, matta: 1 };
  function floorTex(style, color) {
    const k = style + color; if (texCache.has(k)) return texCache.get(k);
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
    const base = new THREE.Color(color); g.fillStyle = color; g.fillRect(0, 0, 512, 512);
    const shade = (f) => { const cc = base.clone().multiplyScalar(f); return `rgb(${Math.min(255, cc.r * 255) | 0},${Math.min(255, cc.g * 255) | 0},${Math.min(255, cc.b * 255) | 0})`; };
    let rnd = 1; const R = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
    const grain = (x, y, w, h, vertical) => { for (let j = 0; j < 5; j++) { g.strokeStyle = 'rgba(0,0,0,.05)'; g.beginPath();
      if (vertical) { const xx = x + R() * w; g.moveTo(xx, y); g.lineTo(xx + R() * 6 - 3, y + h); } else { const yy = y + R() * h; g.moveTo(x, yy); g.lineTo(x + w, yy + R() * 6 - 3); } g.stroke(); } };
    if (style === 'tra') { const pw = 512 / 6; for (let i = 0; i < 6; i++) { let y = -R() * 300; while (y < 512) { const L = 200 + R() * 260;
      g.fillStyle = shade(.88 + R() * .22); g.fillRect(i * pw, y, pw, L); g.strokeStyle = 'rgba(0,0,0,.18)'; g.strokeRect(i * pw + .5, y + .5, pw - 1, L - 1); grain(i * pw, y, pw, L, true); y += L; } } }
    else if (style === 'fiskben') { const W = 32, L = 128;
      for (let band = -6; band < 8; band++) for (let n = -20; n < 24; n++) { const x = n * W + band * L, y = n * W - band * L;
        for (const [px, py, pw, ph, v] of [[x, y, L, W, false], [x, y + W, W, L, true]]) for (const ox of [0, 512, -512]) for (const oy of [0, 512, -512]) {
          const X = ((px % 512) + 512) % 512 - 512 + ox + 512, Y = ((py % 512) + 512) % 512 - 512 + oy + 512;
          if (X > 512 || Y > 512 || X + pw < 0 || Y + ph < 0) continue;
          g.fillStyle = shade(.86 + R() * .24); g.fillRect(X, Y, pw, ph); g.strokeStyle = 'rgba(0,0,0,.2)'; g.strokeRect(X + .5, Y + .5, pw - 1, ph - 1); } } }
    else if (style === 'klinker') { for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = shade(.95 + R() * .1); g.fillRect(i * 256 + 3, j * 256 + 3, 250, 250); }
      g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(0, 254, 512, 4); g.fillRect(254, 0, 4, 512); g.fillRect(0, 0, 512, 3); g.fillRect(0, 0, 3, 512); }
    else if (style === 'kakel') { g.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 0; i <= 5; i++) { g.fillRect(i * 102.4 - 2, 0, 4, 512); g.fillRect(0, i * 102.4 - 2, 512, 4); }
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { g.fillStyle = `rgba(255,255,255,${R() * .06})`; g.fillRect(i * 102.4 + 3, j * 102.4 + 3, 96, 30); } }
    else if (style === 'tegel') { const bh = 512 / 15; g.fillStyle = '#d8d2c8'; g.fillRect(0, 0, 512, 512);
      for (let r = 0; r < 15; r++) { const off = r % 2 ? 64 : 0; for (let i = -1; i < 5; i++) { g.fillStyle = shade(.82 + R() * .3); g.fillRect(i * 128 + off + 3, r * bh + 3, 122, bh - 6); } } }
    else if (style === 'panel') { for (let i = 0; i < 8; i++) { g.fillStyle = shade(.94 + R() * .1); g.fillRect(i * 64, 0, 64, 512); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(i * 64, 0, 3, 512); grain(i * 64, 0, 64, 512, true); } }
    else if (style === 'tapet') { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? shade(1.06) : shade(.97); g.fillRect(i * 64, 0, 64, 512); }
      g.fillStyle = 'rgba(255,255,255,.14)'; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.beginPath(); g.arc(i * 64 + 32, j * 64 + (i % 2 ? 32 : 0), 6, 0, 7); g.fill(); } }
    else if (style === 'grus') { for (let i = 0; i < 7000; i++) { g.fillStyle = shade(.7 + R() * .6); const r = 1 + R() * 3; g.beginPath(); g.arc(R() * 512, R() * 512, r, 0, 7); g.fill(); } }
    else if (style === 'grass') { for (let i = 0; i < 9000; i++) { g.fillStyle = shade(.75 + R() * .5); g.fillRect(R() * 512, R() * 512, 2, 4); } }
    else { for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${R() > .5 ? '255,255,255' : '0,0,0'},${R() * .06})`; g.fillRect(R() * 512, R() * 512, 3, 3); } }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const size = TEX_SIZE[style] || 1.8; t.repeat.set(1 / size, 1 / size);
    texCache.set(k, t); return t;
  }
  function floorMat(style, color, rot = 0) { const k = 'F' + style + color + rot; if (mats.has(k)) return mats.get(k);
    let t = floorTex(style, color); if (rot) { t = t.clone(); t.needsUpdate = true; t.rotation = rot * Math.PI / 180; }
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: style === 'klinker' || style === 'kakel' ? .35 : style === 'matta' ? 1 : .7 }); mats.set(k, m); return m; }
  // väggmaterial: målad = slät färg, annars textur
  function wallMat(mat, color) { return !mat || mat === 'malad' ? M(color, { roughness: .92 }) : floorMat(mat, color); }
  // Gardintyg: en eller två längder, ankrade i ytterkanterna så att de kan dras ihop
  function curtainFabric(parent, o, w, ph) {
    const c = o.color || '#d8cfc0', fabric = o.fabric || 'tjock', pat = o.pattern || 'enfargad', folds = o.folds || 'veck';
    const tex = pat === 'enfargad' ? null : curtainTex(pat, c);
    const fm = new THREE.MeshStandardMaterial({ color: tex ? 0xffffff : new THREE.Color(fabric === 'mork' ? shade(c, .8) : c), map: tex, roughness: 1, side: THREE.DoubleSide,
      transparent: fabric === 'tunn', opacity: fabric === 'tunn' ? .5 : 1 });
    const amp = folds === 'raka' ? .004 : folds === 'wave' ? .05 : .025, nf = folds === 'wave' ? 6 : 10;
    const sides = o.cstyle === 'vanster' ? [-1] : o.cstyle === 'hoger' ? [1] : [-1, 1], panels = [];
    const mid = o.cstyle === 'mitten';
    for (const sx of sides) { const pg = new THREE.Group(); pg.position.set((mid ? 0 : sx * w / 2) + sx * (sx < 0 ? (o.offL || 0) : (o.offR || 0)), 0, 0); parent.add(pg);
      const geo = new THREE.PlaneGeometry(1, ph, 40, 1), pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) { const x = pos.getX(i) + .5; pos.setX(i, mid ? sx * x : -sx * x); pos.setZ(i, Math.sin(x * nf * Math.PI * 2) * amp); }
      geo.computeVertexNormals(); const m = new THREE.Mesh(geo, fm); m.position.y = ph / 2; m.castShadow = fabric !== 'tunn'; m.receiveShadow = true; pg.add(m);
      if (tex) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * (sides.length === 1 ? 1 : .5) * 3, uv.getY(i) * ph * 3); }
      panels.push({ g: pg, sx }); }
    return { panels, sides: sides.length };
  }
  const ROWS = 10;
  // Gardin på skena: tyget följer skenans form (även runt hörn). Varje längd är förankrad i sin ytterkant.
  function trackFabric(g, pts, L, o, cparts, ph) {
    const c = o.color || '#d8cfc0', fabric = o.fabric || 'tjock', pat = o.pattern || 'enfargad', folds = o.folds || 'veck';
    const tex = pat === 'enfargad' ? null : curtainTex(pat, c);
    const fm = new THREE.MeshStandardMaterial({ color: tex ? 0xffffff : new THREE.Color(fabric === 'mork' ? shade(c, .8) : c), map: tex, roughness: 1, side: THREE.DoubleSide,
      transparent: fabric === 'tunn', opacity: fabric === 'tunn' ? .5 : 1 });
    const amp = folds === 'raka' ? .004 : folds === 'wave' ? .05 : .025, perM = folds === 'wave' ? 4 : 7, meshes = [], parts = [];
    for (const cp of cparts) { const j = (g.userData.nparts = (g.userData.nparts || 0) + 1) - 1;
      const geo = new THREE.PlaneGeometry(1, ph, 60, ROWS), base = Array.from({ length: geo.attributes.position.count }, (_, i) => geo.attributes.position.getX(i) + .5);
      const m = new THREE.Mesh(geo, fm); m.position.y = ph / 2; m.castShadow = fabric !== 'tunn'; m.receiveShadow = true; g.add(m); meshes.push(m);
      if (tex) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * cp.closed * 3, uv.getY(i) * ph * 3); }
      parts.push({ geo, base, ...cp, nf: perM * cp.closed, lay: [0, .014, -.014][j % 3], ph: j * 1.3 });   // varje längd i sitt eget lager, så att de inte flimrar mot varandra
    }
    return { meshes, parts, pts, L, amp };
  }
  function updateTrackFabric(tr) {
    const lim = tr.lim, A = tr.amp * (1.6 - .6 * tr.cur);
    for (const pt of tr.parts) { const pos = pt.geo.attributes.position, len = pt.open + (pt.closed - pt.open) * tr.cur;
      for (let i = 0; i < pos.count; i++) { const u = pt.base[i], s = Math.max(0, Math.min(tr.L, pt.anchor + pt.dir * u * len)), at = trackAt(tr.pts, s);
        let off = pt.lay + Math.sin(u * pt.nf * Math.PI * 2 + pt.ph) * A;
        if (lim) { // tyget får inte gå in i soffor, element, fönsterbänkar eller väggen: vecken flyttas eller trycks ihop där det är trångt
          const k = Math.max(0, Math.min(lim.n - 1, Math.round(s / lim.step))) * (ROWS + 1) + Math.floor(i / 61), lo = lim.lo[k] + .006, hi = lim.hi[k] - .006, w = Math.sin(u * pt.nf * Math.PI * 2 + pt.ph);
          if (hi - lo >= 2 * A) { const c = Math.max(lo + A, Math.min(hi - A, pt.lay)); off = c + w * A; } else off = (lo + hi) / 2 + w * Math.max(.002, (hi - lo) / 2);
          off *= lim.sg; }
        pos.setX(i, at.x - at.uy * off); pos.setZ(i, at.y + at.ux * off); }
      pos.needsUpdate = true; pt.geo.computeVertexNormals(); pt.geo.computeBoundingSphere(); }
  }
  // Hur långt tyget får gå bakåt (mot väggen) och framåt (in i rummet) längs skenan, var 2:a cm.
  // Saker som står närmast rummet (soffa, bord) begränsar framåt, saker mot väggen (element, fönsterbänk, själva väggen) bakåt.
  // Tyget delas i ROWS band på höjden, så att en soffa bara trycker ihop tyget i soffans höjd.
  function trackLimits(h, it, pts, L, ph) {
    const step = .02, n = Math.max(2, Math.ceil(L / step) + 1), lo = new Float32Array(n * (ROWS + 1)).fill(-.25), hi = new Float32Array(n * (ROWS + 1)).fill(.25), ox = it.x, oy = it.y;
    const rowY = Array.from({ length: ROWS + 1 }, (_, r) => (it.elev || 0) + ph * (1 - r / ROWS));
    const mid = trackAt(pts, L / 2), probe = sg => roomAt(h, { x: ox + mid.x - mid.uy * .45 * sg, y: oy + mid.y + mid.ux * .45 * sg }) ? 1 : 0;
    const sg = probe(1) >= probe(-1) ? 1 : -1, rects = [];
    const xs = pts.map(p => p.x + ox), ys = pts.map(p => p.y + oy), bx0 = Math.min(...xs) - 1, bx1 = Math.max(...xs) + 1, by0 = Math.min(...ys) - 1, by1 = Math.max(...ys) + 1;
    const near = (x, y, r) => x + r > bx0 && x - r < bx1 && y + r > by0 && y - r < by1;
    for (const o of h.items) { const T = ITEMS[o.type]; if (!T || o === it || T.ceil || ['skena', 'gardin', 'matta', 'golvmatta'].includes(o.type) || (o.h || 0) < .04 || (o.elev || 0) > curCeil - .2) continue;
      const r = Math.hypot(o.w, o.d) / 2; if (!near(o.x, o.y, r)) continue; const a = (o.rot || 0) * Math.PI / 180;
      rects.push({ x: o.x, y: o.y, c: Math.cos(a), s: Math.sin(a), hw: o.w / 2, hd: o.d / 2, y0: (o.elev || 0) - ph / ROWS, y1: (o.elev || 0) + (o.h || 0) + ph / ROWS }); }   // ett band extra, tyget mellan banden är rakt
    // en annan gardinskena bredvid (t.ex. tunn + tung gardin): varje gardin håller sig på sin sida av mittlinjen mellan skenorna
    const segD = (x, y) => { let best = 9; for (let i = 0; i < pts.length - 1; i++) { const ax = pts[i].x + ox, ay = pts[i].y + oy, bx = pts[i + 1].x + ox, by = pts[i + 1].y + oy, l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2)); best = Math.min(best, Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t)); } return best; };
    for (const o of h.items) { if (o === it || o.type !== 'skena' || !o.pts || !(o.panels || []).length) continue;
      for (let i = 0; i < o.pts.length - 1; i++) { const a = o.pts[i], b = o.pts[i + 1], Ls = Math.hypot(b.x - a.x, b.y - a.y); if (Ls < .05) continue; const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, d = segD(cx, cy);
        if (d > .4 || d < .01 || !near(cx, cy, Ls / 2)) continue; rects.push({ x: cx, y: cy, c: (b.x - a.x) / Ls, s: (b.y - a.y) / Ls, hw: Ls / 2, hd: d / 2, y0: -1, y1: 99 }); } }
    for (const w of h.walls) { if (w.virtual) continue; const Lw = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y); if (Lw < .05) continue; const cx = (w.a.x + w.b.x) / 2, cy = (w.a.y + w.b.y) / 2;
      if (!near(cx, cy, Lw / 2 + .3)) continue; rects.push({ x: cx, y: cy, c: (w.b.x - w.a.x) / Lw, s: (w.b.y - w.a.y) / Lw, hw: Lw / 2, hd: (w.t || .1) / 2 + .03, wall: true, y0: -1, y1: 99 }); }
    for (let i = 0; i < n; i++) { const at = trackAt(pts, Math.min(L, i * step)), px = at.x + ox, py = at.y + oy, dx = -at.uy * sg, dy = at.ux * sg;
      for (const r of rects) { // strålen från skenan vinkelrätt ut mot rektangeln (i rektangelns egna axlar)
        const lx = (px - r.x) * r.c + (py - r.y) * r.s, ly = -(px - r.x) * r.s + (py - r.y) * r.c, vx = dx * r.c + dy * r.s, vy = -dx * r.s + dy * r.c;
        let t0 = -1e9, t1 = 1e9, ok = true;
        for (const [p, v, e] of [[lx, vx, r.hw], [ly, vy, r.hd]]) { if (Math.abs(v) < 1e-9) { if (Math.abs(p) > e) { ok = false; break; } continue; }
          let a = (-e - p) / v, b = (e - p) / v; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
        if (!ok || t0 > t1 || t1 < -.5 || t0 > .5) continue;
        const front = !r.wall && (t0 + t1) / 2 > 0;
        for (let k = 0; k <= ROWS; k++) { if (rowY[k] < r.y0 || rowY[k] > r.y1) continue; const j = i * (ROWS + 1) + k; if (front) hi[j] = Math.min(hi[j], t0); else lo[j] = Math.max(lo[j], t1); } } }
    return { lo, hi, n, step, sg };
  }
  function curtainTex(pat, color) { const k = 'C' + pat + color; if (texCache.has(k)) return texCache.get(k);
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 64, 64);
    g.fillStyle = shade(color, pat === 'rand' ? .75 : .82); if (pat === 'rand') { g.fillRect(0, 0, 16, 64); g.fillRect(40, 0, 6, 64); }
    else { g.globalAlpha = .55; g.fillRect(0, 0, 32, 64); g.fillRect(0, 0, 64, 32); g.globalAlpha = 1; }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; texCache.set(k, t); return t; }
  let screenTex = null;
  // levande tv-bild: fyra kanaler som byter var 12:e sekund (ritas ca 15 gånger i sekunden när någon tv är på)
  let tvCan = null, tvG = null, tvLast = 0;
  function tvScreen() { if (screenTex) return screenTex; tvCan = document.createElement('canvas'); tvCan.width = 512; tvCan.height = 288; tvG = tvCan.getContext('2d');
    drawTV(0); screenTex = new THREE.CanvasTexture(tvCan); screenTex.colorSpace = THREE.SRGBColorSpace; return screenTex; }
  function drawTV(t) {
    const g = tvG, W = 512, H = 288, ch = Math.floor(t / 12) % 4, lt = t % 12; g.save();
    if (ch === 0) { // solnedgång över sjön
      let gr = g.createLinearGradient(0, 0, 0, 170); gr.addColorStop(0, '#2b2257'); gr.addColorStop(.55, '#d9576b'); gr.addColorStop(1, '#ffb366'); g.fillStyle = gr; g.fillRect(0, 0, W, 170);
      g.fillStyle = '#ffd9a0'; g.beginPath(); g.arc(300, 150 - lt * .8, 34, 0, 7); g.fill();
      g.fillStyle = '#3a2440'; g.beginPath(); g.moveTo(0, 170); for (let x = 0; x <= W; x += 32) g.lineTo(x, 120 + Math.sin(x * .02) * 22 + Math.sin(x * .05) * 8); g.lineTo(W, 170); g.fill();
      gr = g.createLinearGradient(0, 170, 0, H); gr.addColorStop(0, '#c4566a'); gr.addColorStop(1, '#241a3d'); g.fillStyle = gr; g.fillRect(0, 170, W, H - 170);
      g.fillStyle = 'rgba(255,214,150,.75)'; for (let i = 0; i < 14; i++) { const y = 176 + i * 8, w2 = 60 - i * 3 + Math.sin(t * 3 + i) * 8; g.fillRect(300 - w2 / 2, y, w2, 2); }
      g.strokeStyle = '#1b1028'; g.lineWidth = 2.2; for (let i = 0; i < 5; i++) { const bx = (t * 22 + i * 47) % (W + 80) - 40, by = 70 + i * 9 + Math.sin(t * 2 + i) * 4, f = Math.sin(t * 9 + i) * 5;
        g.beginPath(); g.moveTo(bx - 9, by - f); g.quadraticCurveTo(bx - 4, by - 4, bx, by); g.quadraticCurveTo(bx + 4, by - 4, bx + 9, by - f); g.stroke(); } }
    else if (ch === 1) { // norrsken
      g.fillStyle = '#05091c'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; for (let i = 0; i < 70; i++) g.fillRect((i * 97) % W, (i * 53) % 160, 1.5, 1.5);
      g.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 3; k++) { const col = ['rgba(60,255,170,', 'rgba(80,200,255,', 'rgba(170,90,255,'][k]; for (let x = 0; x < W; x += 3) { const y = 70 + k * 18 + Math.sin(x * .012 + t * .7 + k) * 28 + Math.sin(x * .031 - t * .4) * 12;
        const gr = g.createLinearGradient(0, y - 70, 0, y + 6); gr.addColorStop(0, col + '0)'); gr.addColorStop(1, col + '.28)'); g.fillStyle = gr; g.fillRect(x, y - 70, 3, 76); } }
      g.globalCompositeOperation = 'source-over'; g.fillStyle = '#e8eef5'; g.fillRect(0, 230, W, 58);
      g.fillStyle = '#0d1a14'; for (let i = 0; i < 26; i++) { const x = i * 21 + (i % 3) * 5, h = 40 + (i * 37) % 35; g.beginPath(); g.moveTo(x, 236); g.lineTo(x + 9, 236 - h); g.lineTo(x + 18, 236); g.fill(); } }
    else if (ch === 2) { // fotboll
      g.fillStyle = '#2f8a3b'; g.fillRect(0, 0, W, H); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#2a7d35' : '#33933f'; g.fillRect(i * 64, 0, 64, H); }
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2.5; g.strokeRect(20, 30, W - 40, H - 50); g.beginPath(); g.moveTo(W / 2, 30); g.lineTo(W / 2, H - 20); g.stroke(); g.beginPath(); g.arc(W / 2, H / 2 + 5, 38, 0, 7); g.stroke();
      const bx = W / 2 + Math.sin(t * .9) * 170, by = H / 2 + Math.sin(t * 1.7) * 70;
      for (let i = 0; i < 10; i++) { const team = i < 5, px = bx + Math.sin(t * .8 + i * 1.7) * (60 + i * 9) + (team ? -30 : 30), py = by + Math.cos(t * 1.1 + i * 2.1) * (40 + i * 5);
        g.fillStyle = team ? '#fecc02' : '#d1232a'; g.beginPath(); g.arc(px, py, 6, 0, 7); g.fill(); g.fillStyle = team ? '#006aa7' : '#fff'; g.fillRect(px - 4, py + 4, 8, 4); }
      g.fillStyle = '#fff'; g.beginPath(); g.arc(bx, by, 4, 0, 7); g.fill();
      g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(16, 8, 150, 26); g.fillStyle = '#fff'; g.font = 'bold 16px system-ui'; g.fillText(`SVE 2 – 1 NOR  ${String(67 + Math.floor(t / 4) % 20).padStart(2, '0')}'`, 24, 27); }
    else { // undervattensvärld
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#2bb6d6'); gr.addColorStop(1, '#06305a'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(255,255,255,.08)'; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(60 + i * 90 + Math.sin(t + i) * 20, 0); g.lineTo(100 + i * 90, 0); g.lineTo(40 + i * 90, H); g.lineTo(i * 90, H); g.fill(); }
      g.fillStyle = '#d9b77e'; g.fillRect(0, 260, W, 28); g.fillStyle = '#2f7a4a'; for (let i = 0; i < 9; i++) { const x = 20 + i * 58; g.beginPath(); g.moveTo(x, 262); g.quadraticCurveTo(x + Math.sin(t * 1.5 + i) * 14, 220, x + 4, 180 + (i % 3) * 15); g.lineTo(x + 8, 262); g.fill(); }
      const cols = ['#ff8a3d', '#ffd23d', '#ff5ea8', '#5ef0ff', '#ffffff'];
      for (let i = 0; i < 8; i++) { const dir = i % 2 ? 1 : -1, x = ((t * (24 + i * 6) * dir + i * 83) % (W + 60) + W + 60) % (W + 60) - 30, y = 50 + i * 24 + Math.sin(t * 2 + i) * 8;
        g.fillStyle = cols[i % 5]; g.beginPath(); g.ellipse(x, y, 14, 7, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(x - dir * 12, y); g.lineTo(x - dir * 22, y - 7); g.lineTo(x - dir * 22, y + 7); g.fill();
        g.fillStyle = '#111'; g.beginPath(); g.arc(x + dir * 7, y - 2, 1.6, 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(255,255,255,.6)'; for (let i = 0; i < 12; i++) { const x = (i * 43) % W, y = H - ((t * 30 + i * 27) % H); g.beginPath(); g.arc(x + Math.sin(t * 3 + i) * 3, y, 2 + i % 3, 0, 7); g.stroke(); } }
    // kanalskylt de första sekunderna
    if (lt < 3) { g.globalAlpha = Math.min(1, 3 - lt); g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(14, H - 44, 200, 30); g.fillStyle = '#fff'; g.font = 'bold 15px system-ui';
      g.fillText(['▶ Natur · Solnedgång', '▶ Natur · Norrsken', '⚽ Sport · Landskamp', '🐠 Djupt hav'][ch], 24, H - 24); g.globalAlpha = 1; }
    g.restore();
  }
  const shade = (hex, f) => '#' + new THREE.Color(hex).multiplyScalar(f).getHexString();

  // ---------- hjälpare ----------
  function B(g, w, h, d, mat, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof mat === 'string' ? M(mat) : mat);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; }
  function C(g, rt, rb, h, mat, x, y, z, seg = 20, open = false) { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), typeof mat === 'string' ? M(mat) : mat);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; }
  // ---------- Sonos: galler, logga och rundade former ----------
  const sonosMats = new Map(), isDark = c => { const k = {}; new THREE.Color(c).getHSL(k); return k.l < .5; };
  function grilleM(c) { const k = 'g' + c; if (sonosMats.has(k)) return sonosMats.get(k);
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 64, 64);
    x.fillStyle = isDark(c) ? 'rgba(0,0,0,.6)' : 'rgba(0,0,0,.16)'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.beginPath(); x.arc(4 + i * 16 + (j % 2) * 8, 8 + j * 16, 3.4, 0, 7); x.fill(); }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.repeat.set(1 / .013, 1 / .013);
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: .9 }); sonosMats.set(k, m); return m; }
  function logoM(c) { const k = 'l' + c; if (sonosMats.has(k)) return sonosMats.get(k);
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 48; const x = cv.getContext('2d'); x.fillStyle = isDark(c) ? '#e9e9e6' : '#202020';
    x.font = 'bold 40px Helvetica, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; if ('letterSpacing' in x) x.letterSpacing = '10px'; x.fillText('SONOS', 128, 26);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }); sonosMats.set(k, m); return m; }
  function logo(g, c, w, x, y, z) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 48 / 256), logoM(c)); m.position.set(x, y, z); g.add(m); return m; }
  function rrect(w, h, r, x0, y0) { const s = new THREE.Shape(); r = Math.min(r, w / 2, h / 2);
    s.moveTo(x0 + r, y0); s.lineTo(x0 + w - r, y0); s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r); s.lineTo(x0 + w, y0 + h - r); s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
    s.lineTo(x0 + r, y0 + h); s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0); return s; }
  // framifrån-form som dras ut bakåt (z), eller ovanifrån-form som dras ut uppåt (y); bev = rundning på kanterna
  function extZ(g, sh, depth, mat, z0, bev = 0) { const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: Math.max(.001, depth - 2 * bev), bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: 5, curveSegments: 16 }), mat);
    m.position.z = z0 + bev; m.castShadow = m.receiveShadow = true; g.add(m); return m; }
  function extY(g, sh, h, mat, y0, bev = 0) { const m = extZ(g, sh, h, mat, 0, bev); m.rotation.x = -Math.PI / 2; m.position.set(0, y0 + bev, 0); return m; }
  // Sängalkov enligt sovrum-3d.html: högskåp på båda sidor med nisch mot kudden (ek, LED, knappar), liggande skåp över sängen,
  // akustikpanel med stående ribbor och läslampor i mässing på arm. Lokalt: väggen vid z = -d/2, x över rummets bredd.
  function sangalkov(g, it, c) {
    const W = it.w, D = it.d, H = it.h, cab = it.o?.skap || .65, nY0 = .62, nY1 = .98, z0 = -D / 2;
    const lac = M(c, { roughness: .55 }), oak = M('#8a6a4a', { roughness: .6 }), felt = M('#1c2527', { roughness: 1 }), slat = M('#2b383b', { roughness: .92 });
    const brass = M('#b08d57', { roughness: .35, metalness: .9 }), gap = M('#0b0f10'), glowM = new THREE.MeshBasicMaterial({ color: 0xfff1d8 }), btn = M('#151a1b', { roughness: .4 });
    const zc = z0 + D / 2;
    for (const [x0, x1, open] of [[-W / 2, -W / 2 + cab, 1], [W / 2 - cab, W / 2, -1]]) { const xc = (x0 + x1) / 2, wx = x1 - x0;
      B(g, wx, nY0, D, lac, xc, nY0 / 2, zc); B(g, wx, H - nY1, D, lac, xc, (nY1 + H) / 2, zc);
      const sideX = open > 0 ? x0 + .02 : x1 - .02;                                                       // nischens sida mot rummet
      B(g, .04, nY1 - nY0, D, lac, sideX, (nY0 + nY1) / 2, zc); B(g, wx, nY1 - nY0, .04, lac, xc, (nY0 + nY1) / 2, z0 + D - .02);   // och fronten mot garderoben
      B(g, wx - .06, .012, D - .06, oak, xc, nY0 + .006, zc - .01); B(g, .01, nY1 - nY0, D - .06, oak, sideX + open * .025, (nY0 + nY1) / 2, zc - .01); B(g, wx - .06, nY1 - nY0, .01, oak, xc, (nY0 + nY1) / 2, z0 + .02);
      B(g, .004, H - .06, .004, gap, xc, H / 2, z0 + D + .001); B(g, wx - .04, .004, .004, gap, xc, 1.6, z0 + D + .001);   // skuggspalter på dörren
      B(g, .01, .006, D - .08, glowM, open > 0 ? x1 - .03 : x0 + .03, nY1 - .012, zc - .01);              // LED i nischens överkant
      B(g, .12, .03, .17, M('#7b3b2b', { roughness: .8 }), xc - open * .05, nY0 + .027, z0 + D - .22);    // bok
      for (let i = 0; i < 4; i++) B(g, .008, .04, .04, btn, sideX + open * .031, nY1 - .09, z0 + D - .1 - i * .05);   // knappar på nischens innervägg
      // läslampa på arm, från skåpets sida mot kudden
      const xw = open > 0 ? x1 : x0, L = (xm, y, zm) => new THREE.Vector3(xw + open * zm, y, z0 + xm);
      const P0 = L(.28, 1.14, .006), E = L(.30, 1.34, .10), Hh = L(.40, 1.30, .21), T = L(.90, .72, .43), ax = new THREE.Vector3().subVectors(T, Hh).normalize();
      B(g, .012, .07, .07, brass, xw + open * .003, 1.14, z0 + .28);
      const rod = (a, b) => { const dv = new THREE.Vector3().subVectors(b, a), m = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, dv.length(), 12), brass);
        m.position.copy(a).addScaledVector(dv, .5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dv.clone().normalize()); m.castShadow = true; g.add(m); };
      rod(P0, E); rod(E, Hh.clone().addScaledVector(ax, -.04));
      const shd = new THREE.Mesh(new THREE.CylinderGeometry(.022, .04, .085, 24, 1, true), M('#b08d57', { roughness: .35, metalness: .9, side: THREE.DoubleSide }));
      shd.position.copy(Hh); shd.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), ax); shd.castShadow = true; g.add(shd); }
    const bx0 = -W / 2 + cab, bx1 = W / 2 - cab, bw = bx1 - bx0;
    B(g, bw, H - 1.55, .35, lac, 0, (1.55 + H) / 2, z0 + .175); B(g, bw - .02, .004, .004, gap, 0, 1.92, z0 + .351);   // liggande skåp över sängen
    B(g, bw, 1.55 - 1.0, .02, felt, 0, 1.275, z0 + .01);                                                   // akustikpanel: filt och stående ribbor
    for (let x = bx0 + .03; x < bx1 - .01; x += .045) B(g, .027, .55, .02, slat, x, 1.275, z0 + .03);
    B(g, bw - .04, .006, .012, glowM, 0, 1.545, z0 + .33);                                                  // släpljus under skåpet, mot panelen
  }
  function sonos(g, it, c) { const t = it.type, dark = isDark(c), solid = M(c, { roughness: .5 }), detail = M(dark ? '#0c0c0c' : '#b9b9b6', { roughness: .6 }), gr = grilleM(c);
    if (t === 'sonos_arcultra') { const W = 1.178, H = .075, D = .11, b = .028;
      extZ(g, rrect(W - 2 * b, H - 2 * b, .012, -(W - 2 * b) / 2, b), D, gr, -D / 2, b);                           // hela kroppen klädd i galler
      B(g, .2, .002, .026, M(c, { roughness: .35 }), 0, H - .0006, -D / 2 + .028);                                    // pekfält på ovansidan, bak
      B(g, .05, .0025, .003, detail, -.03, H - .0004, -D / 2 + .028); C(g, .0035, .0035, .0026, detail, .05, H - .0004, -D / 2 + .028, 16);
      logo(g, c, .07, 0, .016, D / 2 + .0015); }
    else if (t === 'sonos_era100') { const W = .12, H = .1825, D = .1305, b = .008;
      extY(g, rrect(W - 2 * b, D - 2 * b, .036, -(W - 2 * b) / 2, -(D - 2 * b) / 2), H - .012, gr, 0, b);              // pillerformad kropp med galler runt om
      extY(g, rrect(W - 2 * b, D - 2 * b, .036, -(W - 2 * b) / 2, -(D - 2 * b) / 2), .014, solid, H - .014, .003);   // slät ovansida
      B(g, .06, .0015, .006, detail, 0, H, -.012); C(g, .004, .004, .0016, detail, 0, H, .022, 16);                  // volymspår och play/paus
      logo(g, c, .04, 0, .022, D / 2 + .0015); }
    else if (t === 'sonos_era300') { const W = .26, H = .16, D = .185, b = .012, w2 = W / 2 - b, waist = .095 - b;
      const s = new THREE.Shape(); s.moveTo(-w2 + .02, b); s.lineTo(w2 - .02, b); s.quadraticCurveTo(w2, b, w2, b + .02); s.bezierCurveTo(w2, H * .38, waist, H * .42, waist, H / 2);
      s.bezierCurveTo(waist, H * .58, w2, H * .62, w2, H - b - .02); s.quadraticCurveTo(w2, H - b, w2 - .02, H - b); s.lineTo(-w2 + .02, H - b); s.quadraticCurveTo(-w2, H - b, -w2, H - b - .02);
      s.bezierCurveTo(-w2, H * .62, -waist, H * .58, -waist, H / 2); s.bezierCurveTo(-waist, H * .42, -w2, H * .38, -w2, b + .02); s.quadraticCurveTo(-w2, b, -w2 + .02, b);
      extZ(g, s, D, gr, -D / 2, b);                                                                                   // timglas framifrån
      B(g, .09, .0015, .007, detail, 0, H, D / 2 - .03); C(g, .0045, .0045, .0016, detail, 0, H, D / 2 - .05, 16);
      logo(g, c, .045, 0, .02, D / 2 + .0015); }
    else if (t === 'sonos_five') { const W = .364, H = .203, D = .154, b = .012;
      extZ(g, rrect(W - 2 * b, H - 2 * b, .018, -(W - 2 * b) / 2, b), D - .006, solid, -D / 2, b);                  // matt kropp
      extZ(g, rrect(W - .03, H - .03, .014, -(W - .03) / 2, .015), .008, gr, D / 2 - .01, .002);                    // gallret fram
      for (const dx of [-.025, 0, .025]) C(g, .0045, .0045, .0016, detail, dx, H, 0, 16);                             // knappar på ovansidan
      logo(g, c, .055, 0, .03, D / 2 + .0012); }
    else if (t === 'sonos_sub4') { const W = .402, H = .389, D = .158, b = .012;
      const s = rrect(W - 2 * b, H - 2 * b, .045, -(W - 2 * b) / 2, b); s.holes.push(rrect(.29, .052, .026, -.145, H / 2 - .026));   // öppningen genom mitten
      extZ(g, s, D, M(c, { roughness: .12, metalness: .05 }), -D / 2, b); }                                            // högblank
    else if (t === 'sonos_submini') { const R = .115, H = .305, gap = .04, y0 = H / 2 - gap / 2, half = Math.asin(.065 / R), mat = M(c, { roughness: .55 });
      C(g, R, R, y0, mat, 0, y0 / 2, 0, 48); C(g, R, R, H - y0 - gap, mat, 0, y0 + gap + (H - y0 - gap) / 2, 0, 48);  // cylindern ovanför och under springan
      for (const st of [half, Math.PI + half]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, gap, 24, 1, false, st, Math.PI - 2 * half), mat); m.position.y = H / 2; m.castShadow = true; g.add(m); }
      for (const sx of [-1, 1]) B(g, .004, gap, 2 * Math.sqrt(R * R - .065 * .065), M(dark ? '#0a0a0a' : '#cfcfcc'), sx * .065, H / 2, 0); }   // springan rakt igenom
  }
  const metal = '#9aa0a6'; let handleC = null;
  const metalM = () => M(handleC || metal, { metalness: handleC === '#1f2328' ? .3 : .8, roughness: .3 });

  function doors(g, w, h, y0, z, n, color, handleTop = true) {
    const dw = w / n;
    for (let i = 0; i < n; i++) { const cx = -w / 2 + dw * (i + .5);
      B(g, dw - .006, h, .018, color, cx, y0 + h / 2, z);
      const hx = n === 1 ? cx + dw / 2 - .05 : (i % 2 === 0 ? cx + dw / 2 - .04 : cx - dw / 2 + .04);
      B(g, .012, .14, .02, metalM(), hx, handleTop ? y0 + h - .1 : y0 + .1, z + .015); }
  }

  // ---------- möbler ----------
  function buildItem(it) {
    if (furnKey(it)) {   // möbel från möbelmotorn (samma som demon)
      const e = onTopElev(it, home().items); if (e !== null) it.elev = e;
      let src = it;
      if (it.type === 'platsbyggt' && buildCut && it.o?.variants) {   // kapas på samma höjd som väggen det sitter på
        const ai = it.o.active || 0; src = { ...it, o: { ...it.o, variants: it.o.variants.map((v, i) => i !== ai ? v : { ...v, parts: v.parts.filter(p => p.y < buildCut - .01).map(p => p.y + p.h > buildCut ? { ...p, h: buildCut - p.y } : p) }) } }; }
      const g = new THREE.Group(), { g: inner, lights, glows } = buildF(src, home().ceiling || 2.5); g.add(inner);
      const ref = { group: g, it, flights: lights, fglows: glows };
      inner.traverse(o => { if (o.material?.userData?.screen) ref.screen = o; });
      g.position.set(it.x, it.elev || 0, it.y); g.rotation.y = -it.rot * Math.PI / 180;
      g.traverse(o => { if (!o.userData.pick) o.userData.pick = { type: 'item', id: it.id }; });
      return ref;
    }
    handleC = it.handleColor || null;
    const g = new THREE.Group(), { w, d, h } = it, c = it.color, c2 = it.color2, cat = ITEMS[it.type];
    const ref = { group: g, it };
    const front = d / 2;
    switch (it.type) {
      case 'underskap': case 'diskho': case 'spis': {
        B(g, w - .02, .1, d - .07, '#1d1d1d', 0, .05, -.035);
        B(g, w - .01, h - .14, d - .04, c, 0, .1 + (h - .14) / 2, -.02);
        if (it.type === 'spis') { B(g, w - .03, .14, .018, c, 0, h - .04 - .08, front - .01); B(g, w - .03, h - .32, .018, M('#141414', { roughness: .15, metalness: .3 }), 0, .1 + (h - .32) / 2, front - .01);
          B(g, w * .7, .02, .02, metalM(), 0, h - .29, front + .01); }
        else { B(g, w - .03, .16, .018, c, 0, h - .04 - .09, front - .01); B(g, .14, .012, .02, metalM(), 0, h - .04 - .06, front + .005); doors(g, w - .02, h - .37, .11, front - .01, w > .7 ? 2 : 1, c); }
        B(g, w, .04, d + .02, it.type === 'spis' ? M(c2 || '#151515', { roughness: .15 }) : c2 || '#3b3b3b', 0, h - .02, .01);
        if (it.type === 'diskho') { B(g, w * .62, .006, d * .55, M('#b8bec4', { metalness: .8, roughness: .25 }), 0, h + .001, .03);
          C(g, .015, .015, .26, metalM(), 0, h + .13, -d / 2 + .08); B(g, .025, .025, .2, metalM(), 0, h + .25, -d / 2 + .17); }
        if (it.type === 'spis') for (const [x, z] of [[-.13, -.12], [.13, -.12], [-.13, .12], [.13, .12]]) C(g, .085, .085, .004, M('#333'), x, h + .002, z, 24);
        break; }
      case 'overskap': B(g, w - .01, h, d - .02, c, 0, h / 2, -.01); doors(g, w - .01, h - .01, .005, front - .01, w > .7 ? 2 : 1, c, false); break;
      case 'flakt': B(g, w, .08, d, M(c, { metalness: .7, roughness: .3 }), 0, .04, 0); B(g, w * .4, h - .08, d * .5, M(c, { metalness: .7, roughness: .3 }), 0, .08 + (h - .08) / 2, -d * .25); break;
      case 'hogskap': B(g, w - .01, .1, d - .07, '#1d1d1d', 0, .05, -.035); B(g, w - .01, h - .1, d - .04, c, 0, .1 + (h - .1) / 2, -.02); doors(g, w - .01, h - .12, .11, front - .01, w > .7 ? 2 : 1, c); break;
      case 'kyl': { const mm = M(c, { metalness: .55, roughness: .3 }); B(g, w - .01, h, d - .04, mm, 0, h / 2, -.02);
        B(g, w - .012, h * .62, .02, mm, 0, h - h * .31, front - .01); B(g, w - .012, h * .36, .02, mm, 0, h * .18, front - .01);
        B(g, .02, h * .4, .03, metalM(), w / 2 - .06, h - h * .3, front + .02); B(g, .02, h * .2, .03, metalM(), w / 2 - .06, h * .26, front + .02); break; }
      case 'koksoe': B(g, w - .1, .1, d - .35, '#1d1d1d', 0, .05, -.1); B(g, w - .04, h - .14, d - .3, c, 0, .1 + (h - .14) / 2, -.1);
        { const n = Math.max(2, Math.round(w / .6)), dw = (w - .06) / n, bz = -.1 - (d - .3) / 2;
          for (let i = 0; i < n; i++) { const x = -(w - .06) / 2 + dw * (i + .5); B(g, dw - .006, h - .2, .018, c, x, .12 + (h - .2) / 2, bz - .01); B(g, .012, .14, .02, metalM(), x + dw / 2 - .05, h - .2, bz - .025); } }
        B(g, w + .04, .05, d, c2 || '#e8e4dc', 0, h - .025, 0); break;
      case 'matbord': case 'soffbord': case 'skrivbord': {
        B(g, w, .04, d, c, 0, h - .02, 0); const lx = w / 2 - .06, lz = d / 2 - .06;
        for (const [x, z] of [[lx, lz], [-lx, lz], [lx, -lz], [-lx, -lz]]) B(g, .05, h - .04, .05, it.type === 'skrivbord' ? '#2b2b2b' : c, x, (h - .04) / 2, z); break; }
      case 'stol': case 'barstol': { const sh = it.type === 'barstol' ? .72 : .45;
        B(g, w, .05, d * .9, c, 0, sh, 0); const lx = w / 2 - .03, lz = d * .45 - .03;
        for (const [x, z] of [[lx, lz], [-lx, lz], [lx, -lz], [-lx, -lz]]) B(g, .03, sh, .03, c, x, sh / 2, z);
        B(g, w, h - sh - .02, .04, c, 0, sh + (h - sh) / 2, -d * .45 + .02); break; }
      case 'soffa': case 'fatolj': case 'utesoffa': {
        const n = it.type === 'fatolj' ? 1 : w > 2.1 ? 3 : 2, aw = .16, sw = (w - aw * 2) / n;
        for (const [x, z] of [[w / 2 - .06, d / 2 - .06], [-w / 2 + .06, d / 2 - .06], [w / 2 - .06, -d / 2 + .06], [-w / 2 + .06, -d / 2 + .06]]) B(g, .05, .08, .05, '#222', x, .04, z);
        B(g, w, .26, d, c, 0, .08 + .13, 0);
        for (let i = 0; i < n; i++) B(g, sw - .02, .13, d - .26, shade(c, 1.08), -w / 2 + aw + sw * (i + .5), .34 + .065, .1);
        B(g, w - aw * 2, h - .34, .22, c, 0, .34 + (h - .34) / 2, -d / 2 + .11);
        for (let i = 0; i < n; i++) B(g, sw - .04, h - .45, .14, shade(c, 1.12), -w / 2 + aw + sw * (i + .5), .47 + (h - .45) / 2 - .02, -d / 2 + .27);
        for (const s of [-1, 1]) B(g, aw, .62 - .08, d, c, s * (w / 2 - aw / 2), .08 + .27, 0);
        break; }
      case 'bokhylla': { B(g, w, h, .02, c, 0, h / 2, -d / 2 + .01); for (const s of [-1, 1]) B(g, .02, h, d, c, s * (w / 2 - .01), h / 2, 0);
        const n = Math.max(2, Math.round(h / .38)); let seed = it.id.charCodeAt(0) * 7 + 3; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const cols = ['#7a2e2e', '#2e4a7a', '#c9a227', '#2f5d50', '#ddd6c8', '#3b3b3b', '#a0704a'];
        for (let i = 0; i <= n; i++) { const y = i * (h - .02) / n + .01; B(g, w - .04, .02, d - .02, c, 0, y, .01);
          if (i < n) { let x = -w / 2 + .03; while (x < w / 2 - .08) { const bw = .025 + R() * .04, bh = .18 + R() * .1; if (R() > .15) B(g, bw, bh, d * .7, cols[(R() * cols.length) | 0], x + bw / 2, y + .01 + bh / 2, 0); x += bw + .003; } } }
        break; }
      case 'matta': B(g, w, .012, d, M(c, { roughness: 1 }), 0, .006, 0); break;
      case 'vaxt': C(g, w * .32, w * .26, .38, c, 0, .19, 0); for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(w * .38, 0), M('#3f7a3a', { flatShading: true }));
        m.position.set(Math.sin(i * 2.1) * w * .15, .5 + i * (h - .6) / 4, Math.cos(i * 2.1) * w * .15); m.castShadow = true; g.add(m); } break;
      case 'sang': case 'sang90': {
        B(g, w, .25, d, c, 0, .07 + .125, 0); for (const s of [-1, 1]) for (const t of [-1, 1]) B(g, .05, .07, .05, '#222', s * (w / 2 - .05), .035, t * (d / 2 - .05));
        B(g, w - .06, .2, d - .08, '#f4f2ee', 0, .32 + .1, .02);
        B(g, w - .02, .07, d * .64, c2 || '#e6ebf0', 0, .53, d * .17);
        B(g, w - .02, .3, .05, c2 || '#e6ebf0', 0, .37, d / 2 - .02 + .015);
        const np = w > 1.2 ? 2 : 1; for (let i = 0; i < np; i++) B(g, (w - .16) / np - .04, .12, .36, '#ffffff', -w / 2 + .08 + (w - .16) / np * (i + .5), .58, -d / 2 + .3);
        B(g, w + .02, 1.05, .08, c, 0, .525, -d / 2 + .04); break; }
      case 'nattduks': B(g, w, h - .06, d, c, 0, .06 + (h - .06) / 2, 0); for (const s of [-1, 1]) for (const t of [-1, 1]) B(g, .03, .06, .03, '#222', s * (w / 2 - .03), .03, t * (d / 2 - .03));
        B(g, w - .04, .002, .002, '#000', 0, h - .16, front + .001); B(g, .1, .012, .02, metalM(), 0, h - .09, front + .01); break;
      case 'garderob': B(g, w, h, d - .02, c, 0, h / 2, -.01); doors(g, w - .01, h - .02, .01, front - .01, Math.max(2, Math.round(w / .5)), c); break;
      case 'spegel': {
        B(g, w, h, .02, c, 0, h / 2, -d / 2 + .01);
        const mirror = new Reflector(new THREE.PlaneGeometry(w - .05, h - .05), { clipBias: .003, textureWidth: 512, textureHeight: Math.round(512 * h / w), color: 0xc0c4c8 });
        mirror.position.set(0, h / 2, -d / 2 + .022); g.add(mirror); ref.mirror = mirror; break; }
      case 'toalett': B(g, .34, .4, .45, c, 0, .2, .08); B(g, .38, .06, .52, c, 0, .43, .06); B(g, .38, .38, .18, c, 0, .62, -d / 2 + .09); B(g, .1, .015, .05, metalM(), 0, .82, -d / 2 + .09); break;
      case 'handfat': B(g, w, .45, d - .02, c2 || '#9a7550', 0, .35 + .225, -.01); B(g, w, .07, d, c, 0, h - .035, 0); B(g, w * .6, .004, d * .55, '#e0e4e6', 0, h + .001, .03);
        C(g, .012, .012, .16, metalM(), 0, h + .08, -d / 2 + .06); B(g, .02, .02, .1, metalM(), 0, h + .155, -d / 2 + .1); break;
      case 'badkar': B(g, w, h, d, c, 0, h / 2, 0); B(g, w - .12, .004, d - .12, '#dfe5e8', 0, h + .002, 0); C(g, .015, .015, .2, metalM(), -w / 2 + .1, h + .1, -d / 2 + .06); break;
      case 'dusch': { B(g, w, .05, d, '#f2f2f2', 0, .025, 0); const glass = M('#cfe8ef', { transparent: true, opacity: .22, roughness: .05, metalness: .1 });
        B(g, w, h - .05, .01, glass, 0, h / 2, d / 2); B(g, .01, h - .05, d, glass, -w / 2, h / 2, 0);
        C(g, .012, .012, h - .2, metalM(), w / 2 - .08, (h - .2) / 2 + .1, -d / 2 + .05); C(g, .1, .1, .02, metalM(), w / 2 - .2, h - .1, -d / 2 + .2); break; }
      case 'tvattmaskin': B(g, w - .01, h, d - .02, c, 0, h / 2, -.01); { const r = C(g, .2, .2, .03, M('#2a3238', { metalness: .4, roughness: .2 }), 0, h * .45, front); r.rotation.x = Math.PI / 2; } B(g, w - .05, .08, .01, '#d0d0d0', 0, h - .06, front); break;
      case 'taklampa': { const sh = .26;
        B(g, .012, h - sh, .012, '#111', 0, sh + (h - sh) / 2, 0);
        const shadeM = new THREE.MeshStandardMaterial({ color: new THREE.Color(c), roughness: .5, metalness: .3, side: THREE.DoubleSide });
        const cone = C(g, .05, w / 2, sh, shadeM, 0, sh / 2, 0, 28, true); cone.castShadow = false;
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(.05, 16, 12), new THREE.MeshStandardMaterial({ color: 0x777777 })); bulb.position.y = .06; g.add(bulb);
        ref.bulb = bulb; ref.lightY = .0; ref.power = 14; break; }
      case 'spot': { C(g, w / 2, w / 2, h, c, 0, h / 2, 0); const bulb = C(g, w / 2.6, w / 2.6, .005, new THREE.MeshStandardMaterial({ color: 0x777777 }), 0, -.001, 0); ref.bulb = bulb; ref.lightY = -.02; ref.power = 6;
        ref.aim = [0, -1, 0]; ref.beam = it.o?.beam || (it.lt ? 36 : 0); break; }
      case 'golvlampa': { C(g, .16, .18, .03, c, 0, .015, 0); C(g, .012, .012, h - .3, c, 0, (h - .3) / 2, 0);
        const sm = new THREE.MeshStandardMaterial({ color: new THREE.Color(c2), roughness: .9, side: THREE.DoubleSide, transparent: true, opacity: .96 });
        const s = C(g, .13, .2, .3, sm, 0, h - .15, 0, 28, true); s.castShadow = false; ref.shade = s; ref.lightY = h - .2; ref.power = 8; break; }
      case 'bordslampa': { C(g, .06, .08, .03, c, 0, .015, 0); C(g, .015, .015, h - .2, c, 0, (h - .2) / 2, 0);
        const sm = new THREE.MeshStandardMaterial({ color: new THREE.Color(c2), roughness: .9, side: THREE.DoubleSide });
        const s = C(g, .08, w / 2, .2, sm, 0, h - .1, 0, 24, true); s.castShadow = false; ref.shade = s; ref.lightY = h - .12; ref.power = 4; break; }
      case 'ledlist': { const vert = it.o?.vert, ld = it.o?.ldir;
        const strip = vert ? B(g, .012, h, .012, new THREE.MeshStandardMaterial({ color: 0x777777 }), 0, h / 2, 0) : B(g, w, .012, .012, new THREE.MeshStandardMaterial({ color: 0x777777 }), 0, 0, 0);
        strip.castShadow = false; ref.bulb = strip; ref.power = 4;
        if (ld) { ref.aim = ld; ref.beam = 150; ref.lightPos = [ld[0] * .02, (vert ? h / 2 : .006) + ld[1] * .02, ld[2] * .02]; } else ref.lightY = -.05;
        break; }
      case 'tv': { B(g, w, h, .035, '#0b0b0b', 0, h / 2, -d / 2 + .02);
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(w - .03, h - .03), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: .15, metalness: .2 }));
        scr.position.set(0, h / 2, -d / 2 + .039); g.add(scr); ref.screen = scr; break; }
      case 'tvbank': B(g, w, h - .1, d, c, 0, .1 + (h - .1) / 2, 0); for (let i = 0; i < 3; i++) B(g, w / 3 - .01, h - .14, .01, shade(c, 1.15), -w / 3 + i * w / 3, .12 + (h - .14) / 2, front + .001);
        for (const s of [-1, 1]) for (const t of [-1, 1]) B(g, .03, .1, .03, metalM(), s * (w / 2 - .05), .05, t * (d / 2 - .05)); break;
      case 'takskiva': {   // svävande innertak: o.pts = takets form (plan, relativt saken), o.holes = hål (t.ex. för en lucka)
        const pts = it.o?.pts || [], sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p.x, -p.y)));
        for (const hp of it.o?.holes || []) sh.holes.push(new THREE.Path(hp.map(p => new THREE.Vector2(p.x, -p.y))));
        const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false }), M(c, { roughness: .95 })); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; g.add(m); break; }
      case 'tvlucka': {   // lucka i taket med 65" tv och soundbar på ovansidan; fälls ned 105° när tv:n är på
        const P = new THREE.Group(); P.position.set(0, 0, -d / 2); g.add(P); ref.hatch = P;
        B(P, w - .006, .013, d - .006, M(c, { roughness: .95 }), 0, .0065, d / 2);
        const tvM = M('#0b0c0d', { roughness: .4, metalness: .2 }); B(P, 1.44, .03, .81, tvM, 0, .013 + .015, .03 + .405);
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.42, .79), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: .15, metalness: .2 }));
        scr.rotation.x = -Math.PI / 2; scr.position.set(0, .013 + .031, .03 + .405); P.add(scr); ref.screen = scr;
        B(P, 1.15, .07, .11, M('#141617', { roughness: .8 }), 0, .013 + .035, .03 + .81 + .03 + .055);
        for (const sx of [-1, 1]) B(g, .004, .004, d, M('#0b0f10'), sx * w / 2, 0, 0);   // skuggspalt runt luckan
        P.rotation.x = (it.state?.on ? 1 : 0) * 1.83; break; }
      case 'sangalkov': { sangalkov(g, it, c); break; }
      case 'sonos_arcultra': case 'sonos_era100': case 'sonos_era300': case 'sonos_five': case 'sonos_sub4': case 'sonos_submini': sonos(g, it, c || '#1d1d1d'); ref.cones = []; break;
      case 'hogtalare': case 'golvhogtalare': { B(g, w, h, d, c, 0, h / 2, 0); const cones = [];
        const n = it.type === 'golvhogtalare' ? 2 : 1;
        for (let i = 0; i < n; i++) { const cn = C(g, w * .32, w * .32, .02, M('#2c2c2c', { roughness: .4 }), 0, h * (n === 2 ? .3 + i * .25 : .35), front); cn.rotation.x = Math.PI / 2; cones.push(cn); }
        const tw = C(g, w * .12, w * .12, .02, metalM(), 0, h * .82, front); tw.rotation.x = Math.PI / 2; ref.cones = cones; break; }
      case 'soundbar': { B(g, w, h, d, c, 0, h / 2, 0); B(g, w - .02, h - .02, .005, M('#333', { roughness: 1 }), 0, h / 2, front + .001); ref.cones = []; break; }
      case 'altan': { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [M(c), M(c), floorMat('tra', c), M(c), M(c), M(c)]);
        m.position.y = h / 2; m.receiveShadow = m.castShadow = true; g.add(m);
        scaleTopUV(m.geometry, w, d); break; }
      case 'pool': { const cp = '#d9d4c8'; B(g, w, h, .2, cp, 0, h / 2, -d / 2 + .1); B(g, w, h, .2, cp, 0, h / 2, d / 2 - .1); B(g, .2, h, d, cp, -w / 2 + .1, h / 2, 0); B(g, .2, h, d, cp, w / 2 - .1, h / 2, 0);
        const water = B(g, w - .4, .02, d - .4, M(c, { roughness: .05, metalness: .1, emissive: new THREE.Color(c), emissiveIntensity: .25, transparent: true, opacity: .92 }), 0, .03, 0); water.castShadow = false; break; }
      case 'gang': { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [M(c), M(c), floorMat('klinker', c), M(c), M(c), M(c)]); m.position.y = h / 2; m.receiveShadow = true; g.add(m); scaleTopUV(m.geometry, w, d); break; }
      case 'trad': { C(g, .12, .18, h * .45, '#4a3020', 0, h * .225, 0, 8);
        for (const [x, y, z, s] of [[0, .62, 0, .5], [.25, .5, .15, .36], [-.22, .55, -.2, .38], [.05, .82, .05, .34]]) {
          const m = new THREE.Mesh(new THREE.IcosahedronGeometry(w * s, 1), M(shade(c, .9 + s * .3), { flatShading: true, roughness: .9 })); m.position.set(x * w, y * h, z * w); m.castShadow = true; m.receiveShadow = true; g.add(m); } break; }
      case 'trappa': { const n = Math.max(3, Math.round(h / .18)), rise = h / n, run = d / n;
        for (let i = 0; i < n; i++) B(g, w - .08, .045, run + .03, c, 0, (i + 1) * rise - .022, d / 2 - (i + .5) * run);
        const len = Math.hypot(d, h), ang = Math.atan2(h, d);
        for (const sx of [-1, 1]) { const st = B(g, .04, .25, len, c, sx * (w / 2 - .02), h / 2 - .05, 0); st.rotation.x = ang;
          const rail = B(g, .04, .04, len, c2 || '#1f2328', sx * (w / 2 - .02), h / 2 + .9, 0); rail.rotation.x = ang;
          for (let i = 0; i < n; i += 3) B(g, .02, .9, .02, c2 || '#1f2328', sx * (w / 2 - .02), (i + 1) * rise + .45, d / 2 - (i + .5) * run); }
        break; }
      case 'spiraltrappa': { const n = Math.max(6, Math.round(h / .19)), rise = h / n, turn = Math.PI * 2 * .9;
        C(g, .05, .05, h + .9, c2 || '#1f2328', 0, (h + .9) / 2, 0, 12);
        for (let i = 0; i < n; i++) { const a = i / n * turn, st = new THREE.Group(); st.rotation.y = -a; st.position.y = (i + 1) * rise - .02; g.add(st);
          B(st, w / 2 - .02, .04, .32, c, w / 4, 0, 0); B(st, .02, .9, .02, c2 || '#1f2328', w / 2 - .04, .45, 0); }
        break; }
      case 'vagglampa': { B(g, .1, .18, .02, c, 0, .12, -d / 2 + .01); B(g, .03, .03, .1, c, 0, .16, -d / 2 + .06);
        const bulb = B(g, .11, .16, .11, new THREE.MeshStandardMaterial({ color: 0x777777, transparent: true, opacity: .9 }), 0, .1, d / 2 - .06); bulb.castShadow = false;
        B(g, .13, .02, .13, c, 0, .19, d / 2 - .06); ref.bulb = bulb; ref.lightY = .1; ref.power = 5; break; }
      case 'gardin': {
        const rodT = it.rod || 'stang', hh = rodT === 'tak' ? Math.max(.5, curCeil - (it.elev || 0) - .005) : h, top = hh - .02;
        const z0 = it.gap != null ? -d / 2 + it.gap : 0, fz = new THREE.Group(); fz.position.z = z0; g.add(fz);
        if (rodT === 'stang') { const rod = C(fz, .012, .012, w + .14, c2 || '#3a3a3a', 0, top, 0, 10); rod.rotation.z = Math.PI / 2;
          for (const sx of [-1, 1]) { const k = new THREE.Mesh(new THREE.SphereGeometry(.025, 10, 8), M(c2 || '#3a3a3a', { metalness: .5, roughness: .4 })); k.position.set(sx * (w / 2 + .07), top, 0); fz.add(k); } }
        else if (rodT === 'skena') B(fz, w + .04, .025, .05, c2 || '#f2f2f0', 0, top + .005, 0);
        else if (rodT === 'tak') B(fz, w + .1, .03, .06, c2 || '#f2f2f0', 0, hh - .015, 0);
        const cf = curtainFabric(fz, { ...it, color: c }, w, hh - .06), panels = cf.panels, sides = cf.sides;
        ref.curtains = panels; ref.cw = w; ref.single = sides === 1; break; }
      case 'skena': { const hh = curCeil - (it.elev || 0), pts = it.pts.map(p => ({ x: p.x - it.x, y: p.y - it.y })), tc = c || '#f2f2f0';
        for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], L = Math.hypot(b.x - a.x, b.y - a.y); const m = B(g, L + .03, .03, .06, tc, (a.x + b.x) / 2, hh - .015, (a.y + b.y) / 2); m.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x); }
        ref.tracks = [];
        const L = pts.slice(1).reduce((a, b, i) => a + Math.hypot(b.x - pts[i].x, b.y - pts[i].y), 0);
        const lim = curH ? trackLimits(curH, it, pts, L, hh - .06) : null;
        for (const p of it.panels || []) { const tr = trackFabric(g, pts, L, p, curH ? curtainParts(curH, it, p).map(q => ({ ...q, anchor: q.anchor })) : [], hh - .06); tr.lim = lim;
          tr.meshes.forEach(m => m.userData.pick = { type: 'panel', id: it.id, pid: p.id }); tr.pid = p.id; tr.cur = tr.target = p.pos || 0; updateTrackFabric(tr); ref.tracks.push(tr); }
        break; }
      case 'element': { const n = Math.max(4, Math.round(w / .05));
        for (let i = 0; i < n; i++) B(g, .03, h, d * .7, c, -w / 2 + (i + .5) * w / n, h / 2, 0);
        B(g, w, .03, d * .8, c, 0, h - .015, 0); C(g, .012, .012, .15, metalM(), -w / 2 + .05, -.075, 0); C(g, .012, .012, .15, metalM(), w / 2 - .05, -.075, 0); break; }
      case 'handdukstork': { for (const sx of [-1, 1]) C(g, .015, .015, h, M(c, { metalness: .8, roughness: .25 }), sx * (w / 2 - .02), h / 2, 0);
        for (let i = 0; i < 8; i++) { const r = C(g, .01, .01, w - .04, M(c, { metalness: .8, roughness: .25 }), 0, .05 + i * (h - .1) / 7, 0); r.rotation.z = Math.PI / 2; } break; }
      case 'tavla': { B(g, w, h, d, c, 0, h / 2, 0); B(g, w - .08, h - .08, .005, M(c2 || '#c96f4a', { roughness: .9 }), 0, h / 2, d / 2 + .002);
        B(g, (w - .08) * .5, (h - .08) * .35, .006, M('#2f5d50', { roughness: .9 }), -(w - .08) * .15, h * .38, d / 2 + .004);
        const sun = C(g, h * .08, h * .08, .008, M('#f2d27a'), (w - .08) * .22, h * .68, d / 2 + .004, 18); sun.rotation.x = Math.PI / 2; break; }
      case 'hylla': { B(g, w, h, d, c, 0, h / 2, 0); for (const sx of [-1, 1]) B(g, .02, .12, d * .7, '#2b2b2b', sx * (w / 2 - .12), -.06, -d * .15);
        let sd = 11; const Rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647; const cols = ['#7a2e2e', '#2e4a7a', '#c9a227', '#ddd6c8', '#2f5d50'];
        let x = -w / 2 + .05; while (x < w / 2 - .25) { const bw = .03 + Rr() * .03, bh = .16 + Rr() * .08; B(g, bw, bh, d * .7, cols[(Rr() * 5) | 0], x, h + bh / 2, 0); x += bw + .004; }
        const v = C(g, .05, .04, .12, '#c9c2b6', w / 2 - .12, h + .06, 0, 12); break; }
      case 'uttag': case 'brytare': if (it.o?.vinklad) {   // Exxact vinklad dosa i hörnet mellan vägg och överskåp: uttagen sitter bredvid varandra på den sneda framsidan
        const fack = it.o?.fack || ['uttag'], pm = M(c, { roughness: .35 }), ins = M(shade(c, .9), { roughness: .5 }), z0 = -d / 2, hyp = Math.hypot(h, d);
        const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(0, h); sh.lineTo(-d, h); sh.closePath();            // (−z, y): vid väggen nere, uppe mot skåpet, ut under skåpet
        const pr = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false }), pm); pr.rotation.y = Math.PI / 2; pr.position.set(-w / 2, 0, z0); pr.castShadow = pr.receiveShadow = true; g.add(pr);
        const F = new THREE.Group(); F.position.set(0, h / 2, z0 + d / 2); F.rotation.x = Math.atan2(d, h); g.add(F);   // framsidan vänd snett nedåt-framåt
        B(F, w - .006, hyp - .006, .003, M(c, { roughness: .3 }), 0, 0, .0015);
        fack.forEach((f, i) => { const cx = (i - (fack.length - 1) / 2) * .071, z = .004;
          if (f === 'uttag') { const r = C(F, .02, .02, .004, ins, 0, 0, 0, 32); r.rotation.x = Math.PI / 2; r.position.set(cx, 0, z);
            for (const sx of [-1, 1]) { const hl = C(F, .0026, .0026, .003, M('#1b1b1b'), 0, 0, 0, 12); hl.rotation.x = Math.PI / 2; hl.position.set(cx + sx * .0095, 0, z + .001); }
            for (const sy of [-1, 1]) B(F, .009, .003, .003, metalM(), cx, sy * .017 - .0015, z + .0005); }
          else B(F, .058, .058, .005, M(c, { roughness: .28 }), cx, 0, z); });
        break; } else {   // Schneider Exxact-stil: vit ram, fack staplade nerifrån och upp
        const fack = it.o?.fack || [it.type === 'uttag' ? 'uttag' : 'knapp'], pitch = .071, pm = M(c, { roughness: .35 }), ins = M(shade(c, .9), { roughness: .5 });
        B(g, w, h, d * .5, pm, 0, h / 2, -d * .25); B(g, w - .008, h - .008, d * .5, pm, 0, h / 2, d * .25);
        fack.forEach((f, i) => { const cy = .043 + i * pitch, z = d / 2;
          if (f === 'uttag') { const r = C(g, .02, .02, .004, ins, 0, cy, z, 32); r.rotation.x = Math.PI / 2; r.position.set(0, cy, z);
            for (const sx of [-1, 1]) { const hl = C(g, .0026, .0026, .003, M('#1b1b1b'), 0, 0, 0, 12); hl.rotation.x = Math.PI / 2; hl.position.set(sx * .0095, cy, z + .001); }
            for (const sy of [-1, 1]) B(g, .009, .003, .003, metalM(), 0, cy + sy * .017, z + .0005); }
          else if (f === 'knapp' || f === 'dubbelknapp') { B(g, .058, .058, .005, M(c, { roughness: .28 }), 0, cy, z + .0015);
            if (f === 'dubbelknapp') B(g, .0012, .058, .0055, M(shade(c, .8)), 0, cy, z + .0016); } });
        break; }
      case 'takuttag': { C(g, w / 2, w / 2, h * .7, M(c, { roughness: .4 }), 0, h * .3, 0, 28); C(g, .008, .008, h * .3, M('#bdbdbd'), 0, 0, 0, 10); break; }
      case 'lucka': { B(g, w, h, d, M(c, { roughness: .4 }), 0, h / 2, 0); for (const [lw, lh, lx, ly] of [[w - .02, .002, 0, .01], [w - .02, .002, 0, h - .01], [.002, h - .02, -w / 2 + .01, h / 2], [.002, h - .02, w / 2 - .01, h / 2]])
        B(g, lw, lh, .002, M(shade(c, .82)), lx, ly, d / 2 + .001); break; }
      case 'brandvarnare': { C(g, w / 2, w / 2, h, c, 0, h / 2, 0, 20); const led = new THREE.Mesh(new THREE.SphereGeometry(.006, 6, 6), M('#ff2222', { emissive: 0xff2222, emissiveIntensity: 2 })); led.position.set(.02, -.001, 0); g.add(led); break; }
      case 'gran': { C(g, .1, .15, h * .2, '#4a3020', 0, h * .1, 0, 8);
        for (let i = 0; i < 4; i++) { const r = w / 2 * (1 - i * .2), ch = h * .38, m = new THREE.Mesh(new THREE.ConeGeometry(r, ch, 9), M(shade(c, .9 + i * .06), { flatShading: true, roughness: .9 }));
          m.position.y = h * .2 + i * h * .18 + ch / 2; m.castShadow = m.receiveShadow = true; g.add(m); } break; }
      case 'frukttrad': { C(g, .08, .12, h * .4, '#5a3a24', 0, h * .2, 0, 8);
        const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(w * .45, 1), M(c, { flatShading: true, roughness: .9 })); crown.position.y = h * .68; crown.scale.y = .8; crown.castShadow = true; g.add(crown);
        let sd = 7; const Rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 18; i++) { const a = Rr() * 6.28, b = Rr() * 3.14, r = w * .45; const ap = new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 6), M('#c0392b', { roughness: .4 }));
          ap.position.set(Math.cos(a) * Math.sin(b) * r, h * .68 + Math.cos(b) * r * .8, Math.sin(a) * Math.sin(b) * r); g.add(ap); } break; }
      case 'hack': { const n = Math.max(1, Math.round(w / .5));
        for (let i = 0; i < n; i++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(.5, 1), M(shade(c, .9 + (i % 3) * .07), { flatShading: true, roughness: .95 }));
          m.position.set(-w / 2 + (i + .5) * w / n, h / 2, 0); m.scale.set(w / n * 1.3, h, d * 1.6); m.castShadow = m.receiveShadow = true; g.add(m); } break; }
      case 'rabatt': { B(g, w, .12, d, '#8a8178', 0, .06, 0); B(g, w - .08, .02, d - .08, c, 0, .12, 0);
        const cols = ['#e84393', '#fdcb6e', '#e17055', '#a29bfe', '#ffffff']; let sd = 3; const Rr = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < Math.round(w * d * 40); i++) { const x = (Rr() - .5) * (w - .15), z = (Rr() - .5) * (d - .15), sh = .08 + Rr() * .15;
          B(g, .01, sh, .01, '#3d6b34', x, .13 + sh / 2, z); const f = new THREE.Mesh(new THREE.SphereGeometry(.035, 6, 5), M(cols[(Rr() * 5) | 0])); f.position.set(x, .13 + sh, z); g.add(f); } break; }
      case 'utekruka': { C(g, w * .45, w * .35, .5, c, 0, .25, 0, 16); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(w * .35, 1), M('#3f7a3a', { flatShading: true }));
          m.position.set(Math.sin(i * 2.1) * w * .12, .55 + i * (h - .6) / 3, Math.cos(i * 2.1) * w * .12); m.castShadow = true; g.add(m); } break; }
      case 'parasoll': { C(g, .25, .3, .08, '#555', 0, .04, 0); C(g, .025, .025, h, '#ddd', 0, h / 2, 0);
        const can = new THREE.Mesh(new THREE.ConeGeometry(w / 2, .5, 8, 1, true), new THREE.MeshStandardMaterial({ color: new THREE.Color(c), roughness: .9, side: THREE.DoubleSide }));
        can.position.y = h - .2; can.castShadow = true; g.add(can); break; }
      case 'solstol': { for (const s of [-1, 1]) for (const t of [-1, 1]) B(g, .04, .25, .04, c, s * (w / 2 - .04), .125, t * (d / 2 - .1));
        B(g, w, .04, d * .68, c, 0, .27, d * .16); B(g, w - .04, .06, d * .66, c2 || '#e8e2d6', 0, .32, d * .16);
        const back = B(g, w - .04, .06, d * .34, c2 || '#e8e2d6', 0, .45, -d * .3); back.rotation.x = .7; break; }
      case 'utebord': { B(g, w, .04, d, c, 0, h - .02, 0); for (const s of [-1, 1]) B(g, .06, h - .04, d - .1, c, s * (w / 2 - .12), (h - .04) / 2, 0); break; }
      case 'buske': { for (const [x, z, s] of [[0, 0, .5], [.25, .1, .35], [-.2, -.15, .38]]) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(w * s, 1), M(c, { flatShading: true, roughness: .9 }));
        m.position.set(x * w, h * .45, z * w); m.scale.y = h / w * 1.1; m.castShadow = true; g.add(m); } break; }
      case 'utelampa': { C(g, .05, .06, h - .12, c, 0, (h - .12) / 2, 0); const bulb = C(g, .065, .065, .12, new THREE.MeshStandardMaterial({ color: 0x777777 }), 0, h - .06, 0); C(g, .08, .08, .02, c, 0, h + .01, 0);
        ref.bulb = bulb; ref.lightY = h - .06; ref.power = 3; break; }
      case 'staket': { const n = Math.max(2, Math.round(w / .14)); for (let i = 0; i < n; i++) B(g, .09, h, .02, c, -w / 2 + (i + .5) * w / n, h / 2, 0); for (const y of [.2, h - .2]) B(g, w, .06, .04, shade(c, .85), 0, y, -.03); break; }
      case 'grill': { B(g, w, .35, d, c, 0, .75, 0); const lid = C(g, d / 2, d / 2, w, c, 0, .92, 0, 20); lid.rotation.z = Math.PI / 2; lid.scale.set(1, 1, .7);
        for (const s of [-1, 1]) for (const t of [-1, 1]) B(g, .03, .58, .03, c, s * (w / 2 - .05), .29, t * (d / 2 - .05)); B(g, w + .3, .02, d * .8, '#555', 0, .7, 0); break; }
      case 'bil': { const pm = M(c, { metalness: .6, roughness: .25 }); B(g, w, .55, d, pm, 0, .2 + .275, 0); B(g, w - .1, .08, d - .05, pm, 0, .78, .1);
        const cab = B(g, w - .16, .5, d * .5, M('#151b22', { metalness: .4, roughness: .1 }), 0, 1.06, -.15); cab.scale.x = 1;
        B(g, w - .2, .04, d * .48, pm, 0, 1.33, -.15);
        for (const [x, z] of [[w / 2 - .12, d / 2 - .8], [-w / 2 + .12, d / 2 - .8], [w / 2 - .12, -d / 2 + .75], [-w / 2 + .12, -d / 2 + .75]]) {
          const wh = C(g, .33, .33, .24, '#111', x, .33, z, 24); wh.rotation.z = Math.PI / 2; const rim = C(g, .2, .2, .25, metalM(), x, .33, z, 16); rim.rotation.z = Math.PI / 2; }
        for (const s of [-1, 1]) { B(g, .35, .08, .02, M('#fff', { emissive: 0xffffff, emissiveIntensity: .6 }), s * (w / 2 - .3), .6, d / 2 + .005); B(g, .35, .06, .02, M('#c22', { emissive: 0xff2222, emissiveIntensity: .5 }), s * (w / 2 - .3), .65, -d / 2 - .005); }
        break; }
      default: B(g, w, h, d, c, 0, h / 2, 0);
    }
    if (cat.dev === 'light') {
      if (ref.aim && ref.beam) {   // riktat ljus: spotlight nedåt med rätt spridning, LED-list som lyser åt sitt håll
        const L = new THREE.SpotLight(0xffb978, 0, 7, Math.min(1.45, ref.beam * 1.5 / 2 * Math.PI / 180), ref.beam > 90 ? 1 : .55, 2), p0 = ref.lightPos || [0, ref.lightY ?? 0, 0];
        L.position.set(...p0); L.target.position.set(p0[0] + ref.aim[0], p0[1] + ref.aim[1], p0[2] + ref.aim[2]); g.add(L, L.target); ref.light = L;
      } else { const L = new THREE.PointLight(0xffb978, 0, it.type === 'utelampa' ? 6 : 9, 2); L.position.y = ref.lightY ?? h / 2; g.add(L); ref.light = L; }
      if (it.lt) { ref.rgb = lightRGB(it); ref.power = power(it) * (ref.beam && ref.beam < 90 ? 1.6 : 1); }
    }
    if (cat.dev === 'tv') { const L = new THREE.PointLight(0x7aa7ff, 0, 4, 2); L.position.set(0, h / 2, front + .3); g.add(L); ref.light = L; ref.power = 2; }
    handleC = null; g.position.set(it.x, it.elev || 0, it.y); g.rotation.y = -it.rot * Math.PI / 180;
    g.traverse(o => { if (!o.userData.pick) o.userData.pick = { type: 'item', id: it.id }; });
    return ref;
  }
  function scaleTopUV(geo, w, d) { const uv = geo.attributes.uv; for (let i = 8; i < 12; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * d); uv.needsUpdate = true; }

  // Rullgardin/persienn: hänger från (x, top) och täcker bredd bw, höjd bh
  function makeBlind(parent, o, ref, bw, bh, x, top, z) {
    const bg = new THREE.Group(); bg.position.set(x, top, z); parent.add(bg);
    const roll = C(bg, .03, .03, bw + .04, o.blindColor, 0, -.03, 0, 12); roll.rotation.z = Math.PI / 2;
    let cloth;
    if (o.blind === 'persienn') { cloth = new THREE.Group(); const n = Math.round(bh / .05);
      for (let i = 0; i < n; i++) { const sl = B(cloth, bw, .004, .045, o.blindColor, 0, -(i + .5) * .05, 0); sl.rotation.x = .5; }
      ref.slats = cloth.children; }
    else cloth = B(bg, bw, 1, .006, M(o.blindColor, { roughness: 1, side: THREE.DoubleSide }), 0, -.5, 0);
    bg.add(cloth); ref.cloth = cloth; ref.blindH = bh; ref.blindG = bg; bg.traverse(q => q.userData.pick = { type: 'blind', id: o.id });
    return bg;
  }
  // ---------- väggar, dörrar, fönster ----------
  // Hörn: räkna ut var väggarnas sidor möts (gering), så att hörn och T-korsningar blir släta.
  function wallJoints(walls) {
    const nodes = new Map(), key = p => Math.round(p.x * 1000) + ',' + Math.round(p.y * 1000), out = new Map();
    for (const w of walls) { const L = wallLen(w); if (L < .01) continue; const ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L;
      for (const end of ['a', 'b']) { const d = end === 'a' ? { x: ux, y: uy } : { x: -ux, y: -uy }, k = key(w[end]);
        if (!nodes.has(k)) nodes.set(k, []); nodes.get(k).push({ w, end, d, ang: Math.atan2(d.y, d.x) }); } }
    const meet = (side, t, d, o, oSide) => { // vår kant (side ±1) mot grannens kant
      const nO = oSide > 0 ? { x: -o.d.y, y: o.d.x } : { x: o.d.y, y: -o.d.x }, nS = side > 0 ? { x: -d.y, y: d.x } : { x: d.y, y: -d.x };
      const rx = nO.x * o.w.t / 2 - nS.x * t, ry = nO.y * o.w.t / 2 - nS.y * t, cr = d.x * o.d.y - d.y * o.d.x;
      if (Math.abs(cr) < 1e-3) return 0;
      const sv = (rx * o.d.y - ry * o.d.x) / cr, lim = Math.max(t, o.w.t / 2) * 4; return Math.max(-lim, Math.min(lim, sv)); };
    for (const list of nodes.values()) { list.sort((p, q) => p.ang - q.ang); const n = list.length;
      for (let i = 0; i < n; i++) { const e = list[i], t = e.w.t / 2; let sL = 0, sR = 0;
        if (n > 1) { sL = meet(1, t, e.d, list[(i + 1) % n], -1); sR = meet(-1, t, e.d, list[(i - 1 + n) % n], 1); }
        const j = out.get(e.w.id) || {}, L = wallLen(e.w);
        if (e.end === 'a') { j.P0 = sL; j.N0 = sR; } else { j.N1 = L - sL; j.P1 = L - sR; }
        out.set(e.w.id, j); } }
    return out;
  }
  // Prisma (vägg-bit) från en polygon i väggens lokala (x längs väggen, z tvärs), med material per sida.
  function prism(g, poly, y0, y1, t2, mats) {
    let area = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; area += a.x * b.z - b.x * a.z; }
    if (area < 0) poly = poly.slice().reverse();
    const pos = [], uv = [], groups = []; let mi;
    const push = (m, verts, uvs) => { const start = pos.length / 3; verts.forEach(v => pos.push(...v)); uvs.forEach(u => uv.push(...u)); groups.push([start, verts.length, m]); };
    const tri = THREE.ShapeUtils.triangulateShape(poly.map(p => new THREE.Vector2(p.x, p.z)), []);
    const top = [], tuv = [], bot = [], buv = [];
    for (const [a, b, c] of tri) { for (const k of [a, c, b]) { top.push([poly[k].x, y1, poly[k].z]); tuv.push([poly[k].x, poly[k].z]); }
      for (const k of [a, b, c]) { bot.push([poly[k].x, y0, poly[k].z]); buv.push([poly[k].x, poly[k].z]); } }
    push(3, top, tuv); push(0, bot, buv);
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], len = Math.hypot(b.x - a.x, b.z - a.z); if (len < 1e-5) continue;
      mi = Math.abs(a.z - t2) < 1e-4 && Math.abs(b.z - t2) < 1e-4 ? 1 : Math.abs(a.z + t2) < 1e-4 && Math.abs(b.z + t2) < 1e-4 ? 2 : 0;
      const ua = mi ? a.x : 0, ub = mi ? b.x : len;
      push(mi, [[a.x, y0, a.z], [b.x, y1, b.z], [b.x, y0, b.z], [a.x, y0, a.z], [a.x, y1, a.z], [b.x, y1, b.z]], [[ua, y0], [ub, y1], [ub, y0], [ua, y0], [ua, y1], [ub, y1]]); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    groups.forEach(([s0, c, m]) => geo.addGroup(s0, c, m)); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mats); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); return mesh;
  }

  // ---------- väggar, dörrar, fönster ----------
  let joints = new Map();
  function buildWall(h, w, H) {
    const L = wallLen(w); if (L < .01) return;
    const g = new THREE.Group(); g.position.set(w.a.x, 0, w.a.y); g.rotation.y = Math.atan2(-(w.b.y - w.a.y), w.b.x - w.a.x);
    const t = w.t, t2 = t / 2, base = w.color || '#eeebe5', mE = M(base, { roughness: .92 }), cap = M('#3a3a3a');
    const mats = [mE, wallMat(w.matP, w.colorP || base), wallMat(w.matN, w.colorN || base), mE];
    const capMats = [mE, mats[1], mats[2], cap];
    const j = joints.get(w.id) || {}, P0 = j.P0 ?? 0, N0 = j.N0 ?? 0, P1 = j.P1 ?? L, N1 = j.N1 ?? L;
    const ops = h.openings.filter(o => o.wall === w.id).sort((a, b) => a.t - b.t);
    const piece = (x0, x1, y0, y1, isStart, isEnd) => { if (x1 - x0 < .005 && !isStart && !isEnd || y1 - y0 < .005) return;
      const poly = [];
      if (isStart) poly.push({ x: N0, z: -t2 }, { x: 0, z: 0 }, { x: P0, z: t2 }); else poly.push({ x: x0, z: -t2 }, { x: x0, z: t2 });
      if (isEnd) poly.push({ x: P1, z: t2 }, { x: L, z: 0 }, { x: N1, z: -t2 }); else poly.push({ x: x1, z: t2 }, { x: x1, z: -t2 });
      const m = prism(g, poly, y0, y1, t2, Math.abs(y1 - H) < .001 ? capMats : mats); m.userData.pick = { type: 'wall', id: w.id }; };
    let cur = 0, first = true;
    for (const o of ops) { const s = o.t - o.w / 2, e = o.t + o.w / 2; if (s > cur + .001 || first) piece(cur, s, 0, H, first, false); first = false; cur = Math.max(cur, e);
      piece(s, e, 0, Math.min(o.sill, H), false, false); if (o.sill + o.h < H) piece(s, e, o.sill + o.h, H, false, false); }
    piece(cur, L, 0, H, first, true);
    layer.add(g);
    for (const o of ops) buildOpening(h, w, o, g, H);
    trims(h, w, g, L, H, ops, { P0, P1, N0, N1 });
  }
  // golvlister längs väggarna (inte i rum med kakel) och dörrfoder runt dörrarna – bara på sidor som vetter in mot ett rum
  const trimM = (c = '#f4f4f2') => M(c, { roughness: .5 });
  function trims(h, w, g, L, H, ops, ends) {
    const t2 = w.t / 2, ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, nx = -uy, ny = ux;
    const roomAtSide = sg => { const off = t2 + .12; for (const f of [.2, .5, .8]) { const q = { x: w.a.x + ux * L * f + sg * nx * off, y: w.a.y + uy * L * f + sg * ny * off };
      const r = h.rooms.find(r => !r.outdoor && !r.hidden && inPoly(q, r.pts)); if (r) return r; } return null; };
    const doors = ops.filter(o => o.kind === 'door');
    for (const [sg, k] of [[1, 'P'], [-1, 'N']]) {
      const room = roomAtSide(sg); if (!room) continue; const z = sg * (t2 + .006);
      const tc = room.trim === 'vagg' ? (w['color' + k] || w.color || '#eeebe5') : '#f4f4f2';   // foder och lister: vita, eller målade i väggens kulör
      // dörrfoder: 70 mm brett, 12 mm tjockt, runt öppningen
      for (const o of doors) { const fh = Math.min(o.h + .07, H), x0 = o.t - o.w / 2 - .035, x1 = o.t + o.w / 2 + .035;
        B(g, .07, fh, .012, trimM(tc), x0, fh / 2, z); B(g, .07, fh, .012, trimM(tc), x1, fh / 2, z);
        if (H >= o.h + .07) B(g, o.w + .14, .07, .012, trimM(tc), o.t, o.h + .035, z); }
      // golvlist: 56 mm hög, 12 mm tjock, från hörn till hörn men inte över dörrarna
      if (w['mat' + k] === 'kakel' || room.style === 'kakel') continue;
      let segs = [[ends[k + '0'] ?? 0, ends[k + '1'] ?? L]];
      for (const o of doors) { const a = o.t - o.w / 2 - .07, b = o.t + o.w / 2 + .07; segs = segs.flatMap(([s, e]) => b <= s || a >= e ? [[s, e]] : [[s, a], [b, e]].filter(([p, q]) => q - p > .02)); }
      for (const [s, e] of segs) { const m = B(g, e - s, .056, .012, trimM(tc), (s + e) / 2, .028, z); m.castShadow = false; }
    }
  }
  // Dörrhandtag som i lägenheten: rostfritt L-handtag på rund roset, liten roset under (innerdörrar).
  // Ytterdörren: smal långskylt med handtag och cylinder, runt vred ovanför på insidan och titthål.
  function doorHardware(pv, o, dir, lw, lh, inSg) {
    const sm = handleC ? metalM() : M('#c3c6c9', { metalness: .9, roughness: .25 }), hx = dir * (lw - .065), Y = 1.0, front = o.key === 'ytterdorr' || /ytterd/i.test(o.name || '');
    const disc = (r, t, x, y, z, sz, m = sm) => { const c = C(pv, r, r, t, m, 0, 0, 0, 28); c.rotation.x = Math.PI / 2; c.position.set(x, y, z + sz * t / 2); return c; };
    for (const sz of [1, -1]) { const f = sz * (o.glass ? .025 : .02);   // dörrbladets två sidor
      if (front) { B(pv, .042, .25, .008, sm, hx, Y - .06, f + sz * .004);   // långskylt
        disc(.011, .004, hx, Y - .14, f + sz * .008, sz, M('#8d9196', { metalness: .9, roughness: .35 }));   // cylinder
        if (sz === inSg) { disc(.024, .008, hx, Y + .27, f, sz); const k = C(pv, .009, .009, .03, sm, 0, 0, 0, 16); k.rotation.x = Math.PI / 2; k.position.set(hx, Y + .27, f + sz * .023);   // vred
          const kb = new THREE.Mesh(new THREE.SphereGeometry(.019, 20, 14), sm); kb.scale.z = .7; kb.position.set(hx, Y + .27, f + sz * .042); pv.add(kb); } }
      else { disc(.026, .008, hx, Y, f, sz); disc(.021, .006, hx, Y - .075, f, sz);   // roset och liten roset under
        B(pv, .003, .012, .002, M('#55595e', { metalness: .6, roughness: .5 }), hx, Y - .075, f + sz * .0065); }
      const z0 = f + sz * (front ? .012 : .008), neck = C(pv, .0095, .0095, .055, sm, 0, 0, 0, 18); neck.rotation.x = Math.PI / 2; neck.position.set(hx, Y, z0 + sz * .0275);   // handtagets hals ut från dörren
      const L = .13, lev = C(pv, .0095, .0095, L, sm, 0, 0, 0, 18); lev.rotation.z = Math.PI / 2; lev.position.set(hx - dir * L / 2, Y, z0 + sz * .055);   // själva handtaget, mot gångjärnssidan
      const elbow = new THREE.Mesh(new THREE.SphereGeometry(.0095, 16, 12), sm); elbow.position.set(hx, Y, z0 + sz * .055); pv.add(elbow);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(.0095, 16, 12), sm); tip.position.set(hx - dir * L, Y, z0 + sz * .055); pv.add(tip); }
    if (front) { disc(.009, .004, dir * lw / 2, 1.55, .02, 1, sm); disc(.009, .004, dir * lw / 2, 1.55, -.02, -1, sm); }   // titthål
  }
  function buildOpening(h, w, o, g, H) {
    handleC = o.handleColor || null;
    const t = w.t, fd = o.depth || t + .02, ref = { o }, s = o.t - o.w / 2, e = o.t + o.w / 2, top = o.sill + o.h; const fm = M(o.color || '#ffffff', { roughness: .5 });
    const pickIt = m => { m.traverse(x => x.userData.pick = { type: 'opening', id: o.id }); return m; };
    if (top > H + .01 && o.kind !== 'hole') { /* lågt snitt: visa bara den nedre delen */ }
    const vis = Math.min(top, H);
    if (o.kind === 'window') {
      const f = .05;
      [[s + f / 2, o.sill + o.h / 2, f, o.h], [e - f / 2, o.sill + o.h / 2, f, o.h]].forEach(([x, y, ww, hh]) => { if (o.sill < H) pickIt(B(g, ww, Math.min(hh, H - o.sill), fd, fm, x, o.sill + Math.min(hh, H - o.sill) / 2, 0)); });
      if (o.sill < H) pickIt(B(g, o.w, f, fd, fm, o.t, o.sill + f / 2, 0));
      if (top <= H) pickIt(B(g, o.w, f, fd, fm, o.t, top - f / 2, 0));
      const gh = Math.max(0, Math.min(o.h - f * 2, H - o.sill - f));
      if (gh > .01) { // fönsterbågar som går att öppna inåt
        const n = o.panes || (o.w > 1.0 ? 2 : 1), sw = (o.w - f * 2) / n, sgn = insideSign(h, w, o), sf = .035, gm = M('#9fc3d6', { transparent: true, opacity: .25, roughness: .05, metalness: .2 });
        const th = o.transom && gh > .6 ? Math.min(.45, gh * .3) : 0, sh = gh - th;
        if (th) { pickIt(B(g, o.w - f * 2, f, fd * .9, fm, o.t, o.sill + f + sh + f / 2, 0));   // överljus: fast ruta
          const tg = new THREE.Mesh(new THREE.BoxGeometry(o.w - f * 2, th - f, .01), gm); tg.position.set(o.t, o.sill + f + sh + f + (th - f) / 2, 0); tg.castShadow = false; g.add(pickIt(tg));
          if (o.grid && o.grid !== 'none') for (let i = 1; i < n * (o.grid === 'sprojs' ? 2 : 1); i++) pickIt(B(g, .02, th - f, .025, fm, s + f + i * (o.w - f * 2) / (n * (o.grid === 'sprojs' ? 2 : 1)), o.sill + f + sh + f + (th - f) / 2, 0)); }
        ref.sashes = [];
        const ot = o.openType || 'sido';
        for (let i = 0; i < n; i++) { const left = i < n / 2 || n === 1, dir = left ? 1 : -1, x0 = s + f + i * sw, base = o.sill + f;
          const inner = new THREE.Group(), pv = new THREE.Group(); pv.add(inner); g.add(pv);
          B(inner, sf, sh, .04, fm, -sw / 2 + sf / 2, sh / 2, 0); B(inner, sf, sh, .04, fm, sw / 2 - sf / 2, sh / 2, 0);
          B(inner, sw, sf, .04, fm, 0, sf / 2, 0); B(inner, sw, sf, .04, fm, 0, sh - sf / 2, 0);
          const glass = new THREE.Mesh(new THREE.BoxGeometry(sw - sf * 2, sh - sf * 2, .01), gm); glass.position.set(0, sh / 2, 0); glass.castShadow = false; inner.add(glass);
          if (o.grid === 'kors') { B(inner, .022, sh - sf * 2, .028, fm, 0, sh / 2, 0); B(inner, sw - sf * 2, .022, .028, fm, 0, sh * .58, 0); }
          if (o.grid === 'sprojs') { B(inner, .02, sh - sf * 2, .026, fm, 0, sh / 2, 0); for (const k of [1 / 3, 2 / 3]) B(inner, sw - sf * 2, .02, .026, fm, 0, sf + (sh - sf * 2) * k, 0); }
          if (ot === 'sido') { B(inner, .015, .12, .03, metalM(), dir * (sw / 2 - .06), sh / 2, sgn * .03);
            pv.position.set(left ? x0 : x0 + sw, base, 0); inner.position.x = dir * sw / 2; ref.sashes.push({ g: pv, axis: 'y', sign: left ? -sgn : sgn, max: 1.1 }); }
          else if (ot === 'sving') { B(inner, .12, .015, .03, metalM(), 0, .07, sgn * .03);
            pv.position.set(x0 + sw / 2, base + sh / 2, 0); inner.position.y = -sh / 2; ref.sashes.push({ g: pv, axis: 'x', sign: sgn, max: .9 }); }
          else if (ot === 'tipp') { B(inner, .12, .015, .03, metalM(), 0, sh - .07, sgn * .03);
            pv.position.set(x0 + sw / 2, base, 0); ref.sashes.push({ g: pv, axis: 'x', sign: sgn, max: .3 }); }
          else { pv.position.set(x0 + sw / 2, base, 0); }
          pickIt(pv); } }
      if (o.sill > .3 && o.sill < H) pickIt(B(g, o.w + .06, .03, t + .06, '#e8e8e8', o.t, o.sill - .015, 0));
      if (o.blind !== 'none') {
        const mount = o.blindMount || 'nisch', sg2 = insideSign(h, w, o);
        const bg = mount === 'vagg' ? makeBlind(g, o, ref, o.w, o.h, o.t, top, sg2 * (t / 2 + .03))
          : mount === 'mellan' ? makeBlind(g, o, ref, o.w - f * 2 - .02, o.h - f * 2, o.t, top - f, 0)
          : makeBlind(g, o, ref, o.w - f * 2 - .01, o.h - f * 2, o.t, top - f, sg2 * Math.max(.03, t / 2 - .025));
        if (top > H + .01) bg.visible = false;
      }
    } else if (o.kind === 'door') {
      const f = .06, fz = fd;
      // dörrkarmen delas på mitten: varje halva får samma färg som fodren på sin sida (dörrbladet behåller sin färg)
      const L = wallLen(w), ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, c = { x: w.a.x + ux * o.t, y: w.a.y + uy * o.t };
      for (const [sg, k] of [[1, 'P'], [-1, 'N']]) { const q = { x: c.x - uy * sg * (w.t / 2 + .15), y: c.y + ux * sg * (w.t / 2 + .15) }, r = h.rooms.find(r => !r.outdoor && !r.hidden && inPoly(q, r.pts));
        const km = r?.trim === 'vagg' ? M(w['color' + k] || w.color || '#eeebe5', { roughness: .5 }) : fm, z = sg * fz / 4;
        pickIt(B(g, f, Math.min(o.h, H), fz / 2, km, s + f / 2, Math.min(o.h, H) / 2, z)); pickIt(B(g, f, Math.min(o.h, H), fz / 2, km, e - f / 2, Math.min(o.h, H) / 2, z));
        if (o.h <= H) pickIt(B(g, o.w, f, fz / 2, km, o.t, o.h - f / 2, z)); }
      const lw = o.w - f * 2, lh = Math.min(o.h - f - .01, H - .01), hingeX = o.hinge === 'L' ? s + f : e - f, dir = o.hinge === 'L' ? 1 : -1;
      const pivot = new THREE.Group(); pivot.position.set(hingeX, 0, 0); g.add(pivot);
      let leaf;
      if (o.glass) { const fm2 = M(o.color, { roughness: .45 }), st = .07, top = .1, bot = .14, x0 = dir * lw / 2;
        leaf = B(pivot, st, lh, .05, fm2, dir * st / 2, .01 + lh / 2, 0); B(pivot, st, lh, .05, fm2, dir * (lw - st / 2), .01 + lh / 2, 0);
        B(pivot, lw, bot, .05, fm2, x0, .01 + bot / 2, 0); B(pivot, lw, top, .05, fm2, x0, .01 + lh - top / 2, 0);
        const gl = new THREE.Mesh(new THREE.BoxGeometry(lw - st * 2, lh - top - bot, .01), M('#9fc3d6', { transparent: true, opacity: .25, roughness: .05, metalness: .2 }));
        gl.position.set(x0, .01 + bot + (lh - top - bot) / 2, 0); gl.castShadow = false; pivot.add(gl);
        if (o.blind && o.blind !== 'none') makeBlind(pivot, o, ref, lw - st * 2, lh - top - bot, x0, .01 + lh - top, insideSign(h, w, o) * .045); }
      else { leaf = B(pivot, lw, lh, .04, o.mat === 'tra' ? floorMat('panel', o.color) : M(o.color, { roughness: .45 }), dir * lw / 2, .01 + lh / 2, 0);
        if (o.mat === 'tra') { const uv = leaf.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * lw, uv.getY(i) * lh); uv.needsUpdate = true; } }
      doorHardware(pivot, o, dir, lw, lh, insideSign(h, w, o));
      pickIt(pivot); if (ref.blindG) ref.blindG.traverse(q => q.userData.pick = { type: 'blind', id: o.id }); ref.pivot = pivot; ref.sign = -dir * o.swing; ref.leaf = leaf;
    } else if (o.kind === 'garage') {
      const f = .08; pickIt(B(g, f, Math.min(o.h, H), t + .02, fm, s + f / 2, Math.min(o.h, H) / 2, 0)); pickIt(B(g, f, Math.min(o.h, H), t + .02, fm, e - f / 2, Math.min(o.h, H) / 2, 0));
      const pg = new THREE.Group(); pg.position.set(o.t, o.h, 0); g.add(pg);
      const n = 5, ph = o.h / n; for (let i = 0; i < n; i++) B(pg, o.w - f * 2, ph - .01, .05, M(o.color, { metalness: .4, roughness: .45 }), 0, -(i + .5) * ph, 0);
      pickIt(pg); ref.panel = pg; ref.gh = o.h;
    }
    refs.openings[o.id] = ref; handleC = null;
  }

  // ---------- bygg hela scenen ----------
  function disposeWorld() {
    world.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isReflector || o.getRenderTarget) { o.dispose?.(); } });
    world.clear(); refs = { items: {}, openings: {}, pick: [] }; if (selBox) { scene.remove(selBox); selBox.dispose?.(); } selBox = null;
  }
  let layer = world, curCeil = 2.5, curH = null;
  // polygon förstorad d meter (hörnen följer med)
  function grow(pts, d) { if (!d || pts.length < 3) return pts; let a2 = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a2 += p.x * q.y - q.x * p.y; }); const sg = a2 > 0 ? 1 : -1, n = pts.length;
    return pts.map((p1, i) => { const p0 = pts[(i - 1 + n) % n], p2 = pts[(i + 1) % n], nm = (x, y) => { const L = Math.hypot(x, y) || 1; return { x: x / L, y: y / L }; };
      const e1 = nm(p1.x - p0.x, p1.y - p0.y), e2 = nm(p2.x - p1.x, p2.y - p1.y), n1 = { x: e1.y * sg, y: -e1.x * sg }, n2 = { x: e2.y * sg, y: -e2.x * sg }, b = nm(n1.x + n2.x, n1.y + n2.y), c = b.x * n1.x + b.y * n1.y;
      const k = Math.abs(c) > .3 ? d / c : d; return { x: p1.x + b.x * k, y: p1.y + b.y * k }; }); }
  function build() {
    need = false; const hv = home(); if (!hv) return; disposeWorld();
    const raw = hv.__raw, act = hv.__level, idxAct = raw.levels.indexOf(act);
    const pts = raw.levels.flatMap(L => [...L.walls.flatMap(w => [w.a, w.b]), ...L.rooms.flatMap(r => r.pts), ...L.items.map(i => ({ x: i.x, y: i.y }))]);
    let x0 = -5, x1 = 15, y0 = -5, y1 = 15; if (pts.length) { x0 = Math.min(...pts.map(p => p.x)); x1 = Math.max(...pts.map(p => p.x)); y0 = Math.min(...pts.map(p => p.y)); y1 = Math.max(...pts.map(p => p.y)); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, size = Math.max(x1 - x0, y1 - y0, 8);
    bounds = { cx, cy, size, z: act.z || 0 };
    // mark
    const gs = size * 3 + 40;
    if (raw.type !== 'lagenhet') { const gm = new THREE.Mesh(new THREE.PlaneGeometry(gs, gs), floorMat('grass', '#4b6a3a'));
      gm.rotation.x = -Math.PI / 2; gm.position.set(cx, -.02, cy); gm.receiveShadow = true; const uv = gm.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * gs, uv.getY(i) * gs);
      gm.userData.pick = { type: 'ground' }; world.add(gm); }
    else { const z0 = Math.min(...raw.levels.map(l => l.z || 0)); const gm = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 1.5, .3, y1 - y0 + 1.5), M('#3a3d40')); gm.position.set(cx, z0 - .16, cy); gm.receiveShadow = true; gm.userData.pick = { type: 'ground' }; world.add(gm); }
    const cutV = { hela: 0, halva: 1.15, golv: .1, rum: 0 }[S.walls] ?? 1.15;
    let activeFocus = null;
    raw.levels.forEach((L, li) => {
      if (li > idxAct && !S.showAll) return;
      const h = levelView(raw, L), active = L === act;
      layer = new THREE.Group(); layer.position.y = L.z || 0; world.add(layer);
      // bara ett rum?
      const focus = active && S.walls === 'rum' ? (h.rooms.find(r => r.id === S.focus) || [...h.rooms].filter(r => !r.outdoor && !r.hidden).sort((a, b) => area(b) - area(a))[0]) : null;
      if (focus) { S.focus = focus.id; activeFocus = focus; }
      const nearFocus = w => { for (let i = 0; i <= 20; i++) { const p = { x: w.a.x + (w.b.x - w.a.x) * i / 20, y: w.a.y + (w.b.y - w.a.y) * i / 20 };
        for (let k = 0; k < focus.pts.length; k++) { const a = focus.pts[k], b = focus.pts[(k + 1) % focus.pts.length], pr = proj(p, a, b);
          if (pr.t > -.05 && pr.t < pr.L + .05 && Math.abs(pr.d) < w.t / 2 + .12) { const ang = Math.abs(((Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) - Math.atan2(b.y - a.y, b.x - a.x)) % Math.PI + Math.PI) % Math.PI); if (ang < .1 || ang > Math.PI - .1) return true; } } } return false; };
      // golv
      h.rooms.forEach((r, ri) => { if (r.hidden || (focus && r !== focus)) return;
        const sh = new THREE.Shape(grow(r.pts, r.outdoor ? 0 : .06).map(p => new THREE.Vector2(p.x, -p.y)));
        const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), floorMat(r.style || 'tra', r.floor, +(r.floorRot || 0))); m.rotation.x = -Math.PI / 2; m.position.y = .002 + ri * .0004; m.receiveShadow = true;
        m.userData.pick = { type: 'room', id: r.id }; layer.add(m);
        const base = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: L.z > 0 ? .3 : .1, bevelEnabled: false }), M('#8a8580')); base.rotation.x = -Math.PI / 2; base.position.y = L.z > 0 ? -.3 : -.1; base.receiveShadow = true; base.castShadow = L.z > 0; layer.add(base);
      });
      // innertak – på den aktiva våningen bara om man valt det, under-våningar alltid stängda
      const ceilOn = active ? S.walls === 'hela' && S.ceil === true : true;
      if (ceilOn) h.rooms.forEach((r, ri) => { if (r.hidden || r.outdoor || (focus && r !== focus)) return; const gp = grow(r.pts, .06);
        const sh = new THREE.Shape(gp.map(p => new THREE.Vector2(p.x, p.y)));
        const c = new THREE.Mesh(new THREE.ShapeGeometry(sh), M(r.ceilColor || '#f4f2ee', { roughness: .95 })); c.rotation.x = Math.PI / 2; c.position.y = (h.ceiling || 2.5) - ri * .0004; c.receiveShadow = true;
        c.userData.pick = { type: 'room', id: r.id }; layer.add(c);
        const top = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(gp.map(p => new THREE.Vector2(p.x, -p.y)))), M('#9a958f', { roughness: .9 })); top.rotation.x = -Math.PI / 2; top.position.y = (h.ceiling || 2.5) + .02 + ri * .0004; top.castShadow = true; layer.add(top); });
      // väggar
      const cut = active ? cutV : 0; buildCut = cut;
      joints = wallJoints(h.walls.filter(w => !w.virtual));
      for (const w of h.walls) { if (w.virtual || (focus && !nearFocus(w))) continue; buildWall(h, w, cut ? Math.min(cut, w.h) : w.h); }
      // saker
      curCeil = h.ceiling || 2.5; curH = h;
      for (const it of h.items) { if (focus && !inPoly(it, focus.pts)) continue; const ref = buildItem(it); refs.items[it.id] = ref; layer.add(ref.group);
        if (cut && it.elev > cut - .05 && !ITEMS[it.type].dev && !['trappa', 'spiraltrappa'].includes(it.type)) ref.group.visible = false; }
      layer.traverse(o => { if (o.userData.pick) o.userData.pick.lv = L.id; });
    });
    layer = world;
    const focus = activeFocus;
    // sol
    sun.position.set(cx - size * .6, size * 1.2, cy + size * .8); sun.target.position.set(cx, 0, cy);
    const sc = sun.shadow.camera; sc.left = sc.bottom = -size * .9; sc.right = sc.top = size * .9; sc.near = 1; sc.far = size * 4; sc.updateProjectionMatrix();
    if (focus) { const xs = focus.pts.map(p => p.x), ys = focus.pts.map(p => p.y); focusB = { cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2, size: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 3), z: act.z || 0 }; } else focusB = null;
    const sig = raw.id + ':' + (pts.length > 0) + ':' + (focus ? focus.id : '') + ':' + act.id; if (!built || sig !== lastSig) fitCam(); built = true; lastSig = sig;
    applyStates(true); setLighting(); highlight(); applyVis();
    lamps = []; world.traverse(o => { if ((o.isPointLight || o.isSpotLight) && o !== sun) { lamps.push(o); o.castShadow = false; o.shadow.mapSize.set(512, 512); o.shadow.bias = -.004; o.shadow.normalBias = .03; o.shadow.radius = 4; o.shadow.camera.near = .05; } });
    assignShadows(true);
  }
  // lampor lyser inte genom väggar: de tända lamporna närmast det man tittar på får riktiga skuggor (max 6 – grafikkortet har ett tak)
  let lamps = [], lastT = new THREE.Vector3(1e9, 0, 0), shadowDirty = true; const MAXSH = 6, wp = new THREE.Vector3();
  function assignShadows(force) {
    if (!force && lastT.distanceTo(controls.target) < 1) return; lastT.copy(controls.target);
    const sorted = lamps.map(L => { L.getWorldPosition(wp); return [L, (L.intensity > .01 ? 0 : 1e6) + wp.distanceTo(controls.target)]; }).sort((a, b) => a[1] - b[1]);
    sorted.forEach(([L], i) => { L.castShadow = i < MAXSH; }); shadowDirty = true;
  }
  let bounds = { cx: 6, cy: 5, size: 12 }, focusB = null;
  const area = r => { let s = 0; r.pts.forEach((a, i) => { const b = r.pts[(i + 1) % r.pts.length]; s += a.x * b.y - b.x * a.y; }); return Math.abs(s / 2); };
  function fitCam() { stopWalk(); cam.fov = 36; cam.updateProjectionMatrix(); controls.minDistance = 2; controls.maxDistance = 90; const { cx, cy, size, z = 0 } = focusB || bounds; controls.target.set(cx, z, cy); const s = focusB ? size * 1.1 : Math.max(size, 10); cam.position.set(cx + s * .9, z + s * 1.15, cy + s * 1.3); controls.update(); }

  function setLighting() {
    const day = S.day;
    hemi.intensity = day ? .75 : .22; amb.intensity = day ? .5 : .1; amb.color.set(day ? 0xffffff : 0x8a93b0); hemi.color.set(day ? 0xeef2ff : 0x6d82b8); hemi.groundColor.set(day ? 0x8c8a86 : 0x26262a);
    sun.intensity = day ? 2.6 : .35; sun.color.set(day ? 0xffe6c8 : 0x9fb4ff);
    setEnv(world);
    const bg = day ? 0x1b2219 : 0x0c0f0c; scene.background = new THREE.Color(bg); scene.fog = new THREE.Fog(bg, bounds.size * 2.2, bounds.size * 5);
  }

  // ---------- tillstånd (lampor, dörrar, gardiner) ----------
  function applyStates(instant) {
    const raw = home().__raw, h = { items: raw.levels.flatMap(L => L.items), openings: raw.levels.flatMap(L => L.openings) };
    for (const it of h.items) { const r = refs.items[it.id]; if (!r) continue; const st = it.state || {};
      if (r.tracks) r.tracks.forEach(tr => { const p = (it.panels || []).find(x => x.id === tr.pid); tr.target = p?.pos || 0; if (instant) { tr.cur = tr.target; tr.dirty = true; } });
      r.target = ITEMS[it.type].dev === 'curtain' ? (st.pos ?? (st.on ? 1 : 0)) : st.on ? (st.bri ?? .8) : 0; if (instant) r.cur = r.target;
      if (r.light && ITEMS[it.type].dev === 'light') { r.rgb = lightRGB(it); if (it.lt) r.power = power(it) * (r.beam && r.beam < 90 ? 1.6 : 1); r.cur = r.cur === r.target ? r.cur : r.cur + 1e-4; } }
    for (const o of h.openings) { const r = refs.openings[o.id]; if (!r) continue; r.tOpen = o.state?.open || 0; r.tBlind = o.state?.blind || 0;
      if (instant) { r.open = r.tOpen; r.blind = r.tBlind; } }
  }
  function animate(dt) {
    const k = Math.min(1, dt * 5), now = performance.now() / 1000;
    for (const id in refs.items) { const r = refs.items[id]; if (r.target === undefined) continue;
      if ((r.curtains || r.tracks) && Math.abs(r.target - r.cur) > .002) shadowDirty = true;
      r.cur += (r.target - r.cur) * k; const v = r.cur, dev = ITEMS[r.it.type].dev;
      if (r.hatch && Math.abs(r.hatch.rotation.x - v * 1.83) > 1e-4) { r.hatch.rotation.x = v * 1.83; shadowDirty = true; }
      if (r.light) { r.light.intensity = v * (r.power || 10); if (r.rgb) r.light.color.setRGB(...r.rgb); }
      if (r.flights) r.flights.forEach(L => L.intensity = v * (L.userData.power || 1) * (L.isSpotLight ? 40 : 7));
      if (r.fglows) r.fglows.forEach(m => m.emissiveIntensity = v * 2.2);
      if (r.bulb) { if (r.rgb) r.bulb.material.emissive.setRGB(...r.rgb); else r.bulb.material.emissive.setRGB(1, .72, .42); r.bulb.material.emissiveIntensity = v * 3; r.bulb.material.color.setScalar(v > .05 ? 1 : .45); }
      if (r.shade) { r.shade.material.emissive.setRGB(1, .7, .4); r.shade.material.emissiveIntensity = v * .9; }
      if (r.screen) { const m = r.screen.material; if (v > .05 && !m.emissiveMap) { m.emissiveMap = tvScreen(); m.emissive.set(0xffffff); m.needsUpdate = true; } m.emissiveIntensity = v * 1.2; }
      if (r.tracks) r.tracks.forEach(tr => { const old = tr.cur; tr.cur += (tr.target - tr.cur) * k; if (Math.abs(tr.cur - old) > 1e-4 || tr.dirty) { tr.dirty = false; updateTrackFabric(tr); shadowDirty = true; } });
      if (r.curtains) r.curtains.forEach(cp => { const full = r.single ? 1 : .5, min = r.single ? .2 : .12; cp.g.scale.x = (min + (full - min) * v) * r.cw; });
      if (r.cones) { const p = v > .5 ? 1 + Math.abs(Math.sin(now * 9)) * .12 : 1; r.cones.forEach(c => c.scale.set(p, 1, p)); }
    }
    for (const id in refs.openings) { const r = refs.openings[id];
      if (Math.abs((r.tOpen ?? 0) - (r.open ?? 0)) > .002 || Math.abs((r.tBlind ?? 0) - (r.blind ?? 0)) > .002) shadowDirty = true;
      r.open += ((r.tOpen ?? 0) - (r.open ?? 0)) * k; r.blind += ((r.tBlind ?? 0) - (r.blind ?? 0)) * k;
      if (r.pivot) r.pivot.rotation.y = r.sign * r.open * Math.PI * .5;
      if (r.sashes) r.sashes.forEach(s => s.g.rotation[s.axis] = s.sign * r.open * s.max);
      if (r.panel) { r.panel.scale.y = 1 - r.open * .92; }
      if (r.cloth) { const L = Math.max(.001, r.blind * r.blindH);
        if (r.slats) r.slats.forEach((s, i) => { const y = (i + .5) * .05; s.visible = y <= L + .001; s.rotation.x = r.blind > .02 ? .25 : 1.2; });
        else { r.cloth.scale.y = L; r.cloth.position.y = -L / 2 - .03; r.cloth.visible = L > .01; } }
    }
  }

  // ---------- markering ----------
  function highlight() {
    if (selBox) { scene.remove(selBox); selBox = null; }
    const s = S.sel; if (!s || S.mode !== 'bygg') return;
    let obj = null;
    if (s.type === 'item' && refs.items[s.id]?.it.type !== 'skena') obj = refs.items[s.id]?.group;
    if (obj) { selBox = new THREE.BoxHelper(obj, 0xff7a2f); scene.add(selBox); }
  }

  // ---------- klick & dra ----------
  const ray = new THREE.Raycaster(), mv = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hp = new THREE.Vector3();
  let down = null, drag = null;
  const setPlane = () => { plane.constant = -(home().__level.z || 0); };
  function rayAt(e) { setPlane(); const r = renderer.domElement.getBoundingClientRect(); mv.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(mv, cam); }
  function pickAt(e) { rayAt(e); const hits = ray.intersectObjects(world.children, true);
    for (const h of hits) { let o = h.object, vis = true; while (o) { if (!o.visible) { vis = false; break; } o = o.parent; } if (!vis) continue;
      const p = h.object.userData.pick; if (p) return { ...p, point: h.point }; } return null; }
  // ---------- visningsverktyg (som Navisworks): snittlåda, dölj/isolera, genomskinliga väggar, mät, sparade vyer ----------
  const helpers = new THREE.Scene(); renderer.autoClear = true;
  const V = { hide: new Set(), iso: null, xray: false, cut: null, measure: null, mpts: [], drag: null };
  const keyOf = p => p ? p.type + ':' + p.id : null;
  const xrayMat = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, transparent: true, opacity: .16, depthWrite: false, roughness: .6 });
  function applyVis() {
    world.traverse(o => { const p = o.userData.pick; if (!o.isMesh || !p || p.type === 'ground') return; const k = keyOf(p);
      if (o.userData.vis0 === undefined) o.userData.vis0 = o.visible;
      // en dold eller (vid isolering) annan sak syns inte; rum (golv) syns alltid vid isolering så man ser var man är
      o.visible = o.userData.vis0 && !V.hide.has(k) && (!V.iso || k === V.iso || p.type === 'room');
      if (p.type === 'wall') { if (V.xray) { if (!o.userData.mat0) o.userData.mat0 = o.material; o.material = xrayMat; o.castShadow = false; } else if (o.userData.mat0) { o.material = o.userData.mat0; o.userData.mat0 = null; o.castShadow = true; } } });
    renderer.clippingPlanes = V.cut ? cutPlanes() : [];
    if (!V.drag) cutShadows();
    drawHelpers(); api.viewChanged?.(viewState());
  }
  // det som snittas bort (t.ex. taket) ska inte kasta skugga in i rummet
  const bb = new THREE.Box3();
  function cutShadows() { world.traverse(o => { if (!o.isMesh) return; if (o.userData.cs0 === undefined) o.userData.cs0 = o.castShadow;
    if (!V.cut) { o.castShadow = o.userData.cs0; return; } bb.setFromObject(o); const { min, max } = V.cut;
    o.castShadow = o.userData.cs0 && bb.max.y <= max.y + .01 && bb.min.x >= min.x - .01 && bb.max.x <= max.x + .01 && bb.min.z >= min.z - .01 && bb.max.z <= max.z + .01; }); }
  const viewState = () => ({ hidden: V.hide.size, iso: !!V.iso, xray: V.xray, cut: !!V.cut, measure: !!V.measure });
  // snittlådan: sex plan + handtag på varje sida
  const cutPlanes = () => { const { min, max } = V.cut; return [new THREE.Plane(new THREE.Vector3(1, 0, 0), -min.x), new THREE.Plane(new THREE.Vector3(-1, 0, 0), max.x), new THREE.Plane(new THREE.Vector3(0, 1, 0), -min.y),
    new THREE.Plane(new THREE.Vector3(0, -1, 0), max.y), new THREE.Plane(new THREE.Vector3(0, 0, 1), -min.z), new THREE.Plane(new THREE.Vector3(0, 0, -1), max.z)]; };
  const AX = [['x', -1], ['x', 1], ['y', -1], ['y', 1], ['z', -1], ['z', 1]];
  const hMat = new THREE.MeshBasicMaterial({ color: 0xff7a2f, depthTest: false }), hMatOn = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false });
  function drawHelpers() {
    helpers.clear();
    if (V.cut) { const { min, max } = V.cut, c = new THREE.Vector3().addVectors(min, max).multiplyScalar(.5), sz = new THREE.Vector3().subVectors(max, min);
      const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(sz.x, sz.y, sz.z)), new THREE.LineBasicMaterial({ color: 0xff7a2f, depthTest: false, transparent: true, opacity: .8 }));
      box.position.copy(c); helpers.add(box);
      const r = Math.max(.12, Math.min(.35, cam.position.distanceTo(c) * .018));
      AX.forEach(([a, sg], i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), V.drag?.i === i ? hMatOn : hMat); m.position.copy(c); m.position[a] = sg < 0 ? min[a] : max[a]; m.userData.h = i; m.renderOrder = 10; helpers.add(m); }); }
    if (V.mpts.length) { const mm = new THREE.MeshBasicMaterial({ color: 0xffd27a, depthTest: false });
      for (const p of V.mpts) { const d = new THREE.Mesh(new THREE.SphereGeometry(.05, 14, 10), mm); d.position.copy(p); helpers.add(d); }
      if (V.mpts.length === 2) helpers.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(V.mpts), new THREE.LineBasicMaterial({ color: 0xffd27a, depthTest: false }))); }
  }
  function startCut() { const lz = home().__level.z || 0, H = (home().ceiling || 2.5) + .4, { cx, cy, size } = bounds, hs = size / 2 + .5;
    V.cut = { min: new THREE.Vector3(cx - hs, lz - .3, cy - hs), max: new THREE.Vector3(cx + hs, lz + H, cy + hs) }; applyVis(); }
  const hPick = e => { rayAt(e); const hs = ray.intersectObjects(helpers.children.filter(o => o.userData.h !== undefined)); return hs[0]?.object.userData.h; };
  // mätning: avstånd mellan två punkter + etikett som följer med kameran
  const mLabel = document.createElement('div'); mLabel.className = 'mlabel'; mLabel.hidden = true; host.appendChild(mLabel);
  function placeLabel() { if (V.mpts.length !== 2) { mLabel.hidden = true; return; } const [a, b] = V.mpts, m = a.clone().add(b).multiplyScalar(.5).project(cam);
    if (m.z > 1) { mLabel.hidden = true; return; } const r = renderer.domElement.getBoundingClientRect(); mLabel.hidden = false; mLabel.style.left = ((m.x + 1) / 2 * r.width) + 'px'; mLabel.style.top = ((1 - m.y) / 2 * r.height) + 'px';
    const d = a.distanceTo(b), dy = Math.abs(a.y - b.y), dxz = Math.hypot(a.x - b.x, a.z - b.z); mLabel.innerHTML = `<b>${Math.round(d * 100)} cm</b>${dy > .02 && dxz > .02 ? `<small>↔ ${Math.round(dxz * 100)} · ↕ ${Math.round(dy * 100)}</small>` : ''}`; }
  // högerklick-meny
  const ctx = document.createElement('div'); ctx.className = 'ctxmenu'; ctx.hidden = true; host.appendChild(ctx);
  renderer.domElement.addEventListener('contextmenu', e => { const p = pickAt(e); e.preventDefault(); if (!p || p.type === 'ground') { ctx.hidden = true; return; } const r = host.getBoundingClientRect(), k = keyOf(p);
    const name = p.type === 'wall' ? 'väggen' : p.type === 'room' ? 'golvet' : p.type === 'opening' ? 'dörren/fönstret' : 'den här';
    ctx.innerHTML = `<button data-c="hide">👁 Dölj ${name}</button><button data-c="iso">🎯 Visa bara ${name}</button>${V.hide.size || V.iso ? '<button data-c="all">🔄 Visa allt igen</button>' : ''}<button data-c="cut">✂️ ${V.cut ? 'Stäng snittet' : 'Snitta här'}</button>`;
    ctx.style.left = (e.clientX - r.left) + 'px'; ctx.style.top = (e.clientY - r.top) + 'px'; ctx.hidden = false; ctx._k = k; ctx._p = p; });
  ctx.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; const c = b.dataset.c; ctx.hidden = true;
    if (c === 'hide') V.hide.add(ctx._k); if (c === 'iso') V.iso = ctx._k; if (c === 'all') { V.hide.clear(); V.iso = null; }
    if (c === 'cut') { if (V.cut) V.cut = null; else { startCut(); const pt = ctx._p.point; if (pt) { V.cut.max.y = Math.max(V.cut.min.y + .5, pt.y + .05); } } } applyVis(); });
  window.addEventListener('pointerdown', e => { if (!ctx.contains(e.target)) ctx.hidden = true; }, true);
  renderer.domElement.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    if (V.cut) { const i = hPick(e); if (i !== undefined) { const [a, sg] = AX[i], { min, max } = V.cut, P0 = new THREE.Vector3().addVectors(min, max).multiplyScalar(.5); P0[a] = sg < 0 ? min[a] : max[a];
      // hur många pixlar en meter längs handtagets axel blir på skärmen – så handtaget följer musen jämnt oavsett vinkel
      const r = renderer.domElement.getBoundingClientRect(), sp = v => { const q = v.clone().project(cam); return [(q.x + 1) / 2 * r.width, (1 - q.y) / 2 * r.height]; };
      const s0 = sp(P0), d = new THREE.Vector3(a === 'x' ? 1 : 0, a === 'y' ? 1 : 0, a === 'z' ? 1 : 0), s1 = sp(P0.clone().add(d)), ax = [s1[0] - s0[0], s1[1] - s0[1]];
      V.drag = { i, a, v0: P0[a], sx: e.clientX, sy: e.clientY, ax, len2: ax[0] * ax[0] + ax[1] * ax[1] }; controls.enabled = false; e.stopImmediatePropagation(); drawHelpers(); return; } }
    if (V.measure) { const p = pickAt(e); if (p?.point) { if (V.mpts.length >= 2) V.mpts = []; V.mpts.push(p.point.clone()); drawHelpers(); placeLabel(); } e.stopImmediatePropagation(); return; }
  });
  renderer.domElement.addEventListener('pointermove', e => {
    if (!V.drag) return; e.stopImmediatePropagation(); const g = V.drag, [, sg] = AX[g.i], { min, max } = V.cut, mx = e.clientX - g.sx, my = e.clientY - g.sy;
    let along = g.len2 > 400 ? (mx * g.ax[0] + my * g.ax[1]) / g.len2 : -my / Math.max(20, Math.sqrt(g.len2)) * .5;
    const v = Math.round((g.v0 + along) * 100) / 100;
    if (sg < 0) min[g.a] = Math.min(v, max[g.a] - .2); else max[g.a] = Math.max(v, min[g.a] + .2);
    api.toast?.(g.a === 'y' ? `✂️ Snitt på ${Math.round(((sg < 0 ? min.y : max.y) - (home().__level.z || 0)) * 100)} cm höjd` : '✂️ Snittet flyttas'); applyVis(); });
  window.addEventListener('pointerup', () => { if (V.drag) { V.drag = null; controls.enabled = true; applyVis(); } });
  renderer.domElement.addEventListener('pointerdown', e => {
    if (e.button !== 0) return; down = { x: e.clientX, y: e.clientY }; drag = null;
    if (S.mode !== 'bygg' || S.placing) return;
    const p = pickAt(e);
    // bara en redan markerad möbel kan dras – annars snurrar man kameran
    if (p?.type === 'item' && S.sel?.type === 'item' && S.sel.id === p.id) { const it = home().items.find(i => i.id === p.id); if (!it) return; rayAt(e); ray.ray.intersectPlane(plane, hp);
      drag = { it, dx: hp.x - it.x, dy: hp.z - it.y, moved: false, committed: false, sx: e.clientX, sy: e.clientY, live: false }; controls.enabled = false; }
  });
  renderer.domElement.addEventListener('pointermove', e => {
    if (drag && !drag.live && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
    if (drag) { drag.live = true; rayAt(e); if (!ray.ray.intersectPlane(plane, hp)) return; const it = drag.it;
      if (!drag.committed) { commit(); drag.committed = true; }
      let q = { x: Math.round((hp.x - drag.dx) / .05) * .05, y: Math.round((hp.z - drag.dy) / .05) * .05 };
      if (ITEMS[it.type].snap && !e.altKey) { const sw = snapToWall(home(), it, q); if (sw) { q = sw; it.rot = sw.rot; } }
      it.x = q.x; it.y = q.y; drag.moved = true; emit('item', it.id); return; }
    if (S.mode === 'styr') { const p = pickAt(e); renderer.domElement.style.cursor = p && (p.type === 'item' && ITEMS[home().items.find(i => i.id === p.id)?.type]?.dev || p.type === 'opening' || p.type === 'room') ? 'pointer' : 'grab'; }
  });
  window.addEventListener('pointerup', e => {
    if (drag) { const moved = drag.moved; drag = null; controls.enabled = true; if (moved) { emit('full'); down = null; return; } }
    if (!down || e.target !== renderer.domElement) { down = null; return; }
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { down = null; return; }
    down = null; const p = pickAt(e);
    if (W.on && (!p || p.type === 'room' || p.type === 'ground')) { walkTo(e); return; }   // gå runt: klick på golvet = gå dit
    if (W.on && p?.type === 'item' && home().items.find(i => i.id === p.id)?.type === 'tvlucka') { api.device(p); return; }   // gå runt: klick på tv-luckan = fäll upp/ned
    if (W.on && p?.type === 'item') { const it = home().items.find(i => i.id === p.id); if (seatOf(it) && sitAt(it, { x: p.point.x, y: p.point.z })) return; }   // gå runt: klick på soffa, stol eller säng = sätt dig/lägg dig där
    if (S.mode === 'styr') { if (p) api.device(p); return; }
    if (p?.lv && p.lv !== S.level && p.type !== 'ground') { S.level = p.lv; S.sel = { type: p.type, id: p.id }; api.levelChanged?.(); return; }
    if (S.placing) { placeAt(e, p); return; }
    if (!p || p.type === 'ground') S.sel = null; else if (p.type === 'panel') { S.sel = { type: 'item', id: p.id }; S.panelSel = p.pid; } else S.sel = { type: p.type, id: p.id };
    emit('sel');
  });
  function placeAt(e, p) {
    const h = home(), pl = S.placing; rayAt(e); ray.ray.intersectPlane(plane, hp);
    if (pl.kind === 'item') { let q = { x: Math.round(hp.x * 20) / 20, y: Math.round(hp.z * 20) / 20, rot: 0 }; const c = ITEMS[pl.key];
      const ex = pl.extra || {}; if (c.snap) { const sw = snapToWall(h, { w: ex.w || c.w, d: ex.d || c.d }, q); if (sw) q = sw; }
      commit(); const it = makeItem(h, pl.key, q.x, q.y, q.rot, pl.extra ? JSON.parse(JSON.stringify(pl.extra)) : {}); if (it.state) it.state.on = true; S.sel = { type: 'item', id: it.id }; }
    else { const pt = p?.point || hp; const f = findWall(h, { x: pt.x, y: pt.z }, .6); if (!f) { api.toast('Klicka på en vägg'); return; }
      const c = OPENINGS[pl.key]; commit(); const o = makeOpening(h, pl.key, f.wall, Math.round(Math.min(Math.max(f.t, c.w / 2), wallLen(f.wall) - c.w / 2) * 20) / 20); S.sel = { type: 'opening', id: o.id }; }
    if (!e.shiftKey) S.placing = null; emit('full'); api.toolDone();
  }

  // ---------- gå runt (🧍 Gå in) ----------
  // W A S D eller pilarna = gå, dra med musen = titta, Shift = snabbare, klicka på golvet eller kartan = gå dit. Väggar stoppar, dörrar går att gå igenom.
  const W = { on: false, yaw: 0, pitch: -.05, x: 0, y: 0, keys: new Set(), goal: null, path: null, look: null, map: null, eye: 1.6, eyeT: 1.6, seat: null };
  const EYE = 1.6, BODY = .22;
  // platser man kan sitta eller ligga på: ögonhöjd, hur långt från ryggen man sitter, ligga = huvudet mot gaveln och blicken mot fotänden/taket
  const SEATS = { soffa: { eye: 1.1, in: .42, verb: 'Sätt dig i' }, utesoffa: { eye: 1.1, in: .42, verb: 'Sätt dig i' }, fatolj: { eye: 1.1, in: .4, verb: 'Sätt dig i' },
    stol: { eye: 1.2, in: .3, verb: 'Sätt dig på' }, barstol: { eye: 1.5, in: .2, verb: 'Sätt dig på' }, solstol: { eye: .85, in: .5, verb: 'Lägg dig i', pitch: .15 },
    tvbank: { eye: 1.15, in: .2, verb: 'Sätt dig på', bench: 1 }, sang: { eye: .78, in: .32, verb: 'Lägg dig i', pitch: .55, lie: 1 }, sang90: { eye: .78, in: .32, verb: 'Lägg dig i', pitch: .55, lie: 1 } };
  const seatOf = it => it && SEATS[it.type] && !(it.type === 'tvbank' && !(it.o?.dyna || it.o?.front === 'skobank')) ? SEATS[it.type] : null;   // en tv-bänk räknas bara om den har dyna eller är skobänk
  // sätt dig/lägg dig: på det ställe av möbeln där man klickade (annars mitt på), vänd åt möbelns framsida
  function sitAt(it, pt) { const S0 = seatOf(it); if (!S0) return false; const a = (it.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    let lx = 0, ly = -it.d / 2 + S0.in; if (pt) { const dx = pt.x - it.x, dy = pt.y - it.y; lx = dx * c + dy * s; const cly = -dx * s + dy * c; if (it.d > 1.25 && !S0.lie) ly = Math.max(ly, Math.min(it.d / 2 - .35, cly)); }
    if (S0.lie && it.w > 1.2) lx = (pt && lx < 0 ? -1 : 1) * it.w / 4;   // dubbelsäng: på ena sidan, inte mitt emellan kuddarna
    lx = Math.max(-it.w / 2 + Math.min(.3, it.w / 2), Math.min(it.w / 2 - Math.min(.3, it.w / 2), lx));
    const x = it.x + lx * c - ly * s, y = it.y + lx * s + ly * c;
    if (!W.on) startWalk(x, y, Math.PI - a); Object.assign(W, { x, y, yaw: Math.PI - a, pitch: -.12 + (S0.pitch || 0), goal: null, path: null, eyeT: (it.elev || 0) + S0.eye, seat: it.id });
    api.toast?.(`${S0.lie ? '🛏' : '🪑'} ${S0.verb}: ${it.name || ITEMS[it.type].name} · gå med W A S D för att resa dig · Q/E = sänk/höj`); return true; }
  function seatList() { const h = home(), L = h.items.filter(seatOf).map(it => ({ id: it.id, base: `${seatOf(it).lie ? '🛏' : '🪑'} ${it.name || ITEMS[it.type].name}${roomAt(h, it) ? ' – ' + roomAt(h, it).name : ''}` })), n = {}, c = {};
    L.forEach(x => n[x.base] = (n[x.base] || 0) + 1); return L.map(x => ({ id: x.id, name: n[x.base] > 1 ? `${x.base} (${c[x.base] = (c[x.base] || 0) + 1})` : x.base })); }   // likadana stolar får nummer
  const mini = document.createElement('canvas'); mini.className = 'minikarta'; mini.width = 220; mini.height = 220; mini.hidden = true; mini.title = 'Klicka för att gå dit'; host.appendChild(mini);
  const angDiff = (a, b) => ((a - b + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  function blocked(x, y) { const h = home();
    for (const w of h.walls) { if (w.virtual) continue; const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y, L2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((x - w.a.x) * dx + (y - w.a.y) * dy) / L2));
      if (Math.hypot(x - w.a.x - t * dx, y - w.a.y - t * dy) > (w.t || .1) / 2 + BODY) continue;
      const along = t * Math.sqrt(L2); if (!h.openings.some(o => o.wall === w.id && o.kind === 'door' && Math.abs(along - o.t) < o.w / 2 - .06)) return true; }
    return false; }
  // vägen dit: rutnät med 15 cm rutor runt väggarna, kortaste väg (A*) som går genom dörrarna
  function route(from, to) { const h = home(), xs = [], ys = []; h.walls.forEach(w => { xs.push(w.a.x, w.b.x); ys.push(w.a.y, w.b.y); }); if (!xs.length) return [to];
    const C = .15, x0 = Math.min(...xs) - .5, y0 = Math.min(...ys) - .5, nx = Math.ceil((Math.max(...xs) + .5 - x0) / C), ny = Math.ceil((Math.max(...ys) + .5 - y0) / C);
    const cell = (x, y) => [Math.max(0, Math.min(nx - 1, Math.round((x - x0) / C))), Math.max(0, Math.min(ny - 1, Math.round((y - y0) / C)))], at = (i, j) => ({ x: x0 + i * C, y: y0 + j * C });
    const free = new Map(), ok = (i, j) => { const k = j * nx + i; if (!free.has(k)) { const p = at(i, j); free.set(k, !blocked(p.x, p.y)); } return free.get(k); };
    const [si, sj] = cell(from.x, from.y), [ti, tj] = cell(to.x, to.y); if (!ok(ti, tj)) return null;
    const g = new Map([[sj * nx + si, 0]]), came = new Map(), open = [[0, si, sj]], H = (i, j) => Math.hypot(i - ti, j - tj); let n = 0;
    while (open.length && n++ < 20000) { open.sort((a, b) => a[0] - b[0]); const [, i, j] = open.shift(), k = j * nx + i;
      if (i === ti && j === tj) { const path = [to]; let c = k; while (came.has(c)) { c = came.get(c); const p = at(c % nx, Math.floor(c / nx)); path.unshift(p); } path.shift(); return simplify([from, ...path]).slice(1); }
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny || !ok(a, b)) continue;
        if (di && dj && (!ok(i + di, j) || !ok(i, j + dj))) continue; const kk = b * nx + a, gg = g.get(k) + Math.hypot(di, dj);
        if (gg < (g.get(kk) ?? 1e9)) { g.set(kk, gg); came.set(kk, k); open.push([gg + H(a, b), a, b]); } } }
    return null; }
  function clearLine(a, b) { const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / .08); for (let i = 1; i <= n; i++) if (blocked(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n)) return false; return true; }
  function simplify(p) { const out = [p[0]]; let i = 0; while (i < p.length - 1) { let j = p.length - 1; while (j > i + 1 && !clearLine(p[i], p[j])) j--; out.push(p[j]); i = j; } return out; }
  function goTo(pt) { const r = route({ x: W.x, y: W.y }, pt); if (!r) { api.toast?.('Dit går det inte att gå'); W.path = null; W.goal = null; return; } W.path = r; W.goal = r[0] || null; }
  function startWalk(x, y, yaw) { if (blocked(x, y)) { let best = null; for (let r = .1; r < 1.5 && !best; r += .1) for (let a = 0; a < 6.28; a += .4) { const q = { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r }; if (!blocked(q.x, q.y)) { best = q; break; } } if (best) ({ x, y } = best); }
    Object.assign(W, { on: true, x, y, yaw, pitch: -.05, goal: null, look: null, eye: EYE, eyeT: EYE, seat: null }); W.keys.clear(); cam.fov = 70; cam.updateProjectionMatrix(); controls.enabled = false; mini.hidden = false; miniT = 0; seatsUI(); }
  function stopWalk() { if (!W.on) return; W.on = false; W.keys.clear(); W.goal = null; controls.enabled = true; mini.hidden = true; seatSel.hidden = true; }
  function walkStep(dt) {
    controls.enabled = false; const k = W.keys, sp = (k.has('shift') ? 3.2 : 1.4) * Math.min(dt, .05); let f = 0, s = 0, mx = 0, mz = 0;
    if (k.has('w') || k.has('arrowup')) f += 1; if (k.has('s') || k.has('arrowdown')) f -= 1; if (k.has('a')) s -= 1; if (k.has('d')) s += 1;
    if (k.has('arrowleft')) W.yaw += 1.8 * Math.min(dt, .05); if (k.has('arrowright')) W.yaw -= 1.8 * Math.min(dt, .05);
    const ceil = (home().ceiling || 2.5) - .12, dy = (k.has('e') ? 1 : 0) - (k.has('q') ? 1 : 0);   // Q/E = sänk/höj ögonhöjden
    if (dy) { W.eyeT = Math.max(.25, Math.min(ceil, W.eyeT + dy * .9 * Math.min(dt, .05))); }
    if ((f || s || W.goal) && W.seat) { W.seat = null; W.eyeT = EYE; }   // går man reser man sig
    W.eye += (W.eyeT - W.eye) * Math.min(1, dt * 6);
    if (f || s) { W.goal = null; W.path = null; mx = -Math.sin(W.yaw) * f + Math.cos(W.yaw) * s; mz = -Math.cos(W.yaw) * f - Math.sin(W.yaw) * s; const n = Math.hypot(mx, mz); mx = mx / n * sp; mz = mz / n * sp; }
    else if (W.goal) { const dx = W.goal.x - W.x, dz = W.goal.y - W.y, d = Math.hypot(dx, dz);
      if (d < .05) { W.path?.shift(); W.goal = W.path?.[0] || null; } else { const v = Math.min(d, (k.has('shift') ? 3.2 : 2) * Math.min(dt, .05)); mx = dx / d * v; mz = dz / d * v; W.yaw += angDiff(Math.atan2(-dx, -dz), W.yaw) * Math.min(1, dt * 5); } }
    if (mx || mz) { if (blocked(W.x, W.y) || !blocked(W.x + mx, W.y + mz)) { W.x += mx; W.y += mz; }   // står man redan för nära en vägg får man gå därifrån
      else if (!blocked(W.x + mx, W.y)) W.x += mx; else if (!blocked(W.x, W.y + mz)) W.y += mz; else W.goal = null; }
    W.pitch = Math.max(-1.2, Math.min(1.2, W.pitch));
    const z = home().__level.z || 0; cam.position.set(W.x, z + W.eye, W.y); cam.rotation.set(W.pitch, W.yaw, 0, 'YXZ');
    controls.target.set(W.x - Math.sin(W.yaw), z + W.eye + Math.sin(W.pitch), W.y - Math.cos(W.yaw));
    drawMini();
  }
  let miniT = 0;
  function drawMini() { if (performance.now() - miniT < 60) return; miniT = performance.now(); const h = home(), c = mini.getContext('2d'), N = mini.width;
    const xs = [], ys = []; h.walls.forEach(w => { xs.push(w.a.x, w.b.x); ys.push(w.a.y, w.b.y); }); if (!xs.length) return;
    const x0 = Math.min(...xs) - .4, x1 = Math.max(...xs) + .4, y0 = Math.min(...ys) - .4, y1 = Math.max(...ys) + .4, k = Math.min(N / (x1 - x0), N / (y1 - y0)), ox = (N - (x1 - x0) * k) / 2, oy = (N - (y1 - y0) * k) / 2;
    const X = x => ox + (x - x0) * k, Y = y => oy + (y - y0) * k; W.map = { x0, y0, k, ox, oy };
    c.clearRect(0, 0, N, N); c.fillStyle = 'rgba(18,20,24,.82)'; c.fillRect(0, 0, N, N);
    c.fillStyle = 'rgba(255,255,255,.07)'; for (const r of h.rooms) { if (r.outdoor) continue; c.beginPath(); r.pts.forEach((p, i) => i ? c.lineTo(X(p.x), Y(p.y)) : c.moveTo(X(p.x), Y(p.y))); c.closePath(); c.fill(); }
    c.strokeStyle = '#cfd3d8'; c.lineCap = 'butt'; for (const w of h.walls) { if (w.virtual) continue; c.lineWidth = Math.max(1.5, (w.t || .1) * k); c.beginPath(); c.moveTo(X(w.a.x), Y(w.a.y)); c.lineTo(X(w.b.x), Y(w.b.y)); c.stroke(); }
    c.strokeStyle = 'rgb(18,20,24)'; for (const o of h.openings) { if (o.kind !== 'door') continue; const w = h.walls.find(x => x.id === o.wall); if (!w) continue;
      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L; c.lineWidth = Math.max(2, (w.t || .1) * k + 1);
      c.beginPath(); c.moveTo(X(w.a.x + ux * (o.t - o.w / 2)), Y(w.a.y + uy * (o.t - o.w / 2))); c.lineTo(X(w.a.x + ux * (o.t + o.w / 2)), Y(w.a.y + uy * (o.t + o.w / 2))); c.stroke(); }
    const px = X(W.x), py = Y(W.y), a0 = Math.atan2(-Math.cos(W.yaw), -Math.sin(W.yaw));
    c.fillStyle = 'rgba(255,122,47,.35)'; c.beginPath(); c.moveTo(px, py); c.arc(px, py, 30, a0 - .55, a0 + .55); c.closePath(); c.fill();
    c.fillStyle = '#ff7a2f'; c.beginPath(); c.arc(px, py, 5, 0, 7); c.fill();
    if (W.goal) { c.strokeStyle = '#ff7a2f'; c.lineWidth = 1.5; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(px, py); for (const q of W.path || [W.goal]) c.lineTo(X(q.x), Y(q.y)); c.stroke(); c.setLineDash([]);
      const e = (W.path || [W.goal]).at(-1); c.beginPath(); c.arc(X(e.x), Y(e.y), 5, 0, 7); c.stroke(); } }
  mini.addEventListener('pointerdown', e => { e.stopPropagation(); if (!W.map) return; const r = mini.getBoundingClientRect(), m = W.map, sx = mini.width / r.width;
    goTo({ x: m.x0 + ((e.clientX - r.left) * sx - m.ox) / m.k, y: m.y0 + ((e.clientY - r.top) * sx - m.oy) / m.k }); });
  renderer.domElement.addEventListener('pointerdown', e => { if (W.on && e.button === 0 && !drag && !V.drag) W.look = { x: e.clientX, y: e.clientY }; });
  window.addEventListener('pointermove', e => { if (!W.look) return; W.yaw += (e.clientX - W.look.x) * .0045; W.pitch += (e.clientY - W.look.y) * .0045; W.look = { x: e.clientX, y: e.clientY }; });
  window.addEventListener('pointerup', () => { W.look = null; });
  const WALKKEYS = new Set(['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift']);
  // mushjulet höjer och sänker också när man går runt
  renderer.domElement.addEventListener('wheel', e => { if (!W.on) return; e.preventDefault(); W.eyeT = Math.max(.25, Math.min((home().ceiling || 2.5) - .12, W.eyeT - Math.sign(e.deltaY) * .08)); }, { passive: false });
  // fasta platser: lista över soffor, stolar och sängar att hoppa till
  const seatSel = document.createElement('select'); seatSel.className = 'platser'; seatSel.hidden = true; seatSel.title = 'Sätt dig eller lägg dig någonstans'; host.appendChild(seatSel);
  function seatsUI() { const L = seatList(); seatSel.innerHTML = '<option value="">🪑 Sätt dig / lägg dig …</option><option value="_sta">🧍 Stå upp</option>' + L.map(x => `<option value="${x.id}">${x.name.replace(/</g, '&lt;')}</option>`).join(''); seatSel.value = ''; seatSel.hidden = !L.length; }
  seatSel.addEventListener('change', () => { const v = seatSel.value; seatSel.value = ''; seatSel.blur(); if (v === '_sta') { W.seat = null; W.eyeT = EYE; W.pitch = -.05; return; } const it = home().items.find(i => i.id === v); if (it) sitAt(it, null); });
  seatSel.addEventListener('pointerdown', e => e.stopPropagation());
  window.addEventListener('keydown', e => { if (!W.on || e.target.matches?.('input,textarea,select') || e.metaKey || e.ctrlKey) return; const k = e.key.toLowerCase();
    if (WALKKEYS.has(k)) { W.keys.add(k); if (k !== 'shift') { e.preventDefault(); e.stopImmediatePropagation(); } } });
  window.addEventListener('keyup', e => { W.keys.delete(e.key.toLowerCase()); if (e.key === 'Shift') W.keys.delete('shift'); });
  window.addEventListener('blur', () => W.keys.clear());
  function walkTo(e) { const z = home().__level.z || 0; rayAt(e); const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -z), q = new THREE.Vector3(); if (ray.ray.intersectPlane(pl, q)) goTo({ x: q.x, y: q.z }); }

  // ---------- loop ----------
  function resize() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h); composer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  new ResizeObserver(resize).observe(host);
  let last = performance.now(), paused = false;
  renderer.setAnimationLoop(() => {
    const now = performance.now(), dt = (now - last) / 1000; last = now;
    if (!host.offsetParent || paused) return;
    if (need) build();
    animate(dt); if (W.on) walkStep(dt); else controls.update(); if (selBox) selBox.update(); assignShadows(false);
    if (screenTex && now - tvLast > 66 && Object.values(refs.items).some(r => r.screen && r.cur > .05)) { tvLast = now; drawTV(now / 1000); screenTex.needsUpdate = true; }
    if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
    composer.render();
    if (helpers.children.length) { const cp = renderer.clippingPlanes; renderer.clippingPlanes = []; renderer.autoClear = false; renderer.clearDepth(); renderer.render(helpers, cam); renderer.autoClear = true; renderer.clippingPlanes = cp; }
    if (V.mpts.length === 2) placeLabel();
  });

  return {
    cam, controls,
    tools: {
      cut() { if (V.cut) V.cut = null; else startCut(); applyVis(); },
      cutAt(h) { if (!V.cut) startCut(); const z = home().__level.z || 0; V.cut.max.y = z + h; applyVis(); },
      hideSel(sel) { if (sel) { V.hide.add(sel.type + ':' + sel.id); applyVis(); } },
      isoSel(sel) { if (sel) { V.iso = sel.type + ':' + sel.id; applyVis(); } },
      showAll() { V.hide.clear(); V.iso = null; applyVis(); },
      xray() { V.xray = !V.xray; applyVis(); },
      measure() { V.measure = !V.measure; V.mpts = []; drawHelpers(); placeLabel(); api.viewChanged?.(viewState()); },
      getView() { return { pos: cam.position.toArray().map(v => +v.toFixed(3)), target: controls.target.toArray().map(v => +v.toFixed(3)) }; },
      goView(v) { const p0 = cam.position.clone(), t0 = controls.target.clone(), p1 = new THREE.Vector3(...v.pos), t1 = new THREE.Vector3(...v.target), t = performance.now();
        const step = () => { const k = Math.min(1, (performance.now() - t) / 700), e = k * k * (3 - 2 * k); cam.position.lerpVectors(p0, p1, e); controls.target.lerpVectors(t0, t1, e); controls.update(); if (k < 1) requestAnimationFrame(step); }; step(); },
      state: viewState,
      pause(b) { paused = !!b; if (!b) last = performance.now(); },
      // 📷 Foto: scenen som den syns, utan markering och hjälplinjer, med en himmel som ljuskälla. restore() lämnar tillbaka allt.
      photoScene({ env, envIntensity = 1 }) {
        if (need) build();
        const keep = { environment: scene.environment, background: scene.background, fog: scene.fog, ei: scene.environmentIntensity, bi: scene.backgroundIntensity }, hidden = [];
        if (selBox) scene.remove(selBox);
        if (V.cut) { const { min, max } = V.cut, c = new THREE.Vector3(); world.traverse(o => { if (!o.isMesh || !o.visible) return; bb.setFromObject(o); bb.getCenter(c);
          if (bb.min.y > max.y - .01 || c.x < min.x || c.x > max.x || c.z < min.z || c.z > max.z || c.y > max.y) { o.visible = false; hidden.push(o); } }); }
        // speglar (Reflector) och andra specialmaterial byts mot en riktig spegelyta – path tracern räknar speglingen själv
        const swapped = [], mirror = new THREE.MeshStandardMaterial({ color: 0xeef1f3, metalness: 1, roughness: .02 });
        world.traverse(o => { if (o.isMesh && o.visible && !o.material?.color) { swapped.push([o, o.material]); o.material = mirror; } });
        // väggar har geometrigrupper men ett enda material – path tracern tappar dem då, så grupperna plockas bort under fotot
        const grouped = []; world.traverse(o => { if (o.isMesh && !Array.isArray(o.material) && o.geometry?.groups?.length) { grouped.push([o.geometry, o.geometry.groups]); o.geometry.groups = []; } });
        hemi.visible = amb.visible = false;
        Object.assign(scene, { environment: env, background: env, fog: null, environmentIntensity: envIntensity, backgroundIntensity: envIntensity });
        return { scene, restore() { Object.assign(scene, { environment: keep.environment, background: keep.background, fog: keep.fog, environmentIntensity: keep.ei, backgroundIntensity: keep.bi });
          hidden.forEach(o => o.visible = true); swapped.forEach(([o, m]) => o.material = m); grouped.forEach(([g, gr]) => g.groups = gr); hemi.visible = amb.visible = true; if (selBox) scene.add(selBox); } };
      },
    },
    build() { need = true; },
    buildNow: build,
    syncItem(id) { const r = refs.items[id]; if (!r) return; const it = r.it; shadowDirty = true; if (furnKey(it)) { const e = onTopElev(it, home().items); if (e !== null) it.elev = e; } r.group.position.set(it.x, it.elev || 0, it.y); r.group.rotation.y = -it.rot * Math.PI / 180; },
    states() { applyStates(false); setTimeout(() => assignShadows(true), 400); },
    highlight, fitCam, setLighting, resize,
    eye(room) { // stå i rummet i ögonhöjd
      const xs = room.pts.map(p => p.x), ys = room.pts.map(p => p.y), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const wide = Math.max(...xs) - Math.min(...xs) > Math.max(...ys) - Math.min(...ys);
      cam.fov = 65; cam.updateProjectionMatrix(); controls.minDistance = .2; controls.maxDistance = 4;
      const back = wide ? { x: Math.max(...xs) - .6, y: cy } : { x: cx, y: Math.max(...ys) - .6 };
      // helst strax innanför rummets dörr, vänd in mot rummet (då står man inte inne i en möbel)
      const h = home(), cen = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
      for (const o of h.openings) { if (o.kind !== 'door') continue; const w = h.walls.find(x => x.id === o.wall); if (!w) continue;
        const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, c0 = { x: w.a.x + ux * o.t, y: w.a.y + uy * o.t };
        for (const sg of [1, -1]) { const p = { x: c0.x - uy * sg * .75, y: c0.y + ux * sg * .75 }; if (!inPoly(p, room.pts)) continue;
          return startWalk(p.x, p.y, Math.atan2(-(cen.x - p.x), -(cen.y - p.y))); } }
      startWalk(back.x, back.y, wide ? Math.PI / 2 : 0); },
    topView() { const { cx, cy, size } = bounds; controls.target.set(cx, 0, cy); cam.position.set(cx, size * 1.6, cy + .01); },
  };
}
