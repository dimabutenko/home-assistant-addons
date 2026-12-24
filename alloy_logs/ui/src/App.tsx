import { useEffect, useMemo, useState } from 'react';
import { ComponentGraph } from './ComponentGraph.tsx';
import { Details } from './Details.tsx';
import type { Selection } from './Details.tsx';
import { components } from './model/graph.ts';
import type { Component } from './model/graph.ts';
import type { Stage } from './model/stage.ts';
import { StageGraph } from './StageGraph.tsx';
import { usePipeline } from './usePipeline.ts';

/** The page is `#/` (components) or `#/process/<component id>` (its stages). */
function useRoute(): string | undefined {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const update = () => setHash(location.hash);
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  return hash.startsWith('#/process/') ? decodeURIComponent(hash.slice('#/process/'.length)) : undefined;
}

export function App() {
  const { pipeline, health, error } = usePipeline();
  const processId = useRoute();
  const [selection, setSelection] = useState<Selection>();
  const all = useMemo(() => (pipeline ? components(pipeline) : []), [pipeline]);
  const process = all.find((c) => c.id === processId);
  useEffect(() => setSelection(undefined), [processId]);

  const showComponent = (c: Component) =>
    setSelection({ title: c.id, where: `${c.file}:${c.line}`, comment: c.comment, raw: c.raw });
  const openComponent = (c: Component) =>
    c.name === 'loki.process' ? (location.hash = `#/process/${c.id}`) : showComponent(c);
  const showStage = (s: Stage) =>
    setSelection({ title: s.title, where: `${process!.file}:${s.data.line}`, comment: s.data.comment, raw: s.data.raw });

  return (
    <div className="app">
      <header>
        <a href="../">Alloy UI</a>
        <a href="#/">Pipeline</a>
        {process && (
          <>
            <span>{process.id}</span>
            <button type="button" onClick={() => showComponent(process)}>Source</button>
          </>
        )}
      </header>
      {error && <p className="banner">Cannot load the pipeline: {error}</p>}
      {pipeline?.stale && <p className="banner">The files changed since the add-on started: Alloy still runs the previous version.</p>}
      {pipeline?.files.filter((f) => f.error).map((f) => <p className="banner" key={f.name}>{f.error}</p>)}
      <main>
        <div className="canvas">
          {process
            ? <StageGraph key={process.id} stages={process.stages} onSelect={showStage} />
            : pipeline && <ComponentGraph components={all} health={health} onOpen={openComponent} />}
        </div>
        {selection && <Details selection={selection} onClose={() => setSelection(undefined)} />}
      </main>
    </div>
  );
}
