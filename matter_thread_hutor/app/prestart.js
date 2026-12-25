const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');
const { options, alive, CHECK_MS } = require('./common');

const BUNDLE = '/share/matter_thread_hutor/restore.tar.gz';
const refuse = (why) => { console.error(`ERROR: REFUSED TO START: ${why}`); process.exit(1); };
const filled = (dir) => fs.existsSync(dir) && fs.readdirSync(dir).length > 0;

(async () => {
  const o = options();
  if (!fs.existsSync('/dev/net/tun')) refuse('/dev/net/tun is missing');

  // Without IPv6 on eth0 the border router runs but never routes to the devices.
  if (!(os.networkInterfaces().eth0 || []).some((i) => i.family === 'IPv6')) refuse('eth0 of the add-on has no IPv6');

  // Never generate a network or a fabric: start only from restored data.
  if (!filled('/data/thread') || !filled('/data/matter')) {
    if (!fs.existsSync(BUNDLE)) refuse(`no data yet and no ${BUNDLE}`);
    execFileSync('tar', ['-xzf', BUNDLE, '-C', '/data', 'thread', 'matter']);
    if (!filled('/data/thread') || !filled('/data/matter')) refuse('restore bundle is incomplete');
    fs.rmSync(BUNDLE); // it holds the network keys
    console.log('INFO: Restored thread and matter data, bundle deleted');
  }

  // Standby: the radio belongs to the Hutor server as long as it answers.
  process.on('SIGTERM', () => process.exit(143));
  for (let first = true; await alive(o.hutor_server); first = false) {
    if (first) console.log(`INFO: ${o.hutor_server} answers, standing by`);
    await new Promise((resolve) => setTimeout(resolve, CHECK_MS));
  }
})();
