// Koppling till Home Assistant (navet som pratar med Apple Home, Homey, Hue, Sonos m.fl.).
// onReady körs varje gång anslutningen är klar (även efter återanslutning), så att prenumerationer kan läggas om.
export function createHA({ onState, onStatus, onReady }) {
  let ws = null, id = 1, status = 'off';
  const states = new Map(), pending = new Map(), subs = new Map();
  const setStatus = (s, msg) => { status = s; onStatus(s, msg); };

  function connect(url, token) {
    disconnect();
    if (!url || !token) { setStatus('off'); return; }
    let u = url.trim().replace(/\/+$/, '');
    if (!/^https?:\/\//.test(u)) u = 'http://' + u;
    if (location.protocol === 'https:' && u.startsWith('http:')) {
      setStatus('error', 'Sidan körs via https – använd din https-adress till Home Assistant (t.ex. Nabu Casa-länken).'); return;
    }
    setStatus('connecting');
    try { ws = new WebSocket(u.replace(/^http/, 'ws') + '/api/websocket'); }
    catch (e) { setStatus('error', 'Felaktig adress'); return; }
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: token }));
      else if (m.type === 'auth_invalid') { setStatus('error', 'Fel token'); ws.close(); }
      else if (m.type === 'auth_ok') {
        send({ type: 'get_states' }, res => { res.forEach(s => { states.set(s.entity_id, s); onState(s.entity_id, s); }); setStatus('on'); onReady?.(); });
        send({ type: 'subscribe_events', event_type: 'state_changed' });
      }
      else if (m.type === 'result' && pending.has(m.id)) { const cb = pending.get(m.id); pending.delete(m.id); cb(m.success ? m.result : undefined, m.success ? null : (m.error || { message: 'fel' })); }
      else if (m.type === 'event' && subs.has(m.id)) subs.get(m.id)(m.event);
      else if (m.type === 'event' && m.event?.data?.new_state) { const s = m.event.data.new_state; states.set(s.entity_id, s); onState(s.entity_id, s); }
    };
    ws.onerror = () => setStatus('error', 'Kunde inte nå Home Assistant');
    ws.onclose = () => { subs.clear(); if (status === 'on') setStatus('error', 'Anslutningen bröts'); };
  }
  // cb(resultat, fel): fel är null när det gick bra. En cb med bara en parameter anropas bara när det gick bra.
  function send(msg, cb) {
    if (!ws || ws.readyState !== 1) return;
    msg.id = id++;
    if (cb) pending.set(msg.id, (r, err) => { if (!err || cb.length > 1) cb(r, err); });
    ws.send(JSON.stringify(msg)); return msg.id;
  }
  const req = msg => new Promise((ok, no) => { if (!ws || ws.readyState !== 1) return no(new Error('Inte ansluten')); send(msg, (r, err) => err ? no(new Error(err.message || err.code)) : ok(r)); });
  function disconnect() { if (ws) { ws.onclose = null; ws.close(); ws = null; } states.clear(); subs.clear(); }
  function call(domain, service, data) { send({ type: 'call_service', domain, service, service_data: data }); }

  return {
    connect, disconnect, call, req,
    get ok() { return status === 'on'; },
    get status() { return status; },
    entities(prefixes) { return [...states.keys()].filter(e => !prefixes || prefixes.some(p => e.startsWith(p + '.'))).sort(); },
    state(e) { return states.get(e); },
    // Lyssna på ett MQTT-ämne via Home Assistant (kräver en administratörs-token). cb(text, fel, ämne)
    mqttSubscribe(topic, cb) {
      if (!ws || ws.readyState !== 1) return;
      const sid = send({ type: 'mqtt/subscribe', topic }, (r, err) => { if (err) { subs.delete(sid); cb(null, err); } });
      subs.set(sid, ev => cb(ev.payload, null, ev.topic));
    },
    mqttPublish(topic, payload) { return req({ type: 'call_service', domain: 'mqtt', service: 'publish', service_data: { topic, payload: typeof payload === 'string' ? payload : JSON.stringify(payload) } }); },
    // Vilka entiteter hör till vilken enhet (för att para ihop Zigbee-prylar med sina sensorer)
    async registry() {
      const [ents, devs] = await Promise.all([req({ type: 'config/entity_registry/list' }), req({ type: 'config/device_registry/list' })]);
      return { ents, devs };
    },
  };
}
