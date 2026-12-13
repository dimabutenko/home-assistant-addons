// The position scan: the screen only. The camera, the patterns and the decoding are the scripts of the old page
// (../static/scanlib.js, scanrun.js, scanworker.js), loaded when this page is first opened; they keep their state in SC.
import { Component, DestroyRef, ElementRef, afterRenderEffect, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CanDeactivateFn } from '@angular/router';
import { api } from './api';
import { confirm } from './confirm';
import { Help } from './help';
import { fill, lang, n, t, tServer } from './i18n';
import { clearClips } from './library';
import { Store } from './store';

declare const RU: Record<string, string> | undefined;
/** The state of the scan (scanrun.js): it lives as long as the browser page, a result is still there after a visit to another page. */
declare const SC: any;
declare const SCAN_MODES: Record<string, { label: string; hint?: string; disabled?: boolean }>;
declare const SRC_COLOR: Record<string, string>;
declare function scanOpenCamera(): Promise<void>;
declare function scanStopCamera(): void;
declare function scanLoadMode(device: string): void;
declare function scanSaveMode(): void;
declare function runScan(): Promise<void>;
declare function cameraCheck(): Promise<void>;
declare function lightTest(): Promise<void>;
declare function scanSendPhotos(): Promise<void>;
declare function buildLayout(result: any): { x: number; y: number; z?: number; src: string }[];
declare function drawCamera(canvas: HTMLCanvasElement, view: any, snap: Uint8Array): void;
declare function drawScatter(canvas: HTMLCanvasElement, layout: number[][], colors?: string[]): void;

const STYLES: [string, string][] = [['hue', n('Hue, LEDs always lit (robust)')], ['rgb', n('Colour bits (fewest photos)')], ['mono', n('White on / off')]];
const STYLE_NAMES: Record<string, string> = { hue: n('hue-coded patterns (LEDs always lit)'), rgb: n('colour-bit patterns'), mono: n('white patterns') };
const SCALES: [string, string][] = [['fit', n('keep proportions')], ['stretch', n('fill the unit box')]];

/** A text as scanrun.js wants it: it puts words inside sentences, so no capital letter is forced (t() does that). */
const plain = (s: string, vars?: Record<string, unknown>) => fill(lang() === 'ru' && typeof RU !== 'undefined' && RU[s] || s, vars);

// What the scripts show goes into these; `tick` says that something in SC changed.
const tick = signal(0);
const status = signal('');
const progress = signal(0);
const changed = () => tick.update(v => v + 1);

const script = (src: string) => new Promise<void>((resolve, reject) => {
  const el = Object.assign(document.createElement('script'), { src, onload: () => resolve(), onerror: () => { el.remove(); reject(new Error(src)); } });
  document.body.append(el);
});

let loading: Promise<void> | undefined;
function load(store: Store) {
  // the names the scripts expect; they are set before the scripts run, one of them translates while it loads
  Object.assign(window, {
    T: plain, TS: tServer, N: n, fill,
    api: (path: string) => api(path.replace(/^api\//, '')),
    send: (path: string, body: unknown) => api(path.replace(/^api\//, ''), body),
    toast: (msg: string, _error?: boolean, ms?: number) => store.say(tServer(msg), ms),
    scanStatus: (msg: string, frac?: number) => {
      SC.status = msg;
      status.set(msg);
      if (frac !== undefined) progress.set(100 * frac);
      changed();
    },
    renderScan: changed,
  });
  return loading ??= script('../static/scanlib.js').then(() => script('../static/scanrun.js')).then(() => {
    SC.base = '../';
    addEventListener('beforeunload', () => { if (SC.running) navigator.sendBeacon('../api/scan/stop'); });
  }).catch(e => { loading = undefined; throw e; });
}

/** A scan needs the camera picture of this page: leaving it stops the scan, after a question. */
export const leaveScan: CanDeactivateFn<unknown> = async () => {
  const dialog = inject(MatDialog);
  if (typeof SC === 'undefined' || !SC.running) return true;
  if (!await confirm(dialog, t('A scan is running. Stop it and leave the page?'), t('Stop the scan'))) return false;
  SC.cancel = true;
  SC.resume?.();
  while (SC.running) await new Promise(r => setTimeout(r, 100));
  return true;
};

@Component({
  selector: 'app-scan',
  imports: [Help, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatProgressBarModule, MatSelectModule,
    MatSlideToggleModule, MatTooltipModule],
  templateUrl: './scan.html',
  styleUrl: './scan.scss',
})
export class Scan {
  protected store = inject(Store);
  private dialog = inject(MatDialog);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private video = viewChild<ElementRef<HTMLVideoElement>>('video');
  protected readonly t = t;
  protected readonly status = status;
  protected readonly progress = progress;
  protected readonly styles = STYLES;
  protected readonly scales = SCALES;
  protected readonly turns = [0, 1, 2, 3];
  protected readonly secure = isSecureContext;
  protected readonly address = `${location.protocol}//${location.host}`;

  protected readonly ready = signal(false);
  protected readonly modes = computed(() => this.ready() ? Object.entries(SCAN_MODES).map(([key, m]) => ({ key, ...m })) : []);
  /** A copy of what the screen shows of SC. */
  protected readonly sc = computed(() => {
    tick();
    if (!this.ready()) return null;
    const mode = SCAN_MODES[SC.scanMode] ?? SCAN_MODES['flat'];
    return {
      mode: SC.scanMode as string, hint: mode.hint ?? '', style: SC.style as string, video: SC.videoScan as boolean,
      running: SC.running as boolean, waiting: SC.waiting as boolean, camera: !!SC.stream, check: SC.checkText as string,
      rot: SC.opts.rot as number, flip: SC.opts.flip as boolean, scale: SC.opts.mode as string,
      photos: (SC.dump?.photos.length ?? 0) as number, sent: (SC.dump?.sent ? SC.dump.id : '') as string,
    };
  });

  protected readonly result = computed(() => {
    tick();
    const r = this.ready() ? SC.result : null;
    if (!r) return null;
    let layout: ReturnType<typeof buildLayout>;
    try { layout = buildLayout(r); } catch (e) {
      return { error: t('Cannot join the views: {error}', { error: tServer((e as Error).message) }) };
    }
    const st = r.stats, tree = String(st.mode).startsWith('tree'), hue = st.styles.includes('hue'), unit = hue ? ' px' : '';
    const lock = SC.lockInfo, names = (list: string[]) => list.map(x => plain(x)).join(', ');
    const how = st.styles.map((x: string) => plain(STYLE_NAMES[x])).join(' + ') + ', '
      + (st.video ? plain('filmed as a video') : plain('photo by photo')) + (st.fellBack ? ' ' + plain('(the chosen style was not read)') : '');
    return {
      error: '', r, layout,
      device: r.device as string,
      is3d: r.is3d as boolean,
      views: (r.views as unknown[]).map((_, k) => r.is3d ? (k ? t('Camera view: back') : t('Camera view: front')) : t('Camera view')),
      counts: t('LEDs: {n}. Recognised by code: {decoded}, found one by one: {refined}, dropped as outliers: {dropped},',
        { n: st.n, decoded: st.decoded, refined: st.refined, dropped: st.dropped }),
      hidden: plain('not visible (estimated from their neighbours): {n}', { n: st.hidden }) + (tree ? ' ' + plain('(as expected for the far side of a tree)') : ''),
      hiddenBad: !!st.hidden && !tree,
      details: `${how}: ` + plain('{kind} {blobs}, merged {merged}, invalid {invalid}, ambiguous {conflicts}, doubtful {uncertain}, corrected {corrected}, rejected by the check {rejected}, brightness {level}',
        { kind: hue ? plain('LEDs with pixels') : plain('blobs'), blobs: st.blobs, merged: st.merged, invalid: st.invalid + unit, conflicts: st.conflicts,
          uncertain: st.uncertain + unit, corrected: st.corrected + unit, rejected: st.rejected + unit, level: st.level }),
      join: r.is3d && r.merge ? {
        bad: r.merge.align !== 'common',
        text: r.merge.align === 'common'
          ? t('The two views were joined by LEDs that both saw: {used} (of {common}), mean mismatch {rms} px.', { used: r.merge.used, common: r.merge.common, rms: r.merge.rms })
          : t('Fewer than 6 LEDs were seen in both views ({common}), so the views were joined by their outlines only: the result is less exact. Frame the whole tree the same way in both views.', { common: r.merge.common }),
      } : null,
      colours: st.sep === null || st.sep === undefined ? null : {
        bad: st.sep < 0.3,
        text: t('Red against blue: distinctness {sep} (1 = perfect, the decoder gives up below 0.22; the bright cores of the LEDs are clipped, {clipped}% of the lit pixels, which does not matter: the colour is in the halo).', { sep: st.sep, clipped: st.clipped })
          + (lock?.exposure ? ' ' + plain('Camera set to {exposure}.', { exposure: lock.exposure }) : ''),
      },
      spikes: r.spikes?.length
        ? t('LEDs that stood far away from both neighbours on the string and were put between them (most likely a stray detection): {n} ({list}).',
          { n: r.spikes.length, list: r.spikes.slice(0, 8).join(', ') + (r.spikes.length > 8 ? ', ...' : '') }) : '',
      lock: lock ? {
        bad: lock.missing.length > 0,
        text: t('Camera:') + ' ' + (lock.done.length ? plain('locked: {list}', { list: names(lock.done) }) : plain('nothing could be locked'))
          + (lock.missing.length ? '; ' + plain('not lockable here: {list} (the phone may change them during the scan; Chrome on Android locks the most)', { list: names(lock.missing) }) : '') + '.',
      } : null,
      shift: st.shift > 1.2 ? {
        bad: st.shift > 6,
        text: t('The phone moved by up to {px} px during the scan; every photo was moved back into place, but a tripod is still more exact.', { px: st.shift }),
      } : null,
    };
  });

  protected readonly backups = signal<{ name: string; time: string; leds: number }[] | null>(null);
  protected readonly backup = signal('');
  protected readonly backupError = signal('');
  protected readonly dumps = signal<{ id: string; time: string; files: string[]; bytes: number }[] | null>(null);
  protected readonly dumpError = signal('');

  constructor() {
    inject(DestroyRef).onDestroy(() => { if (this.ready()) scanStopCamera(); });
    load(this.store).then(() => { status.set(SC.status); this.ready.set(true); }).catch(e => this.store.fail(e));
    // the scan type is remembered per garland; a running scan keeps its garland
    const running = computed(() => !!this.sc()?.running);
    effect(() => {
      const device = this.store.device(), busy = running();
      if (!this.ready() || busy || !device) return;
      untracked(() => {
        if (SC.device !== device) { scanLoadMode(device); changed(); }
        void this.loadBackups(device);
      });
    });
    effect(() => {
      const video = this.video()?.nativeElement;
      if (!video || !this.ready()) return;
      video.muted = true;
      SC.video = video;
      if (SC.stream) { video.srcObject = SC.stream; void video.play().catch(() => {}); }
    });
    // the list of kept photos: at the start, after a scan and after sending
    const dumpsKey = computed(() => this.sc() ? `${this.sc()!.running} ${this.sc()!.sent}` : '');
    effect(() => { if (dumpsKey()) untracked(() => void this.loadDumps()); });
    afterRenderEffect(() => this.draw());
  }

  private draw() {
    const res = this.result();
    if (!res || !res.r) return;
    const canvas = (id: string) => this.host.nativeElement.querySelector<HTMLCanvasElement>('#' + id);
    res.r.views.forEach((view: any, k: number) => { const c = canvas('scan-cam' + k); if (c) drawCamera(c, view, view.snap); });
    const layout = res.layout!, colors = layout.map(p => SRC_COLOR[p.src]);
    const front = canvas('scan-new'), top = canvas('scan-top'), old = canvas('scan-old');
    if (front) drawScatter(front, layout.map(p => [p.x, p.y]), colors);
    if (top && res.is3d) drawScatter(top, layout.map(p => [p.x, p.z!]), colors);
    if (old && SC.oldLayout) drawScatter(old, SC.oldLayout);
  }

  protected setMode(mode: string) { SC.scanMode = mode; scanSaveMode(); changed(); }
  protected setStyle(style: string) { SC.style = style; scanSaveMode(); changed(); }
  protected setVideo(on: boolean) { SC.videoScan = on; scanSaveMode(); changed(); }
  protected setOption(key: 'rot' | 'flip' | 'mode', value: unknown) { SC.opts[key] = value; changed(); }

  protected async openCamera() {
    try {
      await scanOpenCamera();
      this.store.say(t('Camera ready.'));
    } catch (e) { this.store.say(tServer((e as Error).message), 9000); }
    changed();
  }

  private begin(what: () => Promise<void>) {
    SC.device = this.store.device();
    progress.set(0);
    void what();
  }

  protected start() { this.begin(runScan); }
  protected check() { this.begin(cameraCheck); }
  protected test() { this.begin(lightTest); }
  protected next() { SC.resume?.(); }
  protected cancel() { SC.cancel = true; SC.resume?.(); }
  protected send() { void scanSendPhotos(); }

  private async loadBackups(device: string) {
    this.backupError.set('');
    try {
      const list = await api<{ name: string; time: string; leds: number }[]>(`devices/${encodeURIComponent(device)}/layout/backups`);
      if (device !== this.store.device()) return;
      this.backups.set(list);
      this.backup.set(list[0]?.name ?? '');
    } catch (e) {
      this.backups.set(null);
      this.backupError.set(t('Could not read the backups: {error}', { error: tServer((e as Error).message) }));
    }
  }

  private async loadDumps() {
    this.dumpError.set('');
    try { this.dumps.set(await api('scan/dump')); } catch (e) {
      this.dumpError.set(t('Could not read the list: {error}', { error: tServer((e as Error).message) }));
    }
  }

  protected mb(bytes: number) { return (bytes / 1e6).toFixed(1); }

  /** A written layout changes every picture; the one "on the device now" is read again. */
  private async written(device: string) {
    if (SC.result?.device === device) SC.oldLayout = await api(`devices/${encodeURIComponent(device)}/layout`);
    changed();
    clearClips();
    await this.store.refresh();
    await this.loadBackups(this.store.device());
  }

  protected async apply() {
    const res = this.result();
    if (!res?.r) return;
    const r = res.r, device = res.device!, layout = res.layout!;
    const count = layout.length, est = layout.filter(p => p.src === 'interp').length, pct = Math.round(100 * est / count);
    const warn = pct >= 30 ? '\n\n' + t('CAREFUL: {est} of {n} LEDs ({pct}%) were not seen by the camera and are only guessed along the string. A layout that is half guessed can look wrong on the garland. Check the picture first (the grey line should run smoothly).', { est, n: count, pct }) : '';
    const question = t('Write the scanned layout to {device}? The current layout is saved as a backup first and can be restored below.', { device });
    if (!await confirm(this.dialog, question + warn, t('Write'))) return;
    try {
      const out = await api<{ leds: number; backup: string }>('scan/apply', {
        device, scan_type: r.stats.mode, hidden: layout.map((p, i) => p.src === 'interp' ? i : -1).filter(i => i >= 0),
        coordinates: layout.map(p => r.is3d ? { x: p.x, y: p.y, z: p.z } : { x: p.x, y: p.y }),
      });
      this.store.say(t('Layout written (LEDs: {n}). Backup: {backup}', { n: out.leds, backup: out.backup }), 8000);
      await this.written(device);
    } catch (e) { this.store.say(t('Not applied: {error}', { error: tServer((e as Error).message) }), 8000); }
  }

  protected async restore() {
    const device = this.store.device(), name = this.backup();
    const question = t('Write the layout saved at {time} back to {dev}? The layout that is on the garland now is saved first.', { time: name.split('backup-')[1], dev: device });
    if (!name || !await confirm(this.dialog, question, t('Restore'))) return;
    try {
      const out = await api<{ leds: number }>('scan/restore', { device, backup: name });
      this.store.say(t('Layout restored (LEDs: {n}).', { n: out.leds }), 8000);
      await this.written(device);
    } catch (e) { this.store.say(t('Not restored: {error}', { error: tServer((e as Error).message) }), 8000); }
  }
}
