// LED position scan: the detection library (pure functions, testable). Loaded by the page and by scanworker.js.
'use strict';

const ScanLib = (() => {
  const grayDecode = g => { let b = 0; for (; g; g >>= 1) b ^= g; return b; };

  function blur3(src, w, h) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      tmp[i] = (src[i - (x > 0 ? 1 : 0)] + src[i] + src[i + (x < w - 1 ? 1 : 0)]) / 3;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      out[i] = (tmp[i - (y > 0 ? w : 0)] + tmp[i] + tmp[i + (y < h - 1 ? w : 0)]) / 3;
    }
    return out;
  }

  function percentile(arr, p) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < arr.length; i++) hist[Math.min(255, Math.round(arr[i]))]++;
    let target = arr.length * p / 100, acc = 0;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= target) return v; }
    return 255;
  }

  // Connected components (8-neighbourhood) of mask; returns labels (0 = background) and the count.
  function components(mask, w, h) {
    const labels = new Int32Array(w * h);
    let count = 0; const stack = [];
    for (let s = 0; s < w * h; s++) {
      if (!mask[s] || labels[s]) continue;
      count++; labels[s] = count; stack.push(s);
      while (stack.length) {
        const i = stack.pop(), x = i % w, y = (i - x) / w;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (mask[j] && !labels[j]) { labels[j] = count; stack.push(j); }
        }
      }
    }
    return { labels, count };
  }

  function otsu(values, lo = 0.25, hi = 0.75) {
    if (values.length < 4) return 0.5;
    const bins = 32, hist = new Array(bins).fill(0);
    for (const v of values) hist[Math.min(bins - 1, Math.max(0, Math.floor(v * bins)))]++;
    const total = values.length; let sum = 0; for (let i = 0; i < bins; i++) sum += i * hist[i];
    let wB = 0, sumB = 0, best = 0, thr = bins / 2;
    for (let i = 0; i < bins; i++) {
      wB += hist[i]; if (!wB) continue;
      const wF = total - wB; if (!wF) break;
      sumB += i * hist[i];
      const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) ** 2;
      if (between > best) { best = between; thr = i + 1; }
    }
    return Math.min(hi, Math.max(lo, thr / bins));
  }

  // Error correction for the code frames (a Hamming code over the bits of the Gray code): r extra "check" frames, each the XOR of a
  // subset of the code bits. A LED whose bits and checks do not agree was read wrongly (a merged blob, a flicker): one wrong bit is corrected,
  // anything worse is rejected instead of ending up at a wrong place. Every code bit gets its own non-zero r-bit signature (never a single 1,
  // those belong to the check bits themselves), so the signature of the disagreement says which bit is wrong.
  function eccLayout(nb) {
    let r = 2; while ((1 << r) - 1 - r < nb) r++;
    const cols = []; for (let v = 3; cols.length < nb; v++) if (v & (v - 1)) cols.push(v);
    return { r, cols, sets: Array.from({ length: r }, (_, j) => cols.map((c, k) => (c >> j) & 1 ? k : -1).filter(k => k >= 0)) };
  }
  const grayOf = i => i ^ (i >> 1);
  // LEDs lit in check frame j
  function checkLeds(n, nb, j) {
    const { sets } = eccLayout(nb), out = [];
    for (let i = 0; i < n; i++) { const g = grayOf(i); let p = 0; for (const k of sets[j]) p ^= (g >> k) & 1; if (p) out.push(i); }
    return out;
  }
  // bits: data bits read from the photos, checks: the check bits; returns the corrected data bits or null
  function eccDecode(bits, checks, nb) {
    const { cols, sets } = eccLayout(nb); let syn = 0;
    for (let j = 0; j < sets.length; j++) { let p = checks[j]; for (const k of sets[j]) p ^= bits[k]; syn |= p << j; }
    if (!syn) return { bits, fixed: false };
    const k = cols.indexOf(syn);
    if (k >= 0) { const b = bits.slice(); b[k] ^= 1; return { bits: b, fixed: true }; }
    if (!(syn & (syn - 1))) return { bits, fixed: false };  // a single check bit was read wrongly: the data are fine
    return null;
  }

  // Which LEDs are lit for code bit k: k < nb is bit k of the Gray code, the rest are the check bits.
  function bitLeds(n, nb, k) {
    if (k >= nb) return checkLeds(n, nb, k - nb);
    const out = []; for (let i = 0; i < n; i++) if ((grayOf(i) >> k) & 1) out.push(i);
    return out;
  }
  // Frames of the code: nb data bits + the check bits. In colour mode one frame carries three bits (red, green and blue of each LED
  // are three independent lamps), so a scan needs a third of the photos; bits[c] = the code bit carried by colour c (-1: none).
  function framePlan(nb, colour) {
    const total = nb + eccLayout(nb).r, per = colour ? 3 : 1, out = [];
    for (let f = 0; f < total; f += per) out.push({ bits: Array.from({ length: per }, (_, c) => f + c < total ? f + c : -1) });
    return out;
  }

  // Unmixing: the camera does not see "red LED -> red channel" exactly (crosstalk of the Bayer filter, white balance, a different order of
  // the LED colours). So every blob gets its own 3x3 response matrix B from three photos with all LEDs red / green / blue
  // (B[c][j] = camera channel c with LED colour j on). A code photo gives the blob's camera vector v, and B s = v gives how much of each
  // LED colour is on (about 0 or 1). Mono mode is the same with 1x1 matrices.
  function inv3(B) {
    const [[a, b, c], [d, e, f], [g, h, i]] = B;
    const A = e * i - f * h, Bq = -(d * i - f * g), C = d * h - e * g, det = a * A + b * Bq + c * C;
    if (!isFinite(det) || det === 0) return null;
    const r = [[A, -(b * i - c * h), b * f - c * e], [Bq, a * i - c * g, -(a * f - c * d)], [C, -(a * h - b * g), a * e - b * d]];
    return { m: r.map(row => row.map(x => x / det)), det };
  }

  // darkP: planes of the dark photo (1 plane = mono, 3 = R,G,B), dark / all: luma of the dark / all-on photo (all is used to find the blobs),
  // cal[j] = planes of the photo with LED colour j on everywhere (mono: [all planes]), frames[f] = { planes, bits } (see framePlan),
  // nb = number of data bits (the frames carry nb + check bits).
  function detect({ w, h, dark, all, darkP, cal, frames, nb, n }) {
    const N = w * h, ref = new Float32Array(N), d = darkP.length;
    for (let i = 0; i < N; i++) ref[i] = Math.max(0, all[i] - dark[i]);
    const blurred = blur3(ref, w, h);
    const peak = percentile(blurred, 99.9), T = Math.max(8, 0.25 * peak);
    const mask = new Uint8Array(N); for (let i = 0; i < N; i++) mask[i] = blurred[i] > T ? 1 : 0;
    const { labels, count } = components(mask, w, h);
    const area = new Float64Array(count + 1), sx = new Float64Array(count + 1), sy = new Float64Array(count + 1), sw = new Float64Array(count + 1);
    const calS = cal.map(ph => ph.map(() => new Float64Array(count + 1)));
    const frS = frames.map(f => f.planes.map(() => new Float64Array(count + 1)));
    for (let i = 0; i < N; i++) {
      const l = labels[i]; if (!l) continue;
      const x = i % w, y = (i - x) / w, r = ref[i];
      area[l]++; sx[l] += x * r; sy[l] += y * r; sw[l] += r;
      for (let j = 0; j < cal.length; j++) for (let c = 0; c < d; c++) calS[j][c][l] += Math.max(0, cal[j][c][i] - darkP[c][i]);
      for (let f = 0; f < frames.length; f++) for (let c = 0; c < d; c++) frS[f][c][l] += Math.max(0, frames[f].planes[c][i] - darkP[c][i]);
    }
    const comps = [];
    for (let l = 1; l <= count; l++) if (area[l] >= 2 && sw[l] > 0) comps.push(l);
    const areas = comps.map(l => area[l]).sort((a, b) => a - b), med = areas[areas.length >> 1] || 1;
    const total = frames.reduce((m, f) => Math.max(m, ...f.bits), -1) + 1;
    const ratios = Array.from({ length: total }, () => new Array(comps.length).fill(NaN));
    let ill = 0; const illSet = new Set();
    comps.forEach((l, ci) => {
      let inv = null;
      if (d === 1) { const b = calS[0][0][l]; if (b > 0) inv = { m: [[1 / b]] }; }
      else {
        const B = [0, 1, 2].map(c => [0, 1, 2].map(j => calS[j][c][l])), cols = [0, 1, 2].map(j => Math.hypot(B[0][j], B[1][j], B[2][j]));
        const iv = inv3(B);
        // Hadamard ratio: 1 for three independent colours, near 0 when two colours look the same to the camera (a saturated blob)
        if (iv && cols.every(x => x > 0) && Math.abs(iv.det) / (cols[0] * cols[1] * cols[2]) > 0.2) inv = iv;
      }
      if (!inv) { illSet.add(ci); return; }
      frames.forEach((f, fi) => {
        const v = frS[fi].map(a => a[l]);
        for (let j = 0; j < d; j++) {
          const k = f.bits[j]; if (k < 0) continue;
          let s = 0; for (let c = 0; c < d; c++) s += inv.m[j][c] * v[c];
          ratios[k][ci] = Math.max(-0.5, Math.min(1.5, s));
        }
      });
    });
    ill = illSet.size;
    const thr = ratios.map(r => otsu(r.filter(x => !isNaN(x))));
    const byIdx = new Map(); let invalid = 0, merged = 0, uncertain = 0, corrected = 0, rejected = 0;
    const nChecks = total - nb;
    comps.forEach((l, ci) => {
      if (area[l] > 5 * med) { merged++; return; }
      if (illSet.has(ci)) { uncertain++; return; }
      let rd = [], cd = [], margins = [];
      for (let k = 0; k < total; k++) {
        const bit = ratios[k][ci] > thr[k] ? 1 : 0; margins.push(Math.abs(ratios[k][ci] - thr[k]));
        (k < nb ? rd : cd).push(bit);
      }
      const doubtful = margins.filter(m => m < 0.15).length;
      // without check frames one doubtful bit is too many; with them one wrong bit is corrected, two are not
      if (nChecks ? doubtful > 1 : doubtful > 0) { uncertain++; return; }
      if (nChecks) {
        const dec = eccDecode(rd, cd, nb);
        if (!dec) { rejected++; return; }
        if (dec.fixed) corrected++;
        rd = dec.bits;
      }
      let code = 0; for (let k = 0; k < rd.length; k++) if (rd[k]) code |= 1 << k;
      const idx = grayDecode(code);
      if (idx >= n) { invalid++; return; }
      if (!byIdx.has(idx)) byIdx.set(idx, []);
      byIdx.get(idx).push({ u: sx[l] / sw[l], v: sy[l] / sw[l], area: area[l] });
    });
    const pts = new Array(n).fill(null); let conflicts = 0;
    for (const [idx, list] of byIdx) { if (list.length === 1) pts[idx] = { ...list[0], src: 'code' }; else conflicts++; }
    return { pts, peak, threshold: T, blobs: comps.length, merged, invalid, conflicts, uncertain, corrected, rejected, ill };
  }

  // Hue-coded frames, decoded pixel by pixel (the way the Twinkly app does it, with our own code): in every code frame EVERY LED is lit,
  // red for a 0 and blue for a 1 (nothing is switched off, so a LED is visible in every photo and no brightness threshold is needed:
  // the colour decides). Two photos with all LEDs red / all blue give every pixel its own response to the two colours; a code photo is
  // un-mixed with them (v = a * red + c * blue, least squares over the three camera channels): a pure 0 is (1, 0), a pure 1 is (0, 1),
  // a pixel between two LEDs of different colours is a mixture and is doubtful. Every pixel collects its bits over all frames,
  // the check bits correct one doubtful or wrong bit, and the pixel then "votes" for the LED whose code it carries. A LED is where its
  // pixels are (brightness-weighted centre of the pixels within a few pixels of their median): merged blobs do not matter, the pixels at
  // the centre of every LED still carry its own code and the pixels in between are dropped.
  // darkP: planes of the dark photo, calR / calB: planes of all-red / all-blue, frames[k]: planes of the photo carrying code bit k
  // (data bits first, then the check bits), dark / all: luma (all is only used for `peak`), exclude: pixels not to be used.
  function detectHue({ w, h, dark, all, darkP, calR, calB, frames, nb, n, exclude }) {
    const N = w * h, ref = new Float32Array(N), q = new Float32Array(N), sw = new Float32Array(N);
    for (let i = 0; i < N; i++) ref[i] = Math.max(0, all[i] - dark[i]);
    const peak = percentile(blur3(ref, w, h), 99.9);
    for (let i = 0; i < N; i++) {
      let a = 0, b = 0;
      for (let c = 0; c < 3; c++) { a += Math.max(0, calR[c][i] - darkP[c][i]); b += Math.max(0, calB[c][i] - darkP[c][i]); }
      q[i] = Math.min(a, b) / 3; sw[i] = (a + b) / 6;
    }
    const T = Math.max(6, 0.1 * percentile(q, 99.9)), total = frames.length, nChecks = total - nb;  // 0.1: tuned on real photos of a tree (0.2 left dim LEDs out)
    const R0 = Math.max(5, 0.012 * w), MIN_PIX = 2;
    const byIdx = new Map(); let pixels = 0, ill = 0, invalid = 0, uncertain = 0, corrected = 0, rejected = 0;
    const rv = [0, 0, 0], bv = [0, 0, 0];
    for (let i = 0; i < N; i++) {
      if (q[i] <= T || (exclude && exclude[i])) continue;
      pixels++;
      let rr = 0, bb = 0, rb = 0;
      for (let c = 0; c < 3; c++) {
        rv[c] = Math.max(0, calR[c][i] - darkP[c][i]); bv[c] = Math.max(0, calB[c][i] - darkP[c][i]);
        rr += rv[c] * rv[c]; bb += bv[c] * bv[c]; rb += rv[c] * bv[c];
      }
      const det = rr * bb - rb * rb;
      if (!(det > 0.05 * rr * bb)) { ill++; continue; }  // the two colours look the same here (a saturated pixel)
      const bits = new Array(total); let doubtful = 0, bad = false;
      for (let k = 0; k < total && !bad; k++) {
        const P = frames[k]; let rvv = 0, bvv = 0;
        for (let c = 0; c < 3; c++) { const v = Math.max(0, P[c][i] - darkP[c][i]); rvv += rv[c] * v; bvv += bv[c] * v; }
        const a = (bb * rvv - rb * bvv) / det, cc = (rr * bvv - rb * rvv) / det, t = a + cc;
        if (t < 0.3 || t > 2.5) { bad = true; break; }
        const d = (cc - a) / t, m = Math.abs(d);
        if (m < 0.4) { bad = true; break; }
        if (m < 0.7) doubtful++;
        bits[k] = cc > a ? 1 : 0;
      }
      if (bad || doubtful > (nChecks ? 2 : 0)) { uncertain++; continue; }
      let rd = bits.slice(0, nb);
      if (nChecks) {
        const dec = eccDecode(rd, bits.slice(nb), nb);
        if (!dec) { rejected++; continue; }
        if (dec.fixed) corrected++;
        rd = dec.bits;
      }
      let code = 0; for (let k = 0; k < rd.length; k++) if (rd[k]) code |= 1 << k;
      const idx = grayDecode(code);
      if (idx >= n) { invalid++; continue; }
      let L = byIdx.get(idx); if (!L) byIdx.set(idx, L = { x: [], y: [], w: [] });
      const x = i % w; L.x.push(x); L.y.push((i - x) / w); L.w.push(sw[i]);
    }
    const med = a => { const s = [...a].sort((u, v) => u - v); return s[s.length >> 1]; };
    const pts = new Array(n).fill(null); let conflicts = 0;
    for (const [idx, L] of byIdx) {
      const mx = med(L.x), my = med(L.y); let sx = 0, sy = 0, s = 0, kept = 0;
      for (let j = 0; j < L.x.length; j++) if (Math.hypot(L.x[j] - mx, L.y[j] - my) <= R0) { sx += L.x[j] * L.w[j]; sy += L.y[j] * L.w[j]; s += L.w[j]; kept++; }
      if (kept < MIN_PIX || s <= 0) continue;
      if (L.x.length - kept > kept) { conflicts++; continue; }  // two separate places claim this code: nobody is sure
      pts[idx] = { u: sx / s, v: sy / s, area: kept, src: 'code' };
    }
    return { pts, peak, threshold: T, blobs: byIdx.size, merged: 0, invalid, conflicts, uncertain, corrected, rejected, ill, pixels };
  }

  // LEDs worth checking one by one: far from their neighbours on the string (a wrongly decoded
  // blob) or standing alone in a run of missing LEDs (nothing to compare with).
  function suspicious(pts, aloneToo = true) {
    const known = []; pts.forEach((p, i) => p && known.push(i));
    const d = [];
    for (let i = 0; i + 1 < pts.length; i++) if (pts[i] && pts[i + 1]) d.push(Math.hypot(pts[i].u - pts[i + 1].u, pts[i].v - pts[i + 1].v));
    d.sort((a, b) => a - b); const med = d[d.length >> 1] || 1, out = [];
    known.forEach((i, k) => {
      const a = known[k - 1], b = known[k + 1];
      const da = a === undefined ? null : Math.hypot(pts[i].u - pts[a].u, pts[i].v - pts[a].v) / (i - a);
      const db = b === undefined ? null : Math.hypot(pts[i].u - pts[b].u, pts[i].v - pts[b].v) / (b - i);
      const far = (da === null || da > 3 * med) && (db === null || db > 3 * med) && (da !== null || db !== null);
      const alone = (a === undefined || i - a > 1) && (b === undefined || b - i > 1);
      if (far || (aloneToo && alone)) out.push(i);
    });
    return out;
  }

  // A LED that stands far from BOTH of its neighbours on the string while the neighbours stand close to each other is a spike (a
  // stray detection, an estimate that went wrong): it is put halfway between its neighbours. The ends are checked against their one
  // neighbour. keys: the coordinate names ('u','v' or 'x','y','z'). Works on the complete string, after the gaps are filled.
  function despike(pts, keys, { far = 8, near = 4, passes = 2 } = {}) {
    const out = pts.map(p => ({ ...p })), n = out.length, fixed = [];
    const d = (a, b) => Math.hypot(...keys.map(k => out[a][k] - out[b][k]));
    for (let pass = 0; pass < passes; pass++) {
      const st = []; for (let i = 0; i + 1 < n; i++) st.push(d(i, i + 1));
      const nz = st.filter(x => x > 1e-9).sort((a, b) => a - b), med = nz[nz.length >> 1] || 1e-9;
      let any = false;
      for (let i = 0; i < n; i++) {
        const a = i - 1, c = i + 1; let rep = null;
        if (a >= 0 && c < n) { if (Math.min(d(a, i), d(i, c)) > far * med && d(a, c) < near * med) rep = k => (out[a][k] + out[c][k]) / 2; }
        else if (i === 0 && n > 2) { if (d(0, 1) > far * med && d(1, 2) < near * med) rep = k => 2 * out[1][k] - out[2][k]; }
        else if (i === n - 1 && n > 2) { if (d(n - 1, n - 2) > far * med && d(n - 2, n - 3) < near * med) rep = k => 2 * out[n - 2][k] - out[n - 3][k]; }
        if (rep) { for (const k of keys) out[i][k] = rep(k); out[i].src = 'interp'; fixed.push(i); any = true; }
      }
      if (!any) break;
    }
    return { pts: out, fixed: [...new Set(fixed)] };
  }

  // How clearly the camera tells the all-red photo from the all-blue one, as the decoder needs it: over the lit pixels the sine of the angle between
  // the pixel's response to red and its response to blue (the three camera channels as a vector; 1 = completely different, 0 = the same
  // colour, which is what a blown-out white LED looks like). The decoder un-mixes the channels, so the crosstalk between them (a red LED
  // also lights the blue channel a bit) does not matter, only this angle does; it gives up below 0.22. And the share of lit pixels where a
  // channel is at its limit.
  function separation(darkP, calR, calB) {
    const N = calR[0].length, q = new Float32Array(N);
    for (let i = 0; i < N; i++) { let a = 0, b = 0; for (let c = 0; c < 3; c++) { a += Math.max(0, calR[c][i] - darkP[c][i]); b += Math.max(0, calB[c][i] - darkP[c][i]); } q[i] = Math.min(a, b) / 3; }
    const T = Math.max(6, 0.2 * percentile(q, 99.9)), sn = []; let lit = 0, clipped = 0;
    for (let i = 0; i < N; i++) {
      if (q[i] <= T) continue; lit++;
      let rr = 0, bb = 0, rb = 0;
      for (let c = 0; c < 3; c++) { const r = Math.max(0, calR[c][i] - darkP[c][i]), b = Math.max(0, calB[c][i] - darkP[c][i]); rr += r * r; bb += b * b; rb += r * b; }
      sn.push(Math.sqrt(Math.max(0, 1 - rb * rb / (rr * bb + 1e-9))));
      if (Math.max(calR[0][i], calR[1][i], calR[2][i], calB[0][i], calB[1][i], calB[2][i]) >= 250) clipped++;
    }
    sn.sort((u, v) => u - v);
    const m = sn.length ? sn[sn.length >> 1] : 0;
    return { sepR: m, sepB: m, sep: m, lit, satShare: lit ? clipped / lit : 0 };
  }

  // ---- a shaking phone -------------------------------------------------------------------------------------------------------------
  const lumaOf = planes => {
    if (planes.length === 1) return planes[0];
    const o = new Float32Array(planes[0].length); for (let i = 0; i < o.length; i++) o[i] = 0.299 * planes[0][i] + 0.587 * planes[1][i] + 0.114 * planes[2][i];
    return o;
  };
  function down2(a, w, h) {
    const W = w >> 1, H = h >> 1, o = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 2 * y * w + 2 * x; o[y * W + x] = (a[i] + a[i + 1] + a[i + w] + a[i + w + 1]) / 4; }
    return { a: o, w: W, h: H };
  }
  // normalised correlation of A(x) with B(x + d) over the part where both exist
  function corr(A, B, w, h, dx, dy) {
    const x0 = Math.max(0, -dx), x1 = Math.min(w, w - dx), y0 = Math.max(0, -dy), y1 = Math.min(h, h - dy);
    let s = 0, na = 0, nb = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const a = A[y * w + x], b = B[(y + dy) * w + x + dx]; s += a * b; na += a * a; nb += b * b; }
    return s / Math.sqrt(na * nb + 1e-9);
  }
  // How far a photo is moved against a reference: img(x + d) matches ref(x). Both are the light of the LEDs (the dark photo taken off). Found
  // coarsely on a quarter-size picture (+-24 px at full size), refined on a half-size one and then with a parabola through the correlation
  // of the neighbours (about 0.1 px). null when the photo does not look like the reference (a score under 0.2).
  function estimateShift(ref, img, w, h, range = 6) {
    const r2 = down2(ref, w, h), i2 = down2(img, w, h), r4 = down2(r2.a, r2.w, r2.h), i4 = down2(i2.a, i2.w, i2.h);
    let best = -1, bx = 0, by = 0;
    for (let dy = -range; dy <= range; dy++) for (let dx = -range; dx <= range; dx++) { const c = corr(r4.a, i4.a, r4.w, r4.h, dx, dy); if (c > best) { best = c; bx = dx; by = dy; } }
    let cb = -1, cx = 0, cy = 0;
    for (let dy = 2 * by - 1; dy <= 2 * by + 1; dy++) for (let dx = 2 * bx - 1; dx <= 2 * bx + 1; dx++) { const c = corr(r2.a, i2.a, r2.w, r2.h, dx, dy); if (c > cb) { cb = c; cx = dx; cy = dy; } }
    if (cb < 0.2) return null;
    const par = (m, c, p) => { const d = m - 2 * c + p; return d < 0 ? Math.max(-1, Math.min(1, 0.5 * (m - p) / d)) : 0; };
    const sx = par(corr(r2.a, i2.a, r2.w, r2.h, cx - 1, cy), cb, corr(r2.a, i2.a, r2.w, r2.h, cx + 1, cy));
    const sy = par(corr(r2.a, i2.a, r2.w, r2.h, cx, cy - 1), cb, corr(r2.a, i2.a, r2.w, r2.h, cx, cy + 1));
    return { dx: 2 * (cx + sx), dy: 2 * (cy + sy), score: cb };
  }
  // the plane moved back: out(x) = plane(x + d), bilinear; what comes from outside the picture is 0
  function shiftPlane(p, w, h, dx, dy) {
    const out = new p.constructor(w * h), ix = Math.floor(dx), iy = Math.floor(dy), fx = dx - ix, fy = dy - iy, add = p.constructor === Uint8Array ? 0.5 : 0;
    for (let y = 0; y < h; y++) {
      const sy = y + iy; if (sy < 0 || sy + 1 >= h) continue;
      for (let x = 0; x < w; x++) {
        const sx = x + ix; if (sx < 0 || sx + 1 >= w) continue;
        const i = sy * w + sx;
        out[y * w + x] = ((p[i] * (1 - fx) + p[i + 1] * fx) * (1 - fy) + (p[i + w] * (1 - fx) + p[i + w + 1] * fx) * fy) + add;
      }
    }
    return out;
  }

  // How many LEDs the decoder can read at this brightness, counted from the all-red and the all-blue photo: the number of connected areas of
  // LED size (4 to 400 pixels) in which both photos are more than T above the dark photo, nothing is clipped (under 245), the response to red and to
  // blue differ by an angle of at least minSin, and the light is a PEAK: at least `ratio` times the mean of the 45 x 45 pixels round it (the glow of
  // the wall and of the branches is smooth and does not pass; without this the count kept growing with the exposure, to 529 for a tree of which about
  // 375 LEDs are in view, because the glow broke up into pieces of LED size). The halo of an LED qualifies, its clipped core does not have to; LEDs that
  // run into each other form one big area and are lost; LEDs that are too dim give no area. On the real scans (LEDs found by the scan, count): 168 ->
  // 101, 248 -> 233, 302 -> 300, 307 -> 303 (exposures 2.7, 48, automatic, 663).
  function readableBlobs(darkP, calR, calB, w, h, { T = 15, minSin = 0.3, clip = 245, minArea = 4, maxArea = 400, win = 45, ratio = 4 } = {}) {
    const N = w * h, mask = new Uint8Array(N), q = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let sr = 0, sb = 0, rr = 0, bb = 0, rb = 0, mx = 0;
      for (let c = 0; c < 3; c++) {
        const r = Math.max(0, calR[c][i] - darkP[c][i]), b = Math.max(0, calB[c][i] - darkP[c][i]);
        sr += r; sb += b; rr += r * r; bb += b * b; rb += r * b; mx = Math.max(mx, calR[c][i], calB[c][i]);
      }
      q[i] = Math.min(sr, sb) / 3;
      if (q[i] <= T || mx >= clip) continue;
      if (Math.sqrt(Math.max(0, 1 - rb * rb / (rr * bb + 1e-9))) >= minSin) mask[i] = 1;
    }
    // mean of q over the window round every pixel (integral image; at the border the part of the window that exists)
    const I = new Float64Array((w + 1) * (h + 1)), hw = win >> 1;
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += q[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - hw), y1 = Math.min(h, y + hw + 1);
      for (let x = 0; x < w; x++) {
        const i = y * w + x; if (!mask[i]) continue;
        const x0 = Math.max(0, x - hw), x1 = Math.min(w, x + hw + 1);
        const sum = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
        if (q[i] <= ratio * sum / ((x1 - x0) * (y1 - y0))) mask[i] = 0;
      }
    }
    const { labels, count } = components(mask, w, h), area = new Int32Array(count + 1);
    for (let i = 0; i < N; i++) if (labels[i]) area[labels[i]]++;
    let n = 0; for (let l = 1; l <= count; l++) if (area[l] >= minArea && area[l] <= maxArea) n++;
    return n;
  }

  const maxArr = (a, b) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = Math.max(a[i], b[i]); return o; };
  const minArr = (a, b) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = Math.min(a[i], b[i]); return o; };

  // Pixels that changed between two "everything off" photos: flickering lights, a moving phone. Grown by 3 px.
  function unstableMask(d1, d2, w, h, thr = 25) {
    const m = new Uint8Array(w * h), out = new Uint8Array(w * h);
    for (let i = 0; i < m.length; i++) m[i] = Math.abs(d1[i] - d2[i]) > thr ? 1 : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!m[y * w + x]) continue;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h) out[ny * w + nx] = 1; }
    }
    return out;
  }

  function blobCentres(w, h, dark, all) {
    const N = w * h, ref = new Float32Array(N);
    for (let i = 0; i < N; i++) ref[i] = Math.max(0, all[i] - dark[i]);
    const b = blur3(ref, w, h), T = Math.max(8, 0.25 * percentile(b, 99.9)), mask = new Uint8Array(N);
    for (let i = 0; i < N; i++) mask[i] = b[i] > T ? 1 : 0;
    const { labels, count } = components(mask, w, h), sx = new Float64Array(count + 1), sy = new Float64Array(count + 1), sw = new Float64Array(count + 1), ar = new Float64Array(count + 1);
    for (let i = 0; i < N; i++) { const l = labels[i]; if (!l) continue; const x = i % w, y = (i - x) / w; sx[l] += x * ref[i]; sy[l] += y * ref[i]; sw[l] += ref[i]; ar[l]++; }
    const out = []; for (let l = 1; l <= count; l++) if (ar[l] >= 2 && sw[l] > 0) out.push([sx[l] / sw[l], sy[l] / sw[l]]);
    return out;
  }

  // How far did the phone move between two sets of photos (median shift of the LED blobs, px)?
  function motion(w, h, dark1, all1, dark2, all2) {
    const c1 = blobCentres(w, h, dark1, all1), c2 = blobCentres(w, h, dark2, all2), dx = [], dy = [];
    if (c1.length < 20 || c2.length < 20) return null;
    for (const [x, y] of c1) {
      let best = null, bd = 1e9;
      for (const [u, v] of c2) { const d = Math.hypot(u - x, v - y); if (d < bd) { bd = d; best = [u - x, v - y]; } }
      if (bd < 15) { dx.push(best[0]); dy.push(best[1]); }
    }
    if (dx.length < 20) return null;
    dx.sort((a, b) => a - b); dy.sort((a, b) => a - b);
    const mx = dx[dx.length >> 1], my = dy[dy.length >> 1];
    return { dx: mx, dy: my, shift: Math.hypot(mx, my), n: dx.length };
  }

  // Bounding box (with a margin) of the LEDs found so far: single-LED shots look only there.
  function roiOf(pts, w, h, grow = null) {
    const got = pts.filter(Boolean); if (got.length < 40) return null;
    const us = got.map(p => p.u).sort((a, b) => a - b), vs = got.map(p => p.v).sort((a, b) => a - b), q = Math.floor(got.length * 0.01);
    const mx = Math.max(30, 0.08 * w), my = Math.max(30, 0.08 * h);
    const bw = us[us.length - 1 - q] - us[q], bh = vs[vs.length - 1 - q] - vs[q];
    // a tree: what was recognised by code may stop well short of the top (dense, merged blobs), so the search area is stretched upwards
    const gx = grow ? Math.max(mx, grow.x * bw) : mx, gt = grow ? Math.max(my, grow.top * bh) : my, gb = grow ? Math.max(my, grow.bottom * bh) : my;
    return { x0: Math.max(0, us[q] - gx), x1: Math.min(w - 1, us[us.length - 1 - q] + gx), y0: Math.max(0, vs[q] - gt), y1: Math.min(h - 1, vs[vs.length - 1 - q] + gb) };
  }

  // Brightest blob of (frame - dark) inside `roi` (if given) and outside `exclude` (if given); null if nothing stands out.
  function singleBlob({ w, h, dark, frame, minPeak, roi, exclude }) {
    const N = w * h, d = new Float32Array(N);
    for (let i = 0; i < N; i++) d[i] = Math.max(0, frame[i] - dark[i]);
    if (roi || exclude) for (let i = 0; i < N; i++) {
      const x = i % w, y = (i - x) / w;
      if ((roi && (x < roi.x0 || x > roi.x1 || y < roi.y0 || y > roi.y1)) || (exclude && exclude[i])) d[i] = 0;
    }
    const b = blur3(d, w, h); let peak = 0; for (let i = 0; i < N; i++) if (b[i] > peak) peak = b[i];
    if (peak < minPeak) return null;
    const T = Math.max(6, 0.4 * peak), mask = new Uint8Array(N); for (let i = 0; i < N; i++) mask[i] = b[i] > T ? 1 : 0;
    const { labels, count } = components(mask, w, h);
    if (!count) return null;
    const sx = new Float64Array(count + 1), sy = new Float64Array(count + 1), sw = new Float64Array(count + 1);
    for (let i = 0; i < N; i++) { const l = labels[i]; if (!l) continue; const x = i % w, y = (i - x) / w; sx[l] += x * d[i]; sy[l] += y * d[i]; sw[l] += d[i]; }
    let best = 1; for (let l = 2; l <= count; l++) if (sw[l] > sw[best]) best = l;
    return { u: sx[best] / sw[best], v: sy[best] / sw[best] };
  }

  // Mislabelled or misplaced LEDs: neighbours on the string are about one step apart, so a LED whose distance per index to BOTH its
  // previous and its next known LED is far above the typical step is not on the string. The typical step is the median distance
  // between LEDs with consecutive numbers (taken from the inner ones); the limit is `factor` times that. The first and the last known LED
  // have only one neighbour and are never dropped. Repeated until nothing more is dropped.
  function filterOutliers(pts, { factor = 5, passes = 4 } = {}) {
    const out = pts.map(p => p && { ...p }), removed = [];
    for (let pass = 0; pass < passes; pass++) {
      const known = []; out.forEach((p, i) => p && known.push(i));
      if (known.length < 5) break;
      const dist = (a, b) => Math.hypot(out[a].u - out[b].u, out[a].v - out[b].v);
      let steps = []; for (let k = 1; k + 2 < known.length; k++) if (known[k + 1] - known[k] === 1) steps.push(dist(known[k], known[k + 1]));
      if (steps.length < 8) { steps = []; for (let k = 0; k + 1 < known.length; k++) if (known[k + 1] - known[k] <= 4) steps.push(dist(known[k], known[k + 1]) / (known[k + 1] - known[k])); }
      if (steps.length < 3) break;
      steps.sort((a, b) => a - b); const limit = factor * steps[steps.length >> 1], drop = [];
      for (let k = 1; k + 1 < known.length; k++) {
        const a = known[k - 1], b = known[k], c = known[k + 1];
        if (Math.min(dist(a, b) / (b - a), dist(b, c) / (c - b)) > limit) drop.push(b);
      }
      if (!drop.length) break;
      for (const i of drop) { out[i] = null; removed.push(i); }
    }
    return { pts: out, removed };
  }

  // Tree seen from one side: among the LEDs nobody recognised by code some are only too close together (merged blobs) and a photo of
  // each one alone finds them, others are really hidden and nothing will ever show. The merged ones come in short runs between recognised LEDs
  // (a run of 25 missing LEDs is the far side of the tree), so the runs of at most `maxGap` LEDs are searched first, the shortest first; a long run
  // only gets a probe at each of its two ends (LEDs at the edge of the tree are squeezed together in the photo) and the ends are followed inward
  // while they show. The search stops at `limit` photos or, after `trial` photos, when fewer than `minRate` of them found a LED. A short run is
  // probed with a stride of 3; between two probes that both show nothing the LEDs are taken as hidden, next to a hit the LEDs in between are searched too.
  async function searchRuns(pts, probe, { limit = 60, stride = 3, maxGap = 12, trial = 30, minRate = 0.05, check = () => {}, progress = () => {} } = {}) {
    const runs = []; let a = -1;
    for (let i = 0; i <= pts.length; i++) {
      const miss = i < pts.length && !pts[i];
      if (miss && a < 0) a = i;
      if (!miss && a >= 0) { runs.push([a, i - 1]); a = -1; }
    }
    let used = 0, found = 0, skipped = 0;
    const todo = runs.filter(r => r[1] - r[0] + 1 <= maxGap).sort((x, y) => (x[1] - x[0]) - (y[1] - y[0]));
    const longRuns = runs.filter(r => r[1] - r[0] + 1 > maxGap);
    const tryOne = async i => { check(); used++; progress(used, limit, i); const b = await probe(i); if (b) { pts[i] = { ...b, src: 'single' }; found++; } return !!b; };
    const stop = () => used >= limit || (used >= trial && found < minRate * used);
    for (const [s0, e0] of todo) {
      if (stop()) return { used, found, skipped, truncated: true };
      const idx = []; for (let i = s0; i <= e0; i += stride) idx.push(i); if (idx[idx.length - 1] !== e0) idx.push(e0);
      const hit = []; for (const i of idx) { if (used >= limit) return { used, found, skipped, truncated: true }; hit.push(await tryOne(i)); }
      for (let k = 0; k + 1 < idx.length; k++) {
        const gap = idx[k + 1] - idx[k] - 1; if (gap <= 0) continue;
        if (!hit[k] && !hit[k + 1]) { skipped += gap; continue; }
        for (let i = idx[k] + 1; i < idx[k + 1]; i++) { if (used >= limit) return { used, found, skipped, truncated: true }; await tryOne(i); }
      }
    }
    for (const [s0, e0] of longRuns) {  // the far side: only the two ends, walking inward while they show
      skipped += e0 - s0 + 1;
      for (const [start, dir] of [[s0, 1], [e0, -1]]) {
        if (stop()) return { used, found, skipped, truncated: true };
        for (let i = start, c = 0; i >= s0 && i <= e0 && c < 8; i += dir, c++) { if (used >= limit || !(await tryOne(i))) break; skipped--; }
      }
    }
    return { used, found, skipped };
  }

  // Catmull-Rom through four known LEDs (Barry-Goldman form, knots = LED numbers, so unevenly spaced neighbours are handled): the curve
  // runs through p1 and p2 and its direction there follows the neighbours p0 and p3, which a straight line ignores.
  function cr1(t0, t1, t2, t3, p0, p1, p2, p3, t) {
    const L = (ta, tb, pa, pb) => tb === ta ? pa : pa + (pb - pa) * (t - ta) / (tb - ta);
    const a1 = L(t0, t1, p0, p1), a2 = L(t1, t2, p1, p2), a3 = L(t2, t3, p2, p3);
    return L(t1, t2, L(t0, t2, a1, a2), L(t1, t3, a2, a3));
  }
  // value at LED i between known[pos] and known[pos+1]; get(idx) = the value of a known LED. At the ends the missing neighbour is a mirror image.
  function crAt(known, pos, get, i) {
    const a = known[pos], b = known[pos + 1], pa = get(a), pb = get(b);
    let t0, p0, t3, p3;
    if (pos > 0) { t0 = known[pos - 1]; p0 = get(t0); } else { t0 = a - (b - a); p0 = 2 * pa - pb; }
    if (pos + 2 < known.length) { t3 = known[pos + 2]; p3 = get(t3); } else { t3 = b + (b - a); p3 = 2 * pb - pa; }
    return cr1(t0, a, b, t3, p0, pa, pb, p3, i);
  }

  // Fill gaps along the string (neighbouring LEDs are physically adjacent) with a Catmull-Rom curve through the known LEDs on both sides
  // (a long gap between close neighbours must not swing wildly: the curve may leave the straight line by at most 0.4 of the gap's length).
  // With `arc` (a tree seen from one side) a long hidden run whose ends are far apart sideways is the string going round the back of the
  // tree: its x follows a half cosine (LEDs bunch up near the edges, as they do when they are spread evenly round a cone) while y is the curve.
  function interpolate(pts, { arc = false } = {}) {
    const out = pts.map(p => p && { ...p }), known = []; out.forEach((p, i) => p && known.push(i));
    if (!known.length) return out;
    const us = known.map(i => pts[i].u), width = Math.max(...us) - Math.min(...us);
    let pos = 0;
    for (let i = 0; i < out.length; i++) {
      if (out[i]) continue;
      while (pos + 1 < known.length && known[pos + 1] < i) pos++;
      if (known[pos] < i && pos + 1 < known.length) {
        const a = known[pos], b = known[pos + 1], t = (i - a) / (b - a), A = pts[a], B = pts[b];
        const round = arc && b - a >= 8 && Math.abs(B.u - A.u) > 0.4 * width;
        const lu = A.u + (B.u - A.u) * t, lv = A.v + (B.v - A.v) * t, lim = 0.4 * Math.hypot(B.u - A.u, B.v - A.v);
        let u = round ? A.u + (B.u - A.u) * (1 - Math.cos(Math.PI * t)) / 2 : crAt(known, pos, k => pts[k].u, i), v = crAt(known, pos, k => pts[k].v, i);
        const du = u - lu, dv = v - lv, m = Math.hypot(du, dv);
        if (m > lim) { const f = lim / m; u = lu + du * f; v = lv + dv * f; }
        out[i] = { u, v, src: 'interp' };
      } else { const k = known[pos] < i ? known[pos] : known[0]; out[i] = { u: out[k].u, v: out[k].v, src: 'interp' }; }  // beyond the ends: the nearest seen LED (a continuation of the string was tried on real photos and was worse)
    }
    return out;
  }

  // Camera pixels -> a frame with x to the right and y up: rot = quarter turns, flip = mirror x. Nothing scaled yet. Missing LEDs stay null.
  function orient(pts, { rot = 0, flip = false } = {}) {
    return pts.map(p => {
      if (!p) return null;
      let c = [p.u, -p.v];
      for (let r = 0; r < rot; r++) c = [-c[1], c[0]];
      if (flip) c = [-c[0], c[1]];
      return { x: c[0], y: c[1], src: p.src };
    });
  }

  // Camera pixels -> layout [-1,1] x [0,1] (y up). rot: quarter turns, flip: mirror x, mode: fit | stretch.
  function toLayout(pts, { rot = 0, flip = false, mode = 'fit' } = {}) {
    const c = orient(pts, { rot, flip }).map(p => [p.x, p.y]);
    const xs = c.map(p => p[0]), ys = c.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const W = (x1 - x0) || 1, H = (y1 - y0) || 1;
    if (mode === 'stretch') return c.map(([x, y]) => ({ x: 2 * (x - x0) / W - 1, y: (y - y0) / H }));
    const s = Math.min(2 / W, 1 / H), xc = (x0 + x1) / 2;
    return c.map(([x, y]) => ({ x: (x - xc) * s, y: (y - y0) * s }));
  }

  const quant = (arr, q) => { const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.max(0, Math.round(q * (a.length - 1))))]; };

  // A tree seen from the front and from the back (the phone on the opposite side, or the tree turned by 180 degrees) -> a 3D layout.
  // A, B: oriented points (see orient) of the two views, null where a LED was not seen. The back view is the front view mirrored, so it is
  // flipped in x and then moved and scaled onto the front view with the LEDs that BOTH views saw (a least-squares fit that throws out
  // the worst matches and repeats). With fewer than 6 of them the two outlines are laid over each other instead (the same height, the same
  // centre). Then the tree is taken as a cone: for every height the half width R(y) of what was seen (from the 95th percentile of the
  // distance from the axis in a band of heights, gaps filled, smoothed); a LED seen from the front sits on the circle of that radius at
  // z = +sqrt(R^2 - x^2), one seen from the back at z = -sqrt(...). A LED nobody saw is put between its known neighbours: the height by a
  // Catmull-Rom curve, the angle round the axis along the shorter arc, the radius from the profile (a spiral, as the Twinkly app does).
  function merge3d(A, B, { mode = 'fit' } = {}) {
    const n = A.length, Bm = B.map(p => p && { x: -p.x, y: p.y, src: p.src });
    const common = []; for (let i = 0; i < n; i++) if (A[i] && Bm[i]) common.push(i);
    const fit = idx => {
      const m = f => idx.reduce((s, i) => s + f(i), 0) / idx.length;
      const ax = m(i => A[i].x), ay = m(i => A[i].y), bx = m(i => Bm[i].x), by = m(i => Bm[i].y);
      let num = 0, den = 0; for (const i of idx) { num += (A[i].x - ax) * (Bm[i].x - bx) + (A[i].y - ay) * (Bm[i].y - by); den += (Bm[i].x - bx) ** 2 + (Bm[i].y - by) ** 2; }
      const s = den > 0 ? num / den : NaN;
      return { s, tx: ax - s * bx, ty: ay - s * by };
    };
    const res = (f, i) => Math.hypot(A[i].x - (f.s * Bm[i].x + f.tx), A[i].y - (f.s * Bm[i].y + f.ty));
    let T = null, align = 'common', rms = 0, used = 0;
    if (common.length >= 6) {
      let use = common, f = fit(use);
      for (let pass = 0; pass < 3 && isFinite(f.s); pass++) {
        const r = use.map(i => res(f, i)), m = quant(r, 0.5), keep = use.filter((_, k) => r[k] <= Math.max(2.5 * m, 1e-9));
        if (keep.length < 6 || keep.length === use.length) break;
        use = keep; f = fit(use);
      }
      if (isFinite(f.s) && f.s > 0.25 && f.s < 4) { T = f; used = use.length; rms = Math.sqrt(use.reduce((s, i) => s + res(f, i) ** 2, 0) / use.length); }
    }
    if (!T) {
      align = 'outline';
      const ext = P => { const a = P.filter(Boolean); return { y0: quant(a.map(p => p.y), 0.01), y1: quant(a.map(p => p.y), 0.99), x0: quant(a.map(p => p.x), 0.01), x1: quant(a.map(p => p.x), 0.99) }; };
      const ea = ext(A), eb = ext(Bm), s = ((ea.y1 - ea.y0) / (eb.y1 - eb.y0)) || 1;
      T = { s, tx: (ea.x0 + ea.x1) / 2 - s * (eb.x0 + eb.x1) / 2, ty: ea.y0 - s * eb.y0 };
    }
    const P = new Array(n).fill(null);
    for (let i = 0; i < n; i++) {
      const a = A[i], b = Bm[i] && { x: T.s * Bm[i].x + T.tx, y: T.s * Bm[i].y + T.ty };
      if (a && b) P[i] = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, side: 1, src: a.src };
      else if (a) P[i] = { x: a.x, y: a.y, side: 1, src: a.src };
      else if (b) P[i] = { x: b.x, y: b.y, side: -1, src: Bm[i].src };
    }
    const known = []; P.forEach((p, i) => p && known.push(i));
    if (known.length < 5) throw new Error(T('Too few LEDs were seen in the two views to build the tree.'));
    const xs = known.map(i => P[i].x), cx = (quant(xs, 0.01) + quant(xs, 0.99)) / 2, ys = known.map(i => P[i].y);
    const y0 = Math.min(...ys), y1 = Math.max(...ys), H = (y1 - y0) || 1;
    // half width of the tree at every height
    const nb = Math.max(6, Math.min(30, Math.round(known.length / 10))), bands = Array.from({ length: nb }, () => []);
    for (const i of known) bands[Math.min(nb - 1, Math.floor((P[i].y - y0) / H * nb))].push(Math.abs(P[i].x - cx));
    let Rb = bands.map(b => b.length >= 3 ? quant(b, 0.95) : NaN);
    const have = Rb.map((v, k) => isNaN(v) ? -1 : k).filter(k => k >= 0);
    if (!have.length) throw new Error(T('Could not measure the width of the tree.'));
    const Rraw = Rb;
    Rb = Rraw.map((v, k) => {
      if (!isNaN(v)) return v;
      const lo = have.filter(q => q < k).pop(), hi = have.find(q => q > k);
      if (lo === undefined) return Rraw[hi]; if (hi === undefined) return Rraw[lo];
      return Rraw[lo] + (Rraw[hi] - Rraw[lo]) * (k - lo) / (hi - lo);
    });
    const Rf = Rb; Rb = Rf.map((v, k) => (Rf[Math.max(0, k - 1)] + v + Rf[Math.min(nb - 1, k + 1)]) / 3);
    const Rmax = Math.max(...Rb), Rmin = 0.03 * Rmax;
    const R = y => { const q = (y - y0) / H * nb - 0.5, k = Math.max(0, Math.min(nb - 1, Math.floor(q))), k2 = Math.min(nb - 1, k + 1), f = Math.max(0, Math.min(1, q - k)); return Math.max(Rmin, Rb[k] + (Rb[k2] - Rb[k]) * f); };
    // known LEDs: on the circle of their height (height, angle)
    const Y = new Array(n), TH = new Array(n);
    for (const i of known) {
      const p = P[i], r = R(p.y), xr = Math.max(-1, Math.min(1, (p.x - cx) / r));
      Y[i] = p.y; TH[i] = Math.atan2(p.side * Math.sqrt(1 - xr * xr), xr);
    }
    const out = new Array(n); let pos = 0;
    for (let i = 0; i < n; i++) {
      let y, th; const src = P[i] ? P[i].src : 'interp';
      if (P[i]) { y = Y[i]; th = TH[i]; }
      else {
        while (pos + 1 < known.length && known[pos + 1] < i) pos++;
        if (known[pos] < i && pos + 1 < known.length) {
          const a = known[pos], b = known[pos + 1], t = (i - a) / (b - a);
          const ly = Y[a] + (Y[b] - Y[a]) * t; y = crAt(known, pos, k => Y[k], i);
          const lim = 0.4 * Math.abs(Y[b] - Y[a]); if (Math.abs(y - ly) > lim) y = ly + Math.sign(y - ly) * lim;
          let d = TH[b] - TH[a]; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
          th = TH[a] + d * t;
        } else { const k = known[pos] < i ? known[pos] : known[0]; y = Y[k]; th = TH[k]; }
      }
      const r = R(y); out[i] = { x: r * Math.cos(th), y, z: r * Math.sin(th), src };
    }
    const maxX = Math.max(...out.map(p => Math.abs(p.x))) || 1;
    const s = mode === 'stretch' ? 1 / maxX : Math.min(1 / maxX, 1 / H), sy = mode === 'stretch' ? 1 / H : s;
    return { pts: out.map(p => ({ x: p.x * s, y: (p.y - y0) * sy, z: p.z * s, src: p.src })), common: common.length, used, align, rms: +rms.toFixed(2), scale: +T.s.toFixed(3) };
  }

  return { readableBlobs, lumaOf, estimateShift, shiftPlane, separation, despike, detect, detectHue, eccLayout, checkLeds, bitLeds, framePlan, suspicious, orient, merge3d, cr1, singleBlob, interpolate, searchRuns, filterOutliers, toLayout, percentile, blur3, maxArr, minArr, unstableMask, motion, roiOf };
})();
