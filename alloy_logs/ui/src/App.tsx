import { useEffect, useMemo, useState } from 'react';
import logo from './assets/alloy-logo.svg';
import { ComponentGraph } from './ComponentGraph.tsx';
import { Details } from './Details.tsx';
import type { Selection } from './Details.tsx';
import { useUnsaved } from './Editor.tsx';
import type { FileData } from './model/api.ts';
import { locate, openChain, stageData } from './model/chain.ts';
import type { Chain, Item, Place, Result } from './model/chain.ts';
import type { Fields } from './model/edit.ts';
import { components } from './model/graph.ts';
import type { Component } from './model/graph.ts';
import type { Drop } from './model/layout.ts';
import { createStage } from './model/stage.ts';
import { Review } from './Review.tsx';
import { StageActions } from './StageActions.tsx';
import { StageForm } from './StageForm.tsx';
import { StageGraph } from './StageGraph.tsx';
import { usePipeline } from './usePipeline.ts';

/** What the side panel shows. Stages are named by their key: they move while changes are pending. */
type Panel =
  | { kind: 'component'; id: string; selection: Selection }
  | { kind: 'stage'; key: number }
  | { kind: 'add'; place: Place }
  | { kind: 'review' };

/** The changes of the stages of one loki.process that are not saved yet; `history` is never empty. */
interface Pending {
  processId: string;
  /** The file as it was when the changes began: `hash` must belong to the text that is changed. */
  file: FileData;
  chain: Chain;
  history: Item[][];
}

const ignore = () => undefined;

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
  const [panel, setPanel] = useState<Panel>();
  const all = useMemo(() => (pipeline ? components(pipeline) : []), [pipeline]);
  const process = all.find((c) => c.id === processId);
  const processFile = pipeline?.files.find((f) => f.name === process?.file);
  const [dirty, setDirty] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [saved, setSaved] = useState('');
  const [pending, setPending] = useState<Pending>();
  useUnsaved(!!pending, ignore);

  const opened = useMemo(
    () => (process && processFile ? openChain(processFile.source, process) : undefined),
    [process, processFile],
  );
  const own = pending && pending.processId === process?.id ? pending : undefined;
  const chain = own?.chain ?? opened;
  const tree = own ? own.history.at(-1)! : chain?.tree;
  const stages = useMemo(() => (tree ? stageData(tree) : []), [tree]);
  const content = useMemo(() => pending?.chain.build(pending.history.at(-1)!), [pending]);
  const editable = !!pipeline?.editable;
  // Stages of one process at a time, and not while a text is unsaved.
  const operable = editable && !dirty && !!chain && (!pending || pending === own);

  // Unsaved text keeps the panel open over navigation.
  useEffect(() => {
    if (!dirty) setPanel(undefined);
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

  const open = (next: Panel) => {
    if (dirty) return setBlocked(true);
    setSaved('');
    setPanel(next);
  };
  const close = () => setPanel(undefined);
  const reloadAll = () => {
    close();
    setPending(undefined);
    reload();
  };
  const onSaved = (name: string) => {
    setSaved(name);
    reloadAll();
  };

  const showComponent = (c: Component) => {
    const file = pipeline!.files.find((f) => f.name === c.file)!;
    open({ kind: 'component', id: c.id, selection: { title: c.id, where: `${c.file}:${c.line}`, file, element: c } });
  };
  const openComponent = (c: Component) =>
    c.name === 'loki.process' ? (location.hash = `#/process/${c.id}`) : showComponent(c);

  /** Adds the tree of a change to the pending ones. A change that gives the file back leaves nothing pending. */
  const apply = (result: Result): string | undefined => {
    if ('reason' in result) return result.reason;
    if (result.tree === tree) return undefined;
    const file = own?.file ?? processFile!;
    setSaved('');
    setPending(
      chain!.build(result.tree) === file.source
        ? undefined
        : { processId: process!.id, file, chain: chain!, history: [...(own?.history ?? []), result.tree] },
    );
    return undefined;
  };

  const place = (drop: Drop): Place =>
    ({ parent: drop.parentId ? Number(drop.parentId.slice(1)) : null, index: drop.index, side: drop.side });
  const canDrop = (key: number, drop: Drop) => !('reason' in chain!.move(tree!, key, place(drop)));
  const onDrop = (key: number, drop: Drop) => apply(chain!.move(tree!, key, place(drop)));

  const applyFromPanel = (result: Result) => {
    apply(result);
    // A deleted stage has no panel.
    if (!('reason' in result) && !locate(result.tree, result.key)) close();
  };
  const addAt = (to: Place) => open({ kind: 'add', place: to });
  const add = (to: Place, fields: Fields) => {
    const result = chain!.add(tree!, to, fields);
    const reason = apply(result);
    if (!('reason' in result)) setPanel({ kind: 'stage', key: result.key });
    return reason;
  };

  const locked = pending && <p className="where">Save or discard the pending changes to edit saved text.</p>;

  const side = () => {
    if (!panel) return undefined;
    if (panel.kind === 'component') {
      const { selection } = panel;
      return (
        <Details
          key={`${selection.file.name}:${selection.element.start}`} selection={selection} editable={editable && !pending}
          onDirty={setDirty} onClose={close} onReload={reloadAll} onSaved={onSaved}
          actions={
            <>
              {locked}
              {operable && panel.id === process?.id && (
                <button type="button" onClick={() => addAt({ parent: null, index: tree!.length, side: 'after' })}>
                  Add stage
                </button>
              )}
            </>
          }
        />
      );
    }
    if (panel.kind === 'review') {
      if (!pending || content === undefined) return undefined;
      return (
        <aside className="details editing">
          <h2>Changes of {pending.processId}</h2>
          <p className="where">{pending.file.name}</p>
          <Review
            key={content} file={pending.file} content={content} ready={content !== pending.file.source}
            onSaved={() => onSaved(pending.file.name)} onReload={reloadAll}
          >
            {(busy) => <button type="button" disabled={busy} onClick={close}>Back</button>}
          </Review>
        </aside>
      );
    }
    if (!chain || !tree || !processFile) return undefined;
    if (panel.kind === 'add') {
      return (
        <aside className="details editing" key={`add:${panel.place.parent}:${panel.place.index}`}>
          <h2>New stage</h2>
          <StageForm unit={chain.unit} onDirty={setDirty} onApply={(fields) => add(panel.place, fields)} onCancel={close} />
        </aside>
      );
    }
    const found = locate(tree, panel.key);
    if (!found) return undefined;
    const { item } = found;
    const actions = operable && (
      <StageActions chain={chain} tree={tree} stage={item.key} onApply={applyFromPanel} onAdd={addAt} />
    );
    if (item.data) {
      const title = createStage(item.data).title;
      const file = own?.file ?? processFile;
      return (
        <Details
          key={`${file.name}:${item.key}`} editable={editable && !pending}
          selection={{ title, where: `${file.name}:${item.data.line}`, file, element: item.data }}
          onDirty={setDirty} onClose={close} onReload={reloadAll} onSaved={onSaved}
          actions={<>{locked}{actions}</>}
        />
      );
    }
    return (
      <aside className="details editing" key={item.key}>
        {!dirty && <button type="button" className="close" onClick={close} aria-label="Close">×</button>}
        <h2>{createStage(stageData([item])[0]).title}</h2>
        <p className="where">new, not saved</p>
        {actions}
        <StageForm
          value={item.added} unit={chain.unit} onDirty={setDirty} onCancel={close}
          onApply={(fields) => apply(chain.edit(tree, item.key, fields))}
        />
      </aside>
    );
  };

  return (
    <div className="app">
      <header className="navbar">
        <a className="logo" href="../"><img src={logo} alt="Grafana Alloy Logo" title="Grafana Alloy" /></a>
        <nav>
          <a href="../">Alloy UI</a>
          <a href="#/">Pipeline</a>
          {process && (
            <>
              <span>{process.id}</span>
              <button type="button" onClick={() => showComponent(process)}>Source</button>
            </>
          )}
        </nav>
        <a className="download" href="api/download" download>Download</a>
      </header>
      {error && <p className="banner">Cannot load the pipeline: {error}</p>}
      {pipeline?.stale && <p className="banner">The files changed since the add-on started: Alloy still runs the previous version.</p>}
      {pipeline?.files.filter((f) => f.error).map((f) => <p className="banner" key={f.name}>{f.error}</p>)}
      {pending && (
        <div className="banner pending">
          <span>Changes of {pending.processId} are not saved.</span>
          <button type="button" disabled={dirty} onClick={() => open({ kind: 'review' })}>Review changes</button>
          <button
            type="button" disabled={dirty}
            onClick={() => setPending(pending.history.length > 1 ? { ...pending, history: pending.history.slice(0, -1) } : undefined)}
          >
            Undo
          </button>
          <button type="button" disabled={dirty} onClick={() => setPending(undefined)}>Discard all</button>
        </div>
      )}
      {blocked && <p className="banner">Save or discard the changes first.</p>}
      {saved && (
        <p className="banner">
          Saved {saved}. An error at run time shows as a red component. <button type="button" onClick={() => setSaved('')}>OK</button>
        </p>
      )}
      <main>
        <div className="canvas">
          {process
            ? (
              <StageGraph
                key={process.id} stages={stages} draggable={operable} canDrop={canDrop} onDrop={onDrop}
                onSelect={(s) => open({ kind: 'stage', key: s.data.start })}
              />
            )
            : pipeline && <ComponentGraph components={all} health={health} onOpen={openComponent} />}
        </div>
        {side()}
      </main>
    </div>
  );
}
