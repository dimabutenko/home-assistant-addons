import { changes, cost, isTemporary } from './model/dryrun.ts';
import type { Change, Labels } from './model/dryrun.ts';
import { Hint } from './Tooltip.tsx';
import type { DryRunState } from './useDryRun.ts';

const HINT = 'A second, temporary Alloy runs these rules, saved or not, on the labels you enter. The running Alloy and the files '
  + 'stay as they are. It needs some memory of the host for a few seconds.';

/** The labels the rules start from. */
export function DryRunPanel({ state }: { state: DryRunState }) {
  const { names, values, setValues, extra, setExtra, busy, run } = state;
  const setRow = (at: number, row: [string, string]) => setExtra(extra.map((r, i) => (i === at ? row : r)));
  return (
    <form className="dryrun" onSubmit={(e) => { e.preventDefault(); void run(); }}>
      <h3>Dry run<Hint about="dry run" text={HINT} /></h3>
      {names.map((name) => (
        <label key={name}>
          <span>{name}</span>
          <input type="text" spellCheck={false} value={values[name] ?? ''} onChange={(e) => setValues({ ...values, [name]: e.target.value })} />
        </label>
      ))}
      {extra.map(([name, value], i) => (
        <div key={i} className="extra">
          <input type="text" spellCheck={false} aria-label="label name" placeholder="name" value={name} onChange={(e) => setRow(i, [e.target.value, value])} />
          <input type="text" spellCheck={false} aria-label="label value" placeholder="value" value={value} onChange={(e) => setRow(i, [name, e.target.value])} />
          <button type="button" aria-label="Remove label" onClick={() => setExtra(extra.filter((_, at) => at !== i))}>×</button>
        </div>
      ))}
      <div className="actions">
        <button type="button" onClick={() => setExtra([...extra, ['', '']])}>Add label</button>
        <button type="submit" disabled={busy}>{busy ? 'Running…' : 'Run'}</button>
      </div>
      {state.outdated && <p className="note">The rules or the labels changed since the last run.</p>}
      {state.error && <pre className="failure" role="alert">{state.error}</pre>}
      {state.result && <p className="note" role="status">{cost(state.result)}</p>}
    </form>
  );
}

const MARKS: Record<Change['kind'], string> = { same: '', added: 'added', changed: 'changed', removed: 'removed' };

export function Chips({ list, temporary, empty = 'no labels' }: { list: Change[]; temporary?: boolean; empty?: string }) {
  if (!list.length) return <span className="note">{empty}</span>;
  return (
    <>
      {list.map(({ name, value, old, kind }) => {
        const gone = temporary && isTemporary(name);
        const what = gone ? 'removed after the last rule' : MARKS[kind];
        return (
          <code key={name} className={gone ? 'removed' : kind} title={what || undefined}>
            {name}={JSON.stringify(value)}
            {old !== undefined && <small> was {JSON.stringify(old)}</small>}
            {what && <em className="sr-only"> ({what})</em>}
          </code>
        );
      })}
    </>
  );
}

/** What rule `index` did in the last run. */
export function StepResult({ state, index }: { state: DryRunState; index: number }) {
  const { result, input } = state;
  const step = result?.steps[index];
  if (!step) return null;
  const before = index ? result.steps[index - 1] : { labels: input!, dropped: false };
  if (before.dropped) return <p className="step note">Not reached.</p>;
  if (step.dropped) return <p className="step dropped">Dropped by this rule.</p>;
  return <p className="step"><Chips list={changes(before.labels ?? {}, step.labels ?? {})} /></p>;
}

/** What is left after all rules. */
export function FinalResult({ state }: { state: DryRunState }) {
  const last = state.result?.steps.at(-1);
  if (!last) return null;
  const labels: Labels = last.labels ?? {};
  return (
    <div className="final">
      <h3>After the rules</h3>
      {last.dropped ? <p className="step dropped">Dropped.</p> : <p className="step"><Chips list={changes(labels, labels)} temporary /></p>}
    </div>
  );
}
