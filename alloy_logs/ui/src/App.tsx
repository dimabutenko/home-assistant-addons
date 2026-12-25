import { useEffect, useMemo, useState } from 'react';
import logo from './assets/alloy-logo.svg';
import { BlockForm } from './BlockForm.tsx';
import { ComponentGraph } from './ComponentGraph.tsx';
import { Details } from './Details.tsx';
import type { Selection } from './Details.tsx';
import { useUnsaved } from './EditFlow.tsx';
import type { FileData, StageData } from './model/api.ts';
import type { Block } from './model/block.ts';
import { locate, openChain } from './model/chain.ts';
import type { Chain, Item, Place, Result } from './model/chain.ts';
import { RelabelComponent, createComponent } from './model/component.ts';
import type { Page } from './model/component.ts';
import type { Fields } from './model/edit.ts';
import { components } from './model/graph.ts';
import type { Component } from './model/graph.ts';
import type { Drop } from './model/layout.ts';
import { STAGE_CHAIN, createStage } from './model/stage.ts';
import { Review } from './Review.tsx';
import { RulesPage } from './RulesPage.tsx';
import { StageActions } from './StageActions.tsx';
import { StageForm } from './StageForm.tsx';
import { StageGraph } from './StageGraph.tsx';
import { usePipeline } from './usePipeline.ts';

/** What the side panel shows. Stages are named by their key: they move while changes are pending. */
type Panel =
  | { kind: 'component'; id: string; selection: Selection }
  | { kind: 'stage'; key: number }
  | { kind: 'block'; title: string; where: string; file: FileData; block: Block }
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

/** The page is `#/` (components) or `#/<page>/<component id>`. */
function useRoute(): { page?: Page; id?: string } {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const update = () => setHash(location.hash);
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  const route = /^#\/(process|rules)\/(.*)$/.exec(hash);
  return route ? { page: route[1] as Page, id: decodeURIComponent(route[2]) } : {};
}

export function App() {
  const { pipeline, health, error, reload, loadHealth } = usePipeline();
  const { page, id: routeId } = useRoute();
  const [panel, setPanel] = useState<Panel>();
  const all = useMemo(() => (pipeline ? components(pipeline) : []), [pipeline]);
  const current = all.find((c) => c.id === routeId);
  const process = page === 'process' ? current : undefined;
  const relabel = useMemo(() => {
    const block = page === 'rules' && current ? createComponent(current) : undefined;
    return block instanceof RelabelComponent ? block : undefined;
  }, [page, current]);
  const processFile = pipeline?.files.find((f) => f.name === process?.file);
  const [dirty, setDirty] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [saved, setSaved] = useState('');
  const [pending, setPending] = useState<Pending>();
  useUnsaved(!!pending, ignore);

  const opened = useMemo(
    () => (process && processFile ? openChain(processFile.source, process, STAGE_CHAIN) : undefined),
    [process, processFile],
  );
  const own = pending && pending.processId === process?.id ? pending : undefined;
  const chain = own?.chain ?? opened;
  const tree = own ? own.history.at(-1)! : chain?.tree;
  const stages = useMemo(() => (chain && tree ? chain.blocks(tree) as StageData[] : []), [chain, tree]);
  const content = useMemo(() => pending?.chain.build(pending.history.at(-1)!), [pending]);
  const editable = !!pipeline?.editable;
  // Stages of one process at a time, and not while a text is unsaved.
  const operable = editable && !dirty && !!chain && (!pending || pending === own);

  // Unsaved text keeps the panel open over navigation.
  useEffect(() => {
    if (!dirty) setPanel(undefined);
  }, [page, routeId]);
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
  const openComponent = (c: Component) => {
    const { page: own } = createComponent(c);
    if (own) location.hash = `#/${own}/${c.id}`;
    else showComponent(c);
  };
  const showBlock = (block: Block, title: string) => {
    const file = pipeline!.files.find((f) => f.name === current!.file)!;
    open({ kind: 'block', title, where: `${file.name}:${block.data.line}`, file, block });
  };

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
    if (panel.kind === 'block') {
      const { file, block } = panel;
      return (
        <aside className="details editing" key={`${file.name}:${file.hash}:${block.data.start}`}>
          {!dirty && <button type="button" className="close" onClick={close} aria-label="Close">×</button>}
          <h2>{panel.title}</h2>
          <p className="where">{panel.where}</p>
          {locked}
          <BlockForm
            file={file} block={block} editable={editable && !pending} onDirty={setDirty} onCancel={close} onReload={reloadAll}
            onSaved={() => onSaved(file.name)}
          />
        </aside>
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
      const title = createStage(item.data as StageData).title;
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
        <h2>{createStage(chain.blocks([item])[0] as StageData).title}</h2>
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
          {current && (
            <>
              <span>{current.id}</span>
              <button type="button" onClick={() => showComponent(current)}>Source</button>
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
          {relabel
            ? (
              <RulesPage
                component={relabel} selected={panel?.kind === 'block' ? panel.block.data.start : undefined}
                onOpen={showBlock}
              />
            )
            : process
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
