import { useEffect, useState } from 'react';
import { parseMetrics, parseReasons } from './model/metrics.ts';
import type { Sample } from './model/metrics.ts';

const PERIOD = 5000;

/** The last two samples of the Alloy counters, read while the page is visible. The URL is relative to /pipeline/. */
export function useMetrics(): { before?: Sample; now?: Sample } {
  const [samples, setSamples] = useState<{ before?: Sample; now?: Sample }>({});

  useEffect(() => {
    let stopped = false;
    const load = () => {
      if (document.hidden) return;
      fetch('../metrics')
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((text) => {
          if (!stopped) setSamples((s) => ({ before: s.now, now: { time: Date.now(), counters: parseMetrics(text), reasons: parseReasons(text) } }));
        })
        // Without counters the cards show no numbers.
        .catch(() => { if (!stopped) setSamples({}); });
    };
    load();
    const timer = setInterval(load, PERIOD);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);

  return samples;
}
