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
  const { pipeline, health, error, reload, loadHealth } = usePipeline();
  const processId = useRoute();
  const [selection, setSelection] = useState<Selection>();
  const all = useMemo(() => (pipeline ? components(pipeline) : []), [pipeline]);
  const process = all.find((c) => c.id === processId);
  const [dirty, setDirty] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [saved, setSaved] = useState('');
  // Unsaved text keeps the panel open over navigation.
  useEffect(() => {
    if (!dirty) setSelection(undefined);
  }, [processId]);
  useEffect(() => {
    if (!dirty) setBlocked(false);
  }, [dirty]);
  // Run-time errors show up a moment after the reload.
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(loadHealth, 5000);
    return () => clearTimeout(timer);
  }, [saved, loadHealth]);

  const select = (title: string, name: string, element: Component | Stage['data']) => {
    if (dirty) return setBlocked(true);
    const file = pipeline!.files.find((f) => f.name === name)!;
    setSaved('');
    setSelection({ title, where: `${name}:${element.line}`, file, element });
  };
  const close = () => setSelection(undefined);
  const reloadAll = () => {
    close();
    reload();
  };
  const showComponent = (c: Component) => select(c.id, c.file, c);
  const openComponent = (c: Component) =>
    c.name === 'loki.process' ? (location.hash = `#/process/${c.id}`) : showComponent(c);
  const showStage = (s: Stage) => select(s.title, process!.file, s.data);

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
        <a className="download" href="api/download" download>Download</a>
      </header>
      {error && <p className="banner">Cannot load the pipeline: {error}</p>}
      {pipeline?.stale && <p className="banner">The files changed since the add-on started: Alloy still runs the previous version.</p>}
      {pipeline?.files.filter((f) => f.error).map((f) => <p className="banner" key={f.name}>{f.error}</p>)}
      {blocked && <p className="banner">Save or discard the changes first.</p>}
      {saved && (
        <p className="banner">
          Saved {saved}. An error at run time shows as a red component. <button type="button" onClick={() => setSaved('')}>OK</button>
        </p>
      )}
      <main>
        <div className="canvas">
          {process
            ? <StageGraph key={process.id} stages={process.stages} onSelect={showStage} />
            : pipeline && <ComponentGraph components={all} health={health} onOpen={openComponent} />}
        </div>
        {selection && (
          <Details
            key={`${selection.file.name}:${selection.element.start}`} selection={selection} editable={!!pipeline?.editable}
            onDirty={setDirty} onClose={close} onReload={reloadAll}
            onSaved={(name) => {
              setSaved(name);
              reloadAll();
            }}
          />
        )}
      </main>
    </div>
  );
}
