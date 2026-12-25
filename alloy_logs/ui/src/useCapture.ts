import { useEffect, useRef, useState } from 'react';
import { MAX_CAPTURED, readStream } from './model/capture.ts';
import type { Captured } from './model/capture.ts';

const LIMIT = 5 * 60_000;
const PAUSE = 2000;

/**
 * Collects the entries of the live debugging streams of the components until Stop, the line limit or 5 minutes. The
 * lines are kept only here.
 */
export function useCapture(ids: string[]) {
  const [lines, setLines] = useState<Captured[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef<AbortController>(undefined);
  const stop = () => running.current?.abort();
  // Leaving the page or showing another component ends the streams.
  const key = ids.join(' ');
  useEffect(() => {
    setLines([]);
    setError('');
    return stop;
  }, [key]);

  const start = () => {
    stop();
    const control = new AbortController();
    running.current = control;
    const { signal } = control;
    let count = 0;
    setLines([]);
    setError('');
    setBusy(true);
    const timer = setTimeout(() => control.abort(), LIMIT);

    const read = async (id: string) => {
      // A stream without entries is cut by the proxy after a while: open it again.
      while (!signal.aborted) {
        const response = await fetch(`../api/v0/web/debug/${id}?sampleProb=1`, { signal });
        if (!response.ok || !response.body) {
          throw new Error(`${id}: ${(await response.text()).trim() || `HTTP ${response.status}`}`);
        }
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = '';
        for (;;) {
          const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }));
          if (done || signal.aborted) break;
          const { entries, rest } = readStream(buffer + value);
          buffer = rest;
          const taken = entries.slice(0, MAX_CAPTURED - count);
          count += taken.length;
          if (taken.length) setLines((all) => [...all, ...taken]);
          if (count >= MAX_CAPTURED) control.abort();
        }
        if (!signal.aborted) await new Promise((resolve) => setTimeout(resolve, PAUSE));
      }
    };

    void Promise.all(ids.map(read))
      .catch((e: Error) => {
        if (!signal.aborted) setError(e.message);
        control.abort();
      })
      .finally(() => {
        clearTimeout(timer);
        if (running.current === control) setBusy(false);
      });
  };

  return { lines, busy, error, start, stop };
}

export type CaptureState = ReturnType<typeof useCapture>;
