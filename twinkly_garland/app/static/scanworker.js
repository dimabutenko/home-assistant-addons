// Runs the slow functions of the detection library off the page's thread (scanWork in scanrun.js).
'use strict';
importScripts('scanlib.js');

onmessage = e => {
  const { id, fn, arg } = e.data;
  try { postMessage({ id, out: ScanLib[fn](arg) }); } catch (err) { postMessage({ id, error: String(err && err.message || err) }); }
};
