import { Capture } from './Capture.tsx';
import { labelRows } from './model/capture.ts';
import { changes, cost } from './model/dryrun.ts';
import type { Labels } from './model/dryrun.ts';
import { finalState, mark } from './model/stagedryrun.ts';
import type { Field, StageView, State } from './model/stagedryrun.ts';
import { Chips } from './DryRun.tsx';
import { SidePanel } from './SidePanel.tsx';
import type { StageDryRunState } from './useStageDryRun.ts';

const HINT = 'A second, temporary Alloy runs these stages, saved or not, on the line you enter. The running Alloy and the files '
  + 'stay as they are, and nothing is sent to Loki. It needs some memory of the host; a long pipeline takes about a minute.';

const TITLES: Record<Field, string> = {
  line: 'Line', labels: 'Labels', metadata: 'Structured metadata', timestamp: 'Timestamp', extracted: 'Extracted values',
};
const FIELDS = Object.keys(TITLES) as Field[];

/** One part of the entry, before and after a stage; `after` is not set for a dropped line. */
function Part({ field, before, after }: { field: Field; before: State; after?: State }) {
  if (field === 'line' || field === 'timestamp') {
    const changed = after && after[field] !== before[field];
    return (
      <>
        <h3>{TITLES[field]}</h3>
        {changed
          ? <><small>before</small><pre>{before[field]}</pre><small>after</small><pre className="new">{after[field]}</pre></>
          : <pre>{before[field]}</pre>}
      </>
    );
  }
  const values: Labels = before[field];
  return (
    <>
      <h3>{TITLES[field]}</h3>
      <p className="step"><Chips list={changes(values, after ? after[field] : values)} empty="none" /></p>
    </>
  );
}

/** What the last run says about the selected stage. */
export function StageResult({ view }: { view: StageView }) {
  const { status, before, after, reason } = view;
  return (
    <div className="stage-result">
      <p className={`dry-mark ${status}`}>Dry run: {mark(view)}{reason && ` (${reason})`}</p>
      {before && (
        <details open={status === 'changed' || status === 'dropped'}>
          <summary>{after ? 'Before and after' : 'What the stage got'}</summary>
          {FIELDS.map((field) => <Part key={field} field={field} before={before} after={after} />)}
        </details>
      )}
    </div>
  );
}

/** The input of the dry run and what comes out of the whole pipeline. */
export function StageDryRunPanel({ state, onClose }: { state: StageDryRunState; onClose: () => void }) {
  const { names, input, set, busy, run, result, views, stages } = state;
  const { line, values, extra } = input;
  const setRow = (at: number, row: [string, string]) => set({ extra: extra.map((r, i) => (i === at ? row : r)) });
  const after = views && finalState(stages, views);
  return (
    <SidePanel title="Dry run" hint={HINT} onClose={onClose}>
      <Capture state={state.capture} onPick={({ line, labels }) => set({ line, ...labelRows(names, labels) })} />
      <form className="dryrun" onSubmit={(e) => { e.preventDefault(); void run(); }}>
        <label className="line">
          <span>Log line</span>
          <textarea rows={4} spellCheck={false} value={line} onChange={(e) => set({ line: e.target.value.replaceAll('\n', ' ') })} />
        </label>
        <h3>Labels</h3>
        {names.map((name) => (
          <label key={name}>
            <span>{name}</span>
            <input type="text" spellCheck={false} value={values[name] ?? ''} onChange={(e) => set({ values: { ...values, [name]: e.target.value } })} />
          </label>
        ))}
        {extra.map(([name, value], i) => (
          <div key={i} className="extra">
            <input type="text" spellCheck={false} aria-label="label name" placeholder="name" value={name} onChange={(e) => setRow(i, [e.target.value, value])} />
            <input type="text" spellCheck={false} aria-label="label value" placeholder="value" value={value} onChange={(e) => setRow(i, [name, e.target.value])} />
            <button type="button" aria-label="Remove label" onClick={() => set({ extra: extra.filter((_, at) => at !== i) })}>×</button>
          </div>
        ))}
        <div className="actions">
          <button type="button" onClick={() => set({ extra: [...extra, ['', '']] })}>Add label</button>
          <button type="submit" disabled={busy}>{busy ? 'Running…' : 'Run'}</button>
        </div>
        {busy && <p className="note" role="status">This can take about a minute.</p>}
        {state.outdated && !busy && <p className="note">The stages or the input changed since the last run.</p>}
        {state.error && <pre className="failure" role="alert">{state.error}</pre>}
        {result && <p className="note" role="status">{cost({ ...result, steps: [] })}. Click a stage to see what it did.</p>}
      </form>
      {result?.input && (
        <div className="stage-result">
          <h2>After the stages</h2>
          {after
            ? FIELDS.filter((f) => f !== 'extracted').map((field) => (
              <Part key={field} field={field} before={{ ...result.input!, extracted: {} }} after={after} />
            ))
            : <p className="dry-mark dropped">{result.steps.at(-1)?.dropped ? 'The line is dropped.' : 'No stages.'}</p>}
        </div>
      )}
    </SidePanel>
  );
}
