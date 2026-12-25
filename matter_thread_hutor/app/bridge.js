// Publishes the Hutor Matter lamps and temperature sensors to Home Assistant over MQTT discovery.
const { execFile } = require('child_process');
const mqtt = require('mqtt');
const { options, alive, CHECK_MS } = require('./common');

const ROOT = 'matter_thread_hutor';
const opts = options();
const published = new Set();
const lights = new Set();
let ws;
let seq = 0;

async function broker() {
  if (process.env.MQTT_URL) return { url: process.env.MQTT_URL }; // local test
  if (opts.mqtt_server) return { url: opts.mqtt_server, username: opts.mqtt_user, password: opts.mqtt_password };
  const res = await fetch('http://supervisor/services/mqtt', {
    headers: { Authorization: `Bearer ${process.env.SUPERVISOR_TOKEN}` },
  });
  const { data } = await res.json();
  if (!data) throw new Error('Supervisor has no MQTT service, set the mqtt_server option');
  return { url: `mqtt://${data.host}:${data.port}`, username: data.username, password: data.password };
}

function discovery(client, component, id, extra, node) {
  const topic = `homeassistant/${component}/${ROOT}/${id}/config`;
  if (published.has(topic)) return;
  published.add(topic);
  client.publish(topic, JSON.stringify({
    unique_id: `${ROOT}_${id}`,
    // The entity id on the Hutor server plus the hutor_ prefix: strip it when moving the history back.
    default_entity_id: `${component}.hutor_${id}`,
    availability: [{ topic: `${ROOT}/bridge` }, { topic: `${ROOT}/${node.id}/available` }],
    device: { identifiers: [`${ROOT}_${node.id}`], name: `Hutor ${node.name}`, manufacturer: 'IKEA (Matter)' },
    ...extra,
  }), { retain: true });
}

function publishNode(client, data) {
  const node = opts.nodes.find((n) => n.id === data.node_id);
  if (!node) return;
  const a = data.attributes;
  const base = `${ROOT}/${node.id}`;
  const state = {};
  if (a['1/6/0'] !== undefined) {
    lights.add(node.id);
    state.state = a['1/6/0'] ? 'ON' : 'OFF';
    state.brightness = a['1/8/0'];
    state.color_mode = 'brightness';
    discovery(client, 'light', node.key, {
      name: null, schema: 'json', state_topic: `${base}/state`, command_topic: `${base}/set`,
      brightness_scale: 254, supported_color_modes: ['brightness'],
    }, node);
  }
  const sensor = (cluster, attr, field, div, deviceClass, unit) => {
    const path = Object.keys(a).find((k) => k.endsWith(`/${cluster}/${attr}`));
    if (!path || a[path] == null) return;
    state[field] = a[path] / div;
    discovery(client, 'sensor', `${node.key}_${field}`, {
      device_class: deviceClass, unit_of_measurement: unit, state_class: 'measurement',
      state_topic: `${base}/state`, value_template: `{{ value_json.${field} }}`,
      ...(field === 'battery' ? { entity_category: 'diagnostic' } : {}),
    }, node);
  };
  sensor(1026, 0, 'temperature', 100, 'temperature', '°C');
  sensor(1029, 0, 'humidity', 100, 'humidity', '%');
  sensor(47, 12, 'battery', 2, 'battery', '%');
  client.publish(`${base}/state`, JSON.stringify(state), { retain: true });
  client.publish(`${base}/available`, data.available ? 'online' : 'offline', { retain: true });
}

const send = (command, args = {}) => {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ message_id: `${command}:${++seq}`, command, args }));
};

function connectMatter(client) {
  ws = new WebSocket('ws://127.0.0.1:5580/ws');
  ws.onopen = () => send('get_nodes');
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.error_code !== undefined) return console.error(`ERROR: Matter error ${d.message_id}: ${d.details}`);
    if (!d.message_id?.startsWith('get_nodes:')) return;
    client.publish(`${ROOT}/bridge`, 'online', { retain: true });
    d.result.forEach((n) => publishNode(client, n));
  };
  ws.onclose = () => {
    client.publish(`${ROOT}/bridge`, 'offline', { retain: true });
    setTimeout(() => connectMatter(client), 5000);
  };
  ws.onerror = () => {};
}

function command(topic, payload, packet) {
  const id = Number(topic.split('/')[1]);
  if (packet.retain || !lights.has(id)) return; // never replay an old command
  const c = JSON.parse(payload);
  const args = { node_id: id, endpoint_id: 1, payload: {} };
  if (c.state === 'ON' && c.brightness) {
    send('device_command', { ...args, cluster_id: 8, command_name: 'moveToLevelWithOnOff',
      payload: { level: Math.min(254, Math.max(1, c.brightness)), transitionTime: 0, optionsMask: 0, optionsOverride: 0 } });
  } else {
    send('device_command', { ...args, cluster_id: 6, command_name: c.state === 'ON' ? 'on' : 'off' });
  }
  setTimeout(() => send('get_nodes'), 2000);
}

async function startMqtt() {
  let found;
  try {
    found = await broker();
  } catch (e) {
    console.error(`WARNING: MQTT: ${e.message}, retrying`);
    return setTimeout(startMqtt, CHECK_MS);
  }
  const { url, ...auth } = found;
  const client = mqtt.connect(url, { ...auth, will: { topic: `${ROOT}/bridge`, payload: 'offline', retain: true } });
  client.on('error', (e) => console.error(`ERROR: MQTT: ${e.message}`));
  client.on('connect', () => { published.clear(); client.subscribe(`${ROOT}/+/set`); send('get_nodes'); });
  client.on('message', (t, p, packet) => {
    try { command(t, p.toString(), packet); } catch (e) { console.error(`ERROR: Bad command on ${t}: ${e.message}`); }
  });
  connectMatter(client);
  setInterval(() => send('get_nodes'), 15000);
}

(async () => {
  startMqtt();

  // Release the radio after 2 answers of the Hutor server, take it back after 10 silent checks
  // (a plain reboot of that server must not make us grab the radio).
  const s6 = (...args) => new Promise((resolve) => execFile('/command/s6-rc', args, (e, out, err) => {
    if (e) console.error(`ERROR: s6-rc ${args.join(' ')}: ${err || e.message}`);
    resolve(!e);
  }));
  let released = false;
  let streak = 0;
  const check = async () => {
    const up = await alive(opts.hutor_server);
    streak = up !== released ? streak + 1 : 0; // counts answers that contradict the current mode
    if (!released && streak >= 2) {
      console.log('INFO: The Hutor server is back: releasing the radio');
      if (await s6('-d', 'change', 'matter-server', 'otbr-agent', 'socat-otbr-tcp')) { released = true; streak = 0; }
    } else if (released && streak >= 10) {
      console.log('WARNING: The Hutor server is silent: taking the radio back');
      if (await s6('-u', 'change', 'user')) { released = false; streak = 0; }
    }
    setTimeout(check, CHECK_MS);
  };
  setTimeout(check, CHECK_MS);
})();
