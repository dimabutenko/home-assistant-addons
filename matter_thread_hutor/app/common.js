const fs = require('fs');

const options = () => JSON.parse(fs.readFileSync('/data/options.json', 'utf8'));

// True only on a real HTTP answer from Home Assistant (80) or the Supervisor observer (4357), so a host whose
// Core is down still counts. A bare TCP connect is not proof: Docker Desktop accepts any address.
const alive = async (host) => {
  const probe = (port) => fetch(`http://${host}:${port}/`, { signal: AbortSignal.timeout(5000) }).then(() => true, () => false);
  return (await Promise.all([probe(80), probe(4357)])).includes(true);
};

const CHECK_MS = 1000 * (Number(process.env.CHECK_SECONDS) || 60); // env only for local tests

module.exports = { options, alive, CHECK_MS };
