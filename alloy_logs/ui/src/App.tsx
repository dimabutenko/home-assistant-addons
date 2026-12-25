import { useEffect, useMemo, useState } from 'react';
import { ActionButton, ButtonsHint } from './ActionButton.tsx';
import { AddBlock } from './AddBlock.tsx';
import logo from './assets/alloy-logo.svg';
import { BlockForm } from './BlockForm.tsx';
import { ChangePanel } from './ChangePanel.tsx';
import { ComponentGraph } from './ComponentGraph.tsx';
import { Details } from './Details.tsx';
import type { Selection } from './Details.tsx';
import type { FileData, StageData } from './model/api.ts';
import type { Block } from './model/block.ts';
import { BUTTONS, LINES, PENDING } from './model/controls.ts';
import { ChainActions } from './ChainActions.tsx';
import { locate } from './model/chain.ts';
import type { Place, Result } from './model/chain.ts';
import { ProcessComponent, RelabelComponent, createComponent } from './model/component.ts';
import type { ComponentBlock, Page } from './model/component.ts';
import type { Added } from './model/draft.ts';
import { components } from './model/graph.ts';
import type { Component, ComponentEdge } from './model/graph.ts';
import type { Drop } from './model/layout.ts';
import { Wiring } from './model/wiring.ts';
import { Review } from './Review.tsx';
import { RulesPage } from './RulesPage.tsx';
import { Choices } from './ReferenceInput.tsx';
import { RulePanel } from './RulePanel.tsx';
import { SidePanel } from './SidePanel.tsx';
import { StagePanel } from './StagePanel.tsx';
import { StageGraph } from './StageGraph.tsx';
import { StageDryRunPanel, StageResult } from './StageDryRun.tsx';
import { useStageDryRun } from './useStageDryRun.ts';
import { Hint, Tooltip } from './Tooltip.tsx';
import { useChain } from './useChain.ts';
import { usePipeline } from './usePipeline.ts';

/** What the side panel shows. Stages and rules are named by their key: they move while changes are pending. */
type Panel =
  | { kind: 'component'; id: string; selection: Selection }
  | { kind: 'item'; key: number }
  | { kind: 'block'; id: string; where: string; file: FileData; block: Block }
  | { kind: 'add'; place: Place }
  | { kind: 'create' }
  | { kind: 'connect'; from: string; to: string }
  | { kind: 'line'; line: ComponentEdge }
  | { kind: 'delete'; id: string }
  | { kind: 'dryrun' }
  | { kind: 'review' };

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
  const wiring = useMemo(() => new Wiring(pipeline?.files ?? []), [pipeline]);
  const nowhere = useMemo(() => wiring.sendsNowhere(), [wiring]);
  const current = all.find((c) => c.id === routeId);
  // The page of the component in the address, if it has that page.
  const shown = useMemo(() => {
    const block = current && createComponent(current);
    return block && block.page === page ? block : undefined;
  }, [page, current]);
  const file = pipeline?.files.find((f) => f.name === current?.file);
  const [dirty, setDirty] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [saved, setSaved] = useState('');
  const editable = !!pipeline?.editable;
  // Not while a text is unsaved.
  const { editor, pending, discard } = useChain(shown, file, editable && !dirty, () => setSaved(''));

  const processor = shown instanceof ProcessComponent ? shown : undefined;
  const dryRun = useStageDryRun(processor, editor, editor?.file);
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
    discard();
    reload();
  };
  const onSaved = (name: string) => {
    setSaved(name);
    reloadAll();
  };

  const fileOf = (c: Component) => pipeline!.files.find((f) => f.name === c.file)!;
  /** The text of a component. */
  const showCode = (c: Component) => open({
    kind: 'component', id: c.id,
    selection: { title: c.id, hint: createComponent(c).hint, where: `${c.file}:${c.line}`, file: fileOf(c), element: c },
  });
  /** The form of a component; its text if the type has no form. */
  const showForm = (c: Component) => {
    const block = createComponent(c);
    if (!block.configurable) return showCode(c);
    open({ kind: 'block', id: c.id, where: `${c.file}:${c.line}`, file: fileOf(c), block });
  };
  const openComponent = (c: Component) => {
    const { page: own } = createComponent(c);
    if (own) location.hash = `#/${own}/${c.id}`;
    else showForm(c);
  };

  const place = (drop: Drop): Place =>
    ({ parent: drop.parentId ? Number(drop.parentId.slice(1)) : null, index: drop.index, side: drop.side });
  const canDrop = (key: number, drop: Drop) => !('reason' in editor!.chain.move(editor!.tree, key, place(drop)));
  const onDrop = (key: number, drop: Drop) => editor!.apply(editor!.chain.move(editor!.tree, key, place(drop)));

  const applyShown = (result: Result) => {
    if ('reason' in result || !editor) return;
    editor.apply(result);
    // A deleted block has no panel, a copy takes its place.
    if (panel?.kind !== 'item') return;
    if (!locate(result.tree, panel.key)) close();
    else if (result.key !== panel.key) setPanel({ kind: 'item', key: result.key });
  };
  const addAt = (to: Place) => open({ kind: 'add', place: to });
  const addAtEnd = () => addAt({ parent: null, index: editor!.tree.length, side: 'after' });
  const add = (to: Place, added: Added) => {
    const result = editor!.chain.add(editor!.tree, to, added);
    const reason = editor!.apply(result);
    if (!('reason' in result)) setPanel({ kind: 'item', key: result.key });
    return reason;
  };

  const locked = pending && <p className="where">Save or discard the pending changes to edit saved text.</p>;

  const deleteOf = (id: string) => (editable && !pending ? () => open({ kind: 'delete', id }) : undefined);
  const addStageOf = (id: string) => editor?.operable && page === 'process' && id === current?.id && (
    <ActionButton control={BUTTONS.addStage} onClick={addAtEnd} />
  );

  const side = () => {
    if (!panel) return undefined;
    if (panel.kind === 'component') {
      const { selection } = panel;
      const component = all.find((c) => c.id === panel.id);
      const form = component && createComponent(component).configurable ? () => showForm(component) : undefined;
      return (
        <Details
          key={`${selection.file.name}:${selection.element.start}`} selection={selection} editable={editable && !pending}
          onDirty={setDirty} onClose={close} onReload={reloadAll} onSaved={onSaved}
          onSettings={form} onDelete={form ? undefined : deleteOf(panel.id)}
          actions={
            <>
              {locked}
              {addStageOf(panel.id)}
            </>
          }
        />
      );
    }
    if (panel.kind === 'create') {
      if (!pipeline) return undefined;
      return (
        <AddBlock
          files={pipeline.files} dirty={dirty} onDirty={setDirty} onClose={close} onReload={reloadAll}
          onSaved={(names, page, id) => {
            onSaved(names);
            if (page) location.hash = `#/${page}/${id}`;
          }}
        />
      );
    }
    if (panel.kind === 'connect' || panel.kind === 'line') {
      const wired = { onClose: close, onReload: reloadAll, onSaved };
      const writable = editable && !pending;
      if (panel.kind === 'connect') {
        const { from, to } = panel;
        return (
          <ChangePanel
            key={`${from}>${to}`} {...wired} title="Connect" about={<p>{`${from} → ${to}`}</p>}
            outcome={writable ? wiring.connect(from, to) : undefined}
          />
        );
      }
      const { line } = panel;
      return (
        <ChangePanel
          key={line.id} {...wired} title="Connection" about={<p>{LINES[line.data ? 'data' : 'config'].hint(line.source, line.target)}</p>}
          ask={BUTTONS.disconnect} outcome={writable ? wiring.disconnect(line) : undefined}
        />
      );
    }
    if (panel.kind === 'delete') {
      const { id } = panel;
      const removal = editable && !pending ? wiring.remove(id) : undefined;
      return (
        <ChangePanel
          key={id} title="Delete" outcome={removal} onClose={close} onReload={reloadAll}
          onSaved={(names) => {
            onSaved(names);
            if (id === routeId) location.hash = '#/';
          }}
          about={
            <>
              <p>{id}</p>
              {removal && 'notes' in removal && <ul>{removal.notes.map((note) => <li key={note}>{note}</li>)}</ul>}
            </>
          }
        />
      );
    }
    if (panel.kind === 'block') {
      const { id, file, block } = panel;
      const component = all.find((c) => c.id === id);
      const remove = deleteOf(id);
      return (
        <SidePanel key={`${file.name}:${file.hash}:${block.data.start}`} title={id} hint={block.hint} where={panel.where}
          dirty={dirty} onClose={close}
        >
          {!dirty && component && (
            <div className="actions">
              <ActionButton control={BUTTONS.source} onClick={() => showCode(component)} />
              {remove && <ActionButton control={BUTTONS.deleteComponent} onClick={remove} />}
              {addStageOf(id)}
            </div>
          )}
          {locked}
          <BlockForm
            file={file} block={block} editable={editable && !pending} onDirty={setDirty} onCancel={close} onReload={reloadAll}
            onSaved={() => onSaved(file.name)}
          />
        </SidePanel>
      );
    }
    if (panel.kind === 'review') {
      if (!pending) return undefined;
      return (
        <SidePanel title={`Changes of ${pending.componentId}`} where={pending.file.name}>
          <Review
            key={pending.content} changes={[{ name: pending.file.name, before: pending.file, content: pending.content }]}
            ready={pending.content !== pending.file.source}
            onSaved={() => onSaved(pending.file.name)} onReload={reloadAll}
          >
            {(busy) => <button type="button" disabled={busy} onClick={close}>Back</button>}
          </Review>
        </SidePanel>
      );
    }
    if (panel.kind === 'dryrun') return processor && editor ? <StageDryRunPanel state={dryRun} onClose={close} /> : undefined;
    if (!editor) return undefined;
    const view = panel.kind === 'item' ? dryRun.views?.get(panel.key) : undefined;
    const ItemPanel = page === 'rules' ? RulePanel : StagePanel;
    return (
      <ItemPanel
        editor={editor} target={panel.kind === 'add' ? { place: panel.place } : { key: panel.key }}
        editable={editable && !pending} dirty={dirty} onAdd={add} onDirty={setDirty} onClose={close} onSaved={onSaved}
        onReload={reloadAll}
        actions={
          <>
            {view && <StageResult view={view} />}
            {locked}
            {panel.kind === 'item' && editor.operable && locate(editor.tree, panel.key) && (
              <ChainActions editor={editor} item={panel.key} onApply={applyShown} onAdd={addAt} />
            )}
          </>
        }
      />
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
              {/* The page of rules has a tile for this. */}
              {page !== 'rules' && <ActionButton control={BUTTONS.settings} onClick={() => showForm(current)} />}
              {processor && <ActionButton control={BUTTONS.dryRun} onClick={() => open({ kind: 'dryrun' })} />}
            </>
          )}
        </nav>
        <Tooltip content={BUTTONS.download.hint('')} className="download">
          <a href="api/download" download>{BUTTONS.download.label}</a>
        </Tooltip>
      </header>
      {error && <p className="banner">Cannot load the pipeline: {error}</p>}
      {pipeline?.stale && <p className="banner">The files changed since the add-on started: Alloy still runs the previous version.</p>}
      {pipeline?.files.filter((f) => f.error).map((f) => <p className="banner" key={f.name}>{f.error}</p>)}
      {pending && (
        <div className="banner pending">
          <span>Changes of {pending.componentId} are not saved.</span>
          <Hint about="pending changes" text={PENDING} />
          <ActionButton control={BUTTONS.review} disabled={dirty} onClick={() => open({ kind: 'review' })} />
          <ActionButton control={BUTTONS.undo} disabled={dirty} onClick={pending.undo} />
          <ActionButton control={BUTTONS.discardAll} disabled={dirty} onClick={discard} />
          <ButtonsHint controls={[BUTTONS.review, BUTTONS.undo, BUTTONS.discardAll]} />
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
          {shown instanceof RelabelComponent && editor
            ? (
              <RulesPage
                key={shown.data.id} component={shown} all={all} editor={editor} onSettings={() => showForm(current!)} onApply={applyShown}
                selected={panel?.kind === 'block' ? panel.block.data.start : panel?.kind === 'item' ? panel.key : undefined}
                onRule={(key) => open({ kind: 'item', key })} onAdd={addAtEnd}
              />
            )
            : shown && editor
            ? (
              <StageGraph
                key={shown.data.id} id={shown.data.id} stages={editor.blocks as StageData[]} dryRun={dryRun.views} counts={dryRun.sample.counts}
                before={dryRun.sample.before}
                onCount={(key, count) => {
                  dryRun.sample.choose({ key, count });
                  open({ kind: 'dryrun' });
                }}
                draggable={editor.operable} canDrop={canDrop}
                onDrop={onDrop} onSelect={(s) => open({ kind: 'item', key: s.data.start })}
                onAdd={editor.operable && !editor.blocks.length ? addAtEnd : undefined}
              />
            )
            : pipeline && (
              <ComponentGraph
                components={all} health={health} nowhere={nowhere} onOpen={openComponent}
                onAdd={editable && !pending ? () => open({ kind: 'create' }) : undefined}
                onLine={(line) => open({ kind: 'line', line })}
                wiring={editable && !pending && !dirty ? {
                  matches: (from, to) => wiring.matches(from, to),
                  onConnect: (from, to) => open({ kind: 'connect', from, to }),
                } : undefined}
              />
            )}
        </div>
        <Choices value={(holder, field) => wiring.choices(holder, field)}>{side()}</Choices>
      </main>
    </div>
  );
}
