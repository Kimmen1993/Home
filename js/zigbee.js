// Smarta prylar och Zigbee-nätet. Allt hämtas via Home Assistant:
// - prylarnas status: vanliga HA-entiteter (samma som resten av appen)
// - vilka prylar som finns: MQTT-ämnet zigbee2mqtt/bridge/devices
// - nätkartan: frågan zigbee2mqtt/bridge/request/networkmap, svaret kommer på .../response/networkmap
// MQTT går genom HA:s WebSocket (mqtt/subscribe och tjänsten mqtt.publish), så appen behöver ingen egen MQTT-inloggning.
import { ITEMS } from './catalog.js?v=1797537846';

const BASE = 'zigbee2mqtt';
const CACHE = 'hemma.zigbee';   // senaste nätkartan, bara i den här webbläsaren

// LQI 0–255. Gränserna är tumregler för CC2652 och Zigbee2MQTT.
export const LQI = [[150, '#3ecf6e', 'Bra'], [100, '#b8d84a', 'Okej'], [60, '#ffb02e', 'Svag'], [0, '#ff5a4a', 'Dålig']];
export const lqiColor = q => (LQI.find(([min]) => q >= min) || LQI[3])[1];
export const lqiText = q => (LQI.find(([min]) => q >= min) || LQI[3])[2];
const ROLE = { Coordinator: ['#b38cff', 'Koordinator'], Router: ['#5aa9ff', 'Uttag/router'], EndDevice: ['#9aa4ad', 'Batteripryl'] };
const fmt = (v, d = 1) => Number(v).toFixed(d).replace('.', ',');

export function createZigbee({ ha, onChange }) {
  let devices = [], reg = null, scanning = false, scanErr = '', mqttErr = '';
  let map = null; try { map = JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch { map = null; }
  const ieeeEnts = new Map(), entIeee = new Map();

  function start() {
    mqttErr = '';
    ha.mqttSubscribe(`${BASE}/bridge/devices`, (txt, err) => {
      if (err) { mqttErr = err.code === 'unauthorized' ? 'Token saknar administratörsrätt – skapa den med ditt ägarkonto.' : `MQTT: ${err.message || err.code}`; onChange(); return; }
      try { devices = JSON.parse(txt) || []; } catch { devices = []; } onChange();
    });
    ha.mqttSubscribe(`${BASE}/bridge/response/networkmap`, txt => {
      let m; try { m = JSON.parse(txt); } catch { return; }
      scanning = false;
      if (m.status !== 'ok') { scanErr = m.error || 'Zigbee2MQTT kunde inte göra kartan'; onChange(); return; }
      const v = m.data?.value || {};
      map = { time: Date.now(), nodes: (v.nodes || []).map(n => ({ ieee: n.ieeeAddr, name: n.friendlyName, type: n.type })),
        links: (v.links || []).map(l => ({ s: l.source?.ieeeAddr ?? l.sourceIeeeAddr, t: l.target?.ieeeAddr ?? l.targetIeeeAddr, lqi: l.lqi ?? l.linkquality ?? 0, rel: l.relationship, depth: l.depth })) };
      try { localStorage.setItem(CACHE, JSON.stringify(map)); } catch { /* fullt eller avstängt */ }
      scanErr = ''; onChange();
    });
    loadRegistry();
  }
  async function loadRegistry() {
    try { const { ents, devs } = await ha.registry(); ieeeEnts.clear(); entIeee.clear();
      const devIeee = new Map();
      for (const d of devs) for (const [dom, idf] of d.identifiers || []) if (dom === 'mqtt' && /^zigbee2mqtt_0x/.test(idf)) devIeee.set(d.id, idf.slice('zigbee2mqtt_'.length));
      for (const e of ents) { const ie = devIeee.get(e.device_id); if (!ie || e.disabled_by) continue;
        if (e.entity_category === 'config' || (e.entity_category === 'diagnostic' && e.original_device_class !== 'battery')) continue;   // inställningar och felsökningsvärden visas inte
        if (!ieeeEnts.has(ie)) ieeeEnts.set(ie, []); ieeeEnts.get(ie).push(e.entity_id); entIeee.set(e.entity_id, ie); }
      reg = true; onChange();
    } catch (e) { reg = false; }
  }
  async function scan() {
    if (!ha.ok) return 'Anslut till Home Assistant först';
    scanning = true; scanErr = ''; onChange();
    try { await ha.mqttPublish(`${BASE}/bridge/request/networkmap`, { type: 'raw', routes: false }); }
    catch (e) { scanning = false; scanErr = 'Kunde inte skicka frågan: ' + e.message; onChange(); return scanErr; }
    setTimeout(() => { if (scanning) { scanning = false; scanErr = 'Inget svar på 2 minuter. Kör Zigbee2MQTT?'; onChange(); } }, 120000);
  }

  // ---------- prylar och entiteter ----------
  const dev = ieee => devices.find(d => d.ieee_address === ieee);
  const coordinator = () => devices.find(d => d.type === 'Coordinator');
  const nameOf = ieee => dev(ieee)?.friendly_name || map?.nodes.find(n => n.ieee === ieee)?.name || ieee;
  const typeOf = ieee => dev(ieee)?.type || map?.nodes.find(n => n.ieee === ieee)?.type;
  const entsOf = it => { const l = ((it.zb && ieeeEnts.get(it.zb)) || []).filter(e => e !== it.entity); return it.entity ? [it.entity, ...l] : l; };
  function exposes(d) { const out = new Set(); const walk = a => (a || []).forEach(x => { if (x.property) out.add(x.property); if (x.type) out.add('type:' + x.type); walk(x.features); }); walk(d?.definition?.exposes); return out; }
  // Vilken sorts pryl i katalogen passar en Zigbee2MQTT-enhet
  function kindFor(d) {
    if (d.type === 'Coordinator') return 'zb_koord';
    const ex = exposes(d);
    if (ex.has('contact')) return 'zb_dorr';
    if (ex.has('occupancy') || ex.has('presence')) return 'zb_rorelse';
    if (ex.has('type:cover')) return 'zb_motor';
    if (ex.has('type:switch') || (ex.has('state') && d.type === 'Router')) return 'zb_uttag';
    if (ex.has('temperature')) return 'zb_temp';
    if (ex.has('action')) return 'zb_knapp';
    return 'zb_pryl';
  }
  // Den viktigaste entiteten för en pryl (den som skrivs in som koppling)
  function primary(ieee, kind) {
    const l = [...(ieeeEnts.get(ieee) || [])].sort((a, b) => a.length - b.length), st = e => ha.state(e)?.attributes || {}, dc = e => st(e).device_class;
    const pick = f => l.find(f);
    return ({
      zb_dorr: () => pick(e => e.startsWith('binary_sensor.') && ['door', 'window', 'opening', 'garage_door'].includes(dc(e))) || pick(e => e.endsWith('_contact')),
      zb_rorelse: () => pick(e => e.startsWith('binary_sensor.') && ['occupancy', 'motion', 'presence'].includes(dc(e))),
      zb_motor: () => pick(e => e.startsWith('cover.')),
      zb_uttag: () => pick(e => e.startsWith('switch.')),
      zb_temp: () => pick(e => e.startsWith('sensor.') && dc(e) === 'temperature'),
    }[kind]?.() || '');
  }

  // Kort status att visa på kartan: { txt, cls } där cls är ok/bad/dim
  function status(it) {
    const c = ITEMS[it.type]; if (c.zb === 'koord') return { txt: ha.ok ? (devices.length ? `${devices.length - 1} prylar` : 'Koordinator') : 'Ej ansluten', cls: 'dim' };
    if (!ha.ok) return { txt: 'Ej ansluten', cls: 'dim' };
    const l = entsOf(it).map(e => [e, ha.state(e)]).filter(([, s]) => s);
    if (!l.length) return { txt: it.zb || it.entity ? 'Hittar inte i HA' : 'Ej kopplad', cls: 'dim' };
    if (l.every(([, s]) => s.state === 'unavailable')) return { txt: 'Ej nåbar', cls: 'bad' };
    const find = f => l.find(([e, s]) => f(e, s.attributes || {}, s))?.[1];
    const dom = p => (e) => e.startsWith(p + '.');
    const val = s => s && !['unavailable', 'unknown'].includes(s.state);
    const cover = find(dom('cover'));
    if (cover && val(cover)) { const p = cover.attributes.current_position; return { txt: p == null ? ({ open: 'Uppe', closed: 'Nere', opening: 'Går upp…', closing: 'Går ner…' }[cover.state] || cover.state) : p >= 99 ? 'Uppe' : p <= 1 ? 'Nere' : `${p} % uppe`, cls: 'ok' }; }
    const door = find((e, a) => dom('binary_sensor')(e) && ['door', 'window', 'opening', 'garage_door'].includes(a.device_class));
    if (door && val(door)) return door.state === 'on' ? { txt: 'Öppen', cls: 'bad' } : { txt: 'Stängd', cls: 'ok' };
    const occ = find((e, a) => dom('binary_sensor')(e) && ['occupancy', 'motion', 'presence'].includes(a.device_class));
    if (occ && val(occ)) return occ.state === 'on' ? { txt: 'Rörelse', cls: 'bad' } : { txt: 'Lugnt', cls: 'ok' };
    const sw = find(dom('switch'));
    if (sw && val(sw)) { const pw = find((e, a) => a.device_class === 'power'); return { txt: (sw.state === 'on' ? 'På' : 'Av') + (val(pw) ? ` · ${fmt(pw.state, 0)} W` : ''), cls: sw.state === 'on' ? 'ok' : 'dim' }; }
    const t = find((e, a) => a.device_class === 'temperature');
    if (t && val(t)) { const hu = find((e, a) => a.device_class === 'humidity'); return { txt: `${fmt(t.state)} °C` + (val(hu) ? ` · ${fmt(hu.state, 0)} %` : ''), cls: 'ok' }; }
    const [, s] = l[0]; if (['unknown', 'unavailable'].includes(s.state) || l.every(([, x]) => x.state === 'unknown')) return { txt: 'Väntar på första värdet', cls: 'dim' };
    return { txt: s.state + (s.attributes.unit_of_measurement ? ' ' + s.attributes.unit_of_measurement : ''), cls: 'ok' };
  }
  // Alla värden för panelen: [namn, värde]
  function readings(it) {
    return entsOf(it).map(e => [e, ha.state(e)]).filter(([, s]) => s && String(s.state).length < 25).map(([e, s]) => {
      const a = s.attributes || {}, dom = e.split('.')[0], dn = (a.friendly_name || e).replace(dev(it.zb)?.friendly_name || '\u0000', '').trim() || ({ switch: 'Uttaget', cover: 'Rullgardinen', light: 'Lampan' }[dom] || e);
      let v = s.state; if (v === 'unavailable') v = 'ej nåbar'; else if (v === 'unknown') v = 'inget värde än';
      else if (['binary_sensor', 'switch', 'light'].includes(dom)) v = v === 'on' ? 'på' : v === 'off' ? 'av' : v;
      else if (dom === 'cover') v = a.current_position != null ? `${a.current_position} % uppe` : ({ open: 'uppe', closed: 'nere' }[v] || v);
      else if (!isNaN(parseFloat(v)) && isFinite(v)) v = fmt(v, Math.abs(v) < 100 && String(v).includes('.') ? 1 : 0);
      return [dn, v + (a.unit_of_measurement ? ' ' + a.unit_of_measurement : ''), e];
    });
  }
  const isZbEntity = e => entIeee.has(e);

  // ---------- nätet ----------
  // Varje batteripryl: vem den pratar via (föräldern). Uttag och koordinator: grannar i nätet.
  function analyse() {
    if (!map) return null;
    const parent = new Map(), mesh = new Map();
    for (const l of map.links) {
      if (l.rel === 1) { const cur = parent.get(l.s); if (!cur || l.lqi > cur.lqi) parent.set(l.s, { ieee: l.t, lqi: l.lqi }); }   // s är barn till t
      if (l.rel === 0) { const cur = parent.get(l.t); if (!cur) parent.set(l.t, { ieee: l.s, lqi: l.lqi }); }                  // t säger att s är dess förälder
    }
    for (const l of map.links) {
      if (l.rel === 4 || l.s === l.t) continue;
      const ts = typeOf(l.s), tt = typeOf(l.t); if (ts === 'EndDevice' || tt === 'EndDevice') continue;
      const k = [l.s, l.t].sort().join('|'), m = mesh.get(k) || { a: [l.s, l.t].sort()[0], b: [l.s, l.t].sort()[1], q: {} };
      m.q[l.t] = l.lqi; mesh.set(k, m);   // l.t mätte l.s
    }
    return { parent, mesh: [...mesh.values()].map(m => ({ ...m, lqi: Math.min(...Object.values(m.q)) })) };
  }

  // ---------- rita på planlösningen ----------
  function placed(h) { const m = new Map(); for (const it of h.items) if (ITEMS[it.type]?.zb && it.zb) m.set(it.zb, it); return m; }
  function pill(ctx, t, x, y, bg, fg = '#fff', font = '600 11px system-ui') {
    ctx.font = font; const w = ctx.measureText(t).width + 10;
    ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(x - w / 2, y - 9, w, 18, 9); ctx.fill();
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, x, y + .5); ctx.textBaseline = 'alphabetic';
  }
  function drawLinks(ctx, ts, scale, h) {
    const a = analyse(); if (!a) return; const P = placed(h);
    // grannar mellan uttag och koordinator: tunna streckade linjer
    for (const m of a.mesh) { const A = P.get(m.a), B = P.get(m.b); if (!A || !B) continue; const p = ts(A), q = ts(B);
      ctx.strokeStyle = lqiColor(m.lqi); ctx.globalAlpha = .7; ctx.lineWidth = 2; ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      pill(ctx, `${m.lqi}`, (p.x + q.x) / 2, (p.y + q.y) / 2, 'rgba(10,14,20,.85)', lqiColor(m.lqi)); }
    // batteriprylar: tjock linje med pil till föräldern
    for (const [child, par] of a.parent) { if (typeOf(child) !== 'EndDevice') continue; const A = P.get(child), B = P.get(par.ieee); if (!A || !B) continue; const p = ts(A), q = ts(B);
      const col = lqiColor(par.lqi), ang = Math.atan2(q.y - p.y, q.x - p.x), L = Math.hypot(q.x - p.x, q.y - p.y), e = { x: p.x + Math.cos(ang) * (L - 16), y: p.y + Math.sin(ang) * (L - 16) };
      ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(e.x, e.y); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(e.x + Math.cos(ang) * 4, e.y + Math.sin(ang) * 4); ctx.lineTo(e.x - Math.cos(ang - .5) * 11, e.y - Math.sin(ang - .5) * 11); ctx.lineTo(e.x - Math.cos(ang + .5) * 11, e.y - Math.sin(ang + .5) * 11); ctx.closePath(); ctx.fill();
      pill(ctx, `LQI ${par.lqi}`, (p.x + q.x) / 2, (p.y + q.y) / 2, col, '#10151b', '700 11px system-ui'); }
  }
  function drawNode(ctx, it, s, sel, opts) {
    const c = ITEMS[it.type], role = typeOf(it.zb) || (c.zb === 'koord' ? 'Coordinator' : c.zb === 'uttag' ? 'Router' : 'EndDevice'), col = ROLE[role]?.[0] || '#9aa4ad', r = 11;
    ctx.save(); ctx.globalAlpha = opts.alpha ?? 1;
    ctx.fillStyle = 'rgba(12,18,26,.92)'; ctx.strokeStyle = sel ? '#ff7a2f' : col; ctx.lineWidth = sel ? 3 : 2.5;
    ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.font = '12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(c.icon, s.x, s.y + 1); ctx.textBaseline = 'alphabetic';
    if (opts.alpha == null || opts.alpha === 1) {
      const st = status(it), bg = { ok: 'rgba(40,120,70,.92)', bad: 'rgba(170,50,40,.92)', dim: 'rgba(40,50,60,.9)' }[st.cls];
      if (opts.names) pill(ctx, it.name || nameOf(it.zb) || c.name, s.x, s.y - r - 12, 'rgba(10,14,20,.85)', '#e6f0ff');
      pill(ctx, st.txt, s.x, s.y + r + 12, bg);
    }
    ctx.restore();
  }
  function overlay(ctx, ts, scale, h, S) {
    if (S.zb) drawLinks(ctx, ts, scale, h);
    for (const it of h.items) if (ITEMS[it.type]?.zb) drawNode(ctx, it, ts(it), S.sel?.type === 'item' && S.sel.id === it.id, { names: S.zb });
  }

  // ---------- panelen ----------
  // Rad per Zigbee-pryl: vägen den pratar, LQI och om något uttag sitter närmare än föräldern
  function report(h) {
    const a = analyse(), P = placed(h), list = devices.filter(d => d.type !== 'Coordinator' && !d.disabled);
    const routers = [...P.entries()].filter(([ie]) => ['Router', 'Coordinator'].includes(typeOf(ie)));
    return list.map(d => {
      const ie = d.ieee_address, it = P.get(ie), row = { ie, name: d.friendly_name, type: d.type, it, kind: kindFor(d), model: [d.definition?.vendor, d.definition?.model].filter(Boolean).join(' ') };
      if (a && d.type === 'EndDevice') { const p = a.parent.get(ie); row.parent = p ? { ...p, name: nameOf(p.ieee), coord: typeOf(p.ieee) === 'Coordinator' } : null;
        if (p && it) { const pit = P.get(p.ieee), dist = o => Math.hypot(o.x - it.x, o.y - it.y);
          const near = routers.map(([rie, rit]) => ({ ie: rie, it: rit, d: dist(rit) })).sort((x, y) => x.d - y.d)[0];
          if (pit) row.parentDist = dist(pit);
          if (near && pit && near.ie !== p.ieee && near.d + 1.5 < dist(pit) && p.lqi < 150) row.better = { name: nameOf(near.ie), d: near.d }; } }
      if (a && d.type === 'Router') row.mesh = a.mesh.filter(m => m.a === ie || m.b === ie).map(m => { const o = m.a === ie ? m.b : m.a; return { name: nameOf(o), lqi: m.lqi, coord: typeOf(o) === 'Coordinator' }; }).sort((x, y) => y.lqi - x.lqi);
      return row;
    });
  }

  return {
    start, scan, status, readings, report, overlay, drawNode, kindFor, primary, isZbEntity, loadRegistry,
    get devices() { return devices; }, get map() { return map; }, get scanning() { return scanning; }, get error() { return mqttErr || scanErr; },
    coordinator, nameOf, typeOf, ROLE,
  };
}
