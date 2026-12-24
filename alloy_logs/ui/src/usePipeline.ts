import { useCallback, useEffect, useState } from 'react';
import type { PipelineData } from './model/api.ts';

export type Health = Record<string, string>;

/** The parsed files (our backend) and the component health (Alloy API, optional). URLs are relative to /pipeline/. */
export function usePipeline() {
  const [pipeline, setPipeline] = useState<PipelineData>();
  const [health, setHealth] = useState<Health>({});
  const [error, setError] = useState('');

  const loadHealth = useCallback(() => {
    fetch('../api/v0/web/components')
      .then((r) => (r.ok ? r.json() : []))
      .then((list: { localID: string; health: { state: string } }[]) =>
        setHealth(Object.fromEntries(list.map((c) => [c.localID, c.health.state]))),
      )
      .catch(() => undefined);
  }, []);

  const reload = useCallback(() => {
    fetch('api/pipeline')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: PipelineData) => {
        setPipeline(data);
        setError('');
      })
      .catch((e: Error) => setError(e.message));
    loadHealth();
  }, [loadHealth]);

  useEffect(reload, [reload]);

  return { pipeline, health, error, reload, loadHealth };
}
