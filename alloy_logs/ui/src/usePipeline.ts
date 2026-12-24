import { useEffect, useState } from 'react';
import type { PipelineData } from './model/api.ts';

export type Health = Record<string, string>;

/** The parsed files (our backend) and the component health (Alloy API, optional). URLs are relative to /pipeline/. */
export function usePipeline() {
  const [pipeline, setPipeline] = useState<PipelineData>();
  const [health, setHealth] = useState<Health>({});
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('api/pipeline')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setPipeline)
      .catch((e: Error) => setError(e.message));
    fetch('../api/v0/web/components')
      .then((r) => (r.ok ? r.json() : []))
      .then((list: { localID: string; health: { state: string } }[]) =>
        setHealth(Object.fromEntries(list.map((c) => [c.localID, c.health.state]))),
      )
      .catch(() => undefined);
  }, []);

  return { pipeline, health, error };
}
