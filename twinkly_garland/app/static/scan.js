// LED position scan: the Scan tab (the camera and the scan itself are in scanrun.js).
'use strict';

function scanStatus(msg, frac) {
  SC.status = msg; const el = document.getElementById('scan-status'), bar = document.getElementById('scan-bar');
  if (el) el.textContent = msg; if (bar && frac !== undefined) bar.firstChild.style.width = `${Math.round(frac * 100)}%`;
}

function drawResults() {
  const r = SC.result; if (!r) return;
  const lay = document.getElementById('scan-new'), old = document.getElementById('scan-old'), top = document.getElementById('scan-top');
  if (!lay) return;
  // camera views: snapshot with the detected string
  r.views.forEach((vw, k) => {
    const cam = document.getElementById('scan-cam' + k); if (!cam) return;
    drawCamera(cam, vw, vw.snap);
  });
  // layouts
  let nl;
  try { nl = buildLayout(r); } catch (e) { scanStatus(T('Cannot join the views: {error}', { error: TS(e.message) }), undefined); return; }
  drawScatter(lay, nl.map(p => [p.x, p.y]), nl.map(p => SRC_COLOR[p.src]));
  if (top && r.is3d) drawScatter(top, nl.map(p => [p.x, p.z]), nl.map(p => SRC_COLOR[p.src]));
  if (SC.oldLayout) drawScatter(old, SC.oldLayout);
}

async function applyScan() {
  const r = SC.result; if (!r) return;
  const n = r.layout.length, est = r.layout.filter(p => p.src === 'interp').length, pct = Math.round(100 * est / n);
  const warn = pct >= 30 ? '\n\n' + T('CAREFUL: {est} of {n} LEDs ({pct}%) were not seen by the camera and are only guessed along the string. A layout that is half guessed can look wrong on the garland. Check the picture first (the grey line should run smoothly).', { est, n, pct }) : '';
  if (!confirm(T('Write the scanned layout to {device}? The current layout is saved as a backup first and can be restored below.', { device: SC.device }) + warn)) return;
  try {
    const res = await send('api/scan/apply', { device: SC.device, scan_type: r.stats.mode, hidden: r.layout.map((p, i) => p.src === 'interp' ? i : -1).filter(i => i >= 0), coordinates: r.layout.map(p => r.is3d ? { x: p.x, y: p.y, z: p.z } : { x: p.x, y: p.y }) });
    toast(T('Layout written (LEDs: {n}). Backup: {backup}', { n: res.leds, backup: res.backup }), false, 8000); scanLoadBackups();
    SC.oldLayout = await api(`api/devices/${encodeURIComponent(SC.device)}/layout`); drawResults(); layoutChanged();
  } catch (e) { toast(T('Not applied: {error}', { error: TS(e.message) }), true, 8000); }
}

// Saved layouts of the selected garland (every write saves the layout it replaces): restore one if a scan wrote something wrong.
async function scanLoadBackups() {
  const el = document.getElementById('scan-backups'), dev = SC.device; if (!el || !dev) return;
  let list = [];
  try { list = await api(`api/devices/${encodeURIComponent(dev)}/layout/backups`); } catch (e) { el.textContent = T('Could not read the backups: {error}', { error: TS(e.message) }); return; }
  if (!list.length) { el.textContent = T('No saved layouts yet: the first write of a scan saves the layout that was on the garland.'); return; }
  const sel = h('select', { id: 'scan-backup-sel' }, list.map((b, i) => h('option', { value: b.name }, `${b.time} (${T('LEDs: {n}', { n: b.leds })})${i === list.length - 1 ? ' - ' + T('the oldest: before your first scan') : ''}`)));
  el.replaceChildren(h('div', { class: 'row' }, sel, h('button', { onclick: async () => {
    const name = sel.value; if (!confirm(T('Write the layout saved at {time} back to {dev}? The layout that is on the garland now is saved first.', { time: name.split('backup-')[1], dev }))) return;
    try {
      const res = await send('api/scan/restore', { device: dev, backup: name });
      toast(T('Layout restored (LEDs: {n}).', { n: res.leds }), false, 8000);
      SC.oldLayout = await api(`api/devices/${encodeURIComponent(dev)}/layout`); drawResults(); layoutChanged(); scanLoadBackups();
    } catch (e) { toast(T('Not restored: {error}', { error: TS(e.message) }), true, 8000); }
  } }, T('Restore this layout'))));
}

// Photos of the last scans that were sent for analysis, as zip files to save (a normal browser saves them; the Home Assistant app may not).
async function scanLoadDumps() {
  const el = document.getElementById('scan-dumps'); if (!el) return;
  let list = [];
  try { list = await api('api/scan/dump'); } catch (e) { el.textContent = T('Could not read the list: {error}', { error: TS(e.message) }); return; }
  if (!list.length) { el.textContent = T('No photos were sent yet: press "Send the photos of the last scan for analysis" after a scan.'); return; }
  el.replaceChildren(...list.map(d => h('div', {}, h('a', { href: `api/scan/dump/${d.id}.zip`, download: `${d.id}.zip`, target: '_blank' }, `${d.time} - ${d.id}.zip`), h('span', { class: 'muted' }, '  ' + T('files: {n}, {mb} MB', { n: d.files.length, mb: (d.bytes / 1e6).toFixed(1) })))));
}

function renderScan() {
  const root = document.getElementById('view-scan'); root.replaceChildren();
  const devs = (S.status || []).map(d => d.name);
  if (devs.length && !SC.running && SC.device !== (S.previewDevice || devs[0])) scanLoadMode(S.previewDevice || devs[0]);
  const video = h('video', { playsinline: '', muted: '', autoplay: '', style: 'width:100%;max-width:480px;border-radius:8px;background:#000' }); video.muted = true;
  SC.video = video; if (SC.stream) { video.srcObject = SC.stream; video.play().catch(() => {}); }
  const st = SC.result && SC.result.stats, r = SC.result, canvasStyle = 'max-width:100%;background:#000;border-radius:6px';
  const STYLE_NAME = { hue: N('hue-coded patterns (LEDs always lit)'), rgb: N('colour-bit patterns'), mono: N('white patterns') };
  const how = st && st.styles.map(x => T(STYLE_NAME[x])).join(' + ') + ', ' + (st.video ? T('filmed as a video') : T('photo by photo')) + (st.fellBack ? ' ' + T('(the chosen style was not read)') : ''), unit = st && st.styles.includes('hue') ? ' px' : '';
  root.append(
    h('div', { class: 'card', style: 'margin-bottom:12px' },
      h('h2', {}, T('Scan LED positions with the phone camera')),
      h('ol', { class: 'muted', style: 'margin:0 0 8px;padding-left:18px' },
        h('li', {}, T('Open this page on the phone through the https address of Home Assistant.')),
        h('li', {}, T('Darken the room. Put the phone on something steady so the whole garland is in view.')),
        h('li', {}, T('Press "Open camera", then "Start scan". The garland flashes patterns for about a minute; do not move the phone.')),
        h('li', {}, T('Check the result and press "Apply to the garland". The old layout is saved as a backup.'))),
      h('div', { class: 'muted', style: 'margin-bottom:8px' }, T((SCAN_MODES[SC.scanMode] || SCAN_MODES.flat).hint)),
      !window.isSecureContext ? h('div', { class: 'bad' }, T('This page is not on https ({page}), so the browser will not give it the camera.', { page: `${location.protocol}//${location.host}` })) : null,
      h('div', { class: 'row' },
        h('label', {}, T('Garland') + ' ', h('select', { id: 'scan-dev', disabled: SC.running, onchange: e => { setPreviewDevice(e.target.value); scanLoadMode(e.target.value); renderScan(); } }, devs.map(d => h('option', { value: d, selected: d === SC.device }, d)))),
        h('span', {}, T('Scan type') + ' ', helpBtn('scan_type', N('Scan type')), ' ', h('select', { id: 'scan-mode', disabled: SC.running, onchange: e => { SC.scanMode = e.target.value; scanSaveMode(); renderScan(); } },
          Object.entries(SCAN_MODES).map(([k, m]) => h('option', { value: k, disabled: !!m.disabled, selected: k === SC.scanMode }, T(m.label))))),
        h('span', {}, T('Patterns') + ' ', helpBtn('scan_style', N('Patterns')), ' ', h('select', { id: 'scan-style', disabled: SC.running, onchange: e => { SC.style = e.target.value; scanSaveMode(); } },
            [['hue', N('Hue, LEDs always lit (robust)')], ['rgb', N('Colour bits (fewest photos)')], ['mono', N('White on / off')]].map(([k, t]) => h('option', { value: k, selected: k === SC.style }, T(t))))),
        h('label', {}, h('input', { type: 'checkbox', checked: SC.videoScan, disabled: SC.running, onchange: e => { SC.videoScan = e.target.checked; scanSaveMode(); } }), T('Fast scan (video)') + ' ', helpBtn('scan_video', N('Fast scan (video)'))),
        h('button', { disabled: SC.running, onclick: async () => { try { await scanOpenCamera(); toast(T('Camera ready.')); renderScan(); } catch (e) { toast(e.message, true, 9000); } } }, T('Open camera')),
        h('button', { class: 'primary', disabled: SC.running || !SC.stream, onclick: runScan }, T('Start scan')),
        SC.waiting ? h('button', { class: 'primary', onclick: () => SC.resume && SC.resume() }, T('Next view')) : null,
        h('button', { disabled: SC.running || !SC.stream, title: T('Sets the camera exposure and checks that red and blue LEDs look different to it, without a scan. Do this first, in the dark, with the garland in view.'), onclick: cameraCheck }, T('Camera check')),
        h('button', { disabled: SC.running, title: T('Lights the garland step by step so you can check it by eye. No camera needed.'), onclick: lightTest }, T('Light test')),
        h('button', { disabled: !SC.running, onclick: () => { SC.cancel = true; if (SC.resume) SC.resume(); } }, T('Cancel'))),
      h('div', { class: 'bar', id: 'scan-bar', style: 'margin-top:8px' }, h('div', { style: 'width:0%' })),
      h('div', { id: 'scan-status', class: 'muted' }, SC.status || T('Idle.')),
      SC.checkText ? h('div', { class: 'muted', style: 'margin-top:4px' }, T('Last camera check:') + ' ' + SC.checkText) : null),
    h('div', { class: 'card', style: 'margin-bottom:12px' }, h('h3', {}, T('Camera')), video,
      SC.dump && SC.dump.photos.length ? h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { disabled: SC.running, onclick: scanSendPhotos, title: T('Uploads the photos of the last scan to the add-on, to find out why a scan went wrong') }, T('Send the photos of the last scan for analysis ({n})', { n: SC.dump.photos.length })),
        SC.dump.sent ? h('a', { href: `api/scan/dump/${SC.dump.id}.zip`, download: `${SC.dump.id}.zip`, style: 'align-self:center' }, T('Download the sent photos (.zip)')) : null) : ''),
    r ? h('div', { class: 'card' },
      h('h2', {}, T('Result')),
      h('div', {}, T('LEDs: {n}. Recognised by code: {decoded}, found one by one: {refined}, dropped as outliers: {dropped},', { n: st.n, decoded: st.decoded, refined: st.refined, dropped: st.dropped }) + ' ', h('b', { class: st.hidden && !st.mode.startsWith('tree') ? 'warn' : 'ok' }, T('not visible (estimated from their neighbours): {n}', { n: st.hidden }) + (st.mode.startsWith('tree') ? ' ' + T('(as expected for the far side of a tree)') : '')),
        h('span', { class: 'muted' }, `  ·  ${how}: ` + T('{kind} {blobs}, merged {merged}, invalid {invalid}, ambiguous {conflicts}, doubtful {uncertain}, corrected {corrected}, rejected by the check {rejected}, brightness {level}', { kind: st.styles.includes('hue') ? T('LEDs with pixels') : T('blobs'), blobs: st.blobs, merged: st.merged, invalid: st.invalid + unit, conflicts: st.conflicts, uncertain: st.uncertain + unit, corrected: st.corrected + unit, rejected: st.rejected + unit, level: st.level }))),
      r.is3d && r.merge ? h('div', { class: r.merge.align === 'common' ? 'muted' : 'warn' },
        r.merge.align === 'common' ? T('The two views were joined by LEDs that both saw: {used} (of {common}), mean mismatch {rms} px.', { used: r.merge.used, common: r.merge.common, rms: r.merge.rms })
          : T('Fewer than 6 LEDs were seen in both views ({common}), so the views were joined by their outlines only: the result is less exact. Frame the whole tree the same way in both views.', { common: r.merge.common })) : null,
      st.sep !== null && st.sep !== undefined ? h('div', { class: st.sep < 0.3 ? 'warn' : 'muted' }, T('Red against blue: distinctness {sep} (1 = perfect, the decoder gives up below 0.22; the bright cores of the LEDs are clipped, {clipped}% of the lit pixels, which does not matter: the colour is in the halo).', { sep: st.sep, clipped: st.clipped }) + (SC.lockInfo && SC.lockInfo.exposure ? ' ' + T('Camera set to {exposure}.', { exposure: SC.lockInfo.exposure }) : '')) : null,
      r.spikes && r.spikes.length ? h('div', { class: 'warn' }, T('LEDs that stood far away from both neighbours on the string and were put between them (most likely a stray detection): {n} ({list}).', { n: r.spikes.length, list: r.spikes.slice(0, 8).join(', ') + (r.spikes.length > 8 ? ', ...' : '') })) : null,
      SC.lockInfo ? h('div', { class: SC.lockInfo.missing.length ? 'warn' : 'muted' }, T('Camera:') + ' ' + (SC.lockInfo.done.length ? T('locked: {list}', { list: SC.lockInfo.done.map(x => T(x)).join(', ') }) : T('nothing could be locked')) + (SC.lockInfo.missing.length ? '; ' + T('not lockable here: {list} (the phone may change them during the scan; Chrome on Android locks the most)', { list: SC.lockInfo.missing.map(x => T(x)).join(', ') }) : '') + '.') : null,
      st.shift > 1.2 ? h('div', { class: st.shift > 6 ? 'warn' : 'muted' }, T('The phone moved by up to {px} px during the scan; every photo was moved back into place, but a tripod is still more exact.', { px: st.shift })) : null,
      h('div', { class: 'muted' }, T('Green = recognised, blue = found separately, orange = estimated. The grey line is the string in LED order and should run smoothly.')),
      h('div', { class: 'row', style: 'margin:8px 0' },
        h('label', {}, T('Rotate') + ' ', h('select', { onchange: e => { SC.opts.rot = Number(e.target.value); drawResults(); } }, [0, 1, 2, 3].map(q => h('option', { value: q, selected: q === SC.opts.rot }, `${q * 90}°`)))),
        h('label', {}, h('input', { type: 'checkbox', checked: SC.opts.flip, onchange: e => { SC.opts.flip = e.target.checked; drawResults(); } }), T('Mirror')),
        h('label', {}, T('Scale') + ' ', h('select', { onchange: e => { SC.opts.mode = e.target.value; drawResults(); } }, [['fit', N('keep proportions')], ['stretch', N('fill the unit box')]].map(([v, t]) => h('option', { value: v, selected: v === SC.opts.mode }, T(t))))), helpBtn('scan_fix', N('Rotate, mirror, scale'))),
      h('div', { class: 'row', style: 'align-items:flex-start' },
        ...r.views.map((_, k) => h('div', {}, h('div', { class: 'muted' }, r.is3d ? (k ? T('Camera view: back') : T('Camera view: front')) : T('Camera view')), h('canvas', { id: 'scan-cam' + k, style: canvasStyle }))),
        h('div', {}, h('div', { class: 'muted' }, T('Scanned layout (x: -1..1, y: 0..1)')), h('canvas', { id: 'scan-new', width: 360, height: 300, style: 'max-width:100%;background:#0b0b0d;border-radius:6px' })),
        r.is3d ? h('div', {}, h('div', { class: 'muted' }, T('Seen from above (x, z)')), h('canvas', { id: 'scan-top', width: 300, height: 300, style: 'max-width:100%;background:#0b0b0d;border-radius:6px' })) : null,
        h('div', {}, h('div', { class: 'muted' }, T('Layout now on the device')), h('canvas', { id: 'scan-old', width: 360, height: 300, style: 'max-width:100%;background:#0b0b0d;border-radius:6px' }))),
      h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'primary', onclick: applyScan }, T('Apply to the garland')))) : '');
  root.append(h('div', { class: 'card', style: 'margin-top:12px' }, h('h3', {}, T('Saved layouts (restore)')), h('div', { id: 'scan-backups', class: 'muted' }, T('Loading...'))),
    h('div', { class: 'card', style: 'margin-top:12px' }, h('h3', {}, T('Photos of the last scans (download)')), h('div', { id: 'scan-dumps', class: 'muted' }, T('Loading...'))));
  if (!SC.running) { const el = document.getElementById('scan-status'); if (el) el.textContent = SC.status || T('Idle.'); }
  drawResults(); scanLoadBackups(); scanLoadDumps();
}

window.addEventListener('beforeunload', () => { if (SC.running) navigator.sendBeacon('api/scan/stop'); });

