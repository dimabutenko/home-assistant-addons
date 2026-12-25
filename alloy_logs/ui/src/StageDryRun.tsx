import { Capture } from './Capture.tsx';
import { labelRows } from './model/capture.ts';
import { changes, cost } from './model/dryrun.ts';
import type { Labels } from './model/dryrun.ts';
import { COUNT_NAMES, finalEntry, OUTCOME_NAMES, OUTCOMES } from './model/sampledryrun.ts';
import type { Outcome } from './model/sampledryrun.ts';
import { finalState, mark } from './model/stagedryrun.ts';
import { createStage } from './model/stage.ts';
import type { StageData } from './model/api.ts';
import type { Field, StageRunResult, StageView, State } from './model/stagedryrun.ts';
import { Chips } from './DryRun.tsx';
import { SidePanel } from './SidePanel.tsx';
import type { StageDryRunState } from './useStageDryRun.ts';

const HINT = 'A second, temporary Alloy runs these stages, saved or not, on the line you enter. The running Alloy and the files '
  + 'stay as they are, and nothing is sent to Loki. It needs some memory of the host; a long pipeline takes about a minute. '
  + 'Run all takes the captured lines together and counts them on every stage; that takes several minutes. After a change '
  + 'of the stages, Compare runs the same lines again and shows what the change did.';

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

const find = (stages: StageData[], key: number): StageData | undefined =>
  stages.map((s) => (s.start === key ? s : find(s.stages, key))).find(Boolean);

/** What comes out of the whole pipeline. */
function AfterStages({ state, result }: { state: StageDryRunState; result: StageRunResult }) {
  const { stages, views } = state;
  if (!result.input || !views) return null;
  const after = finalState(stages, views);
  const last = result.steps.at(-1);
  return (
    <div className="stage-result">
      <h2>After the stages</h2>
      {after
        ? FIELDS.filter((f) => f !== 'extracted').map((field) => (
          <Part key={field} field={field} before={{ ...result.input!, extracted: {} }} after={after} />
        ))
        : <p className="dry-mark dropped">{last?.joined ? 'The line is joined to an earlier one.'
          : last?.dropped ? 'The line is dropped.' : stages.length ? 'The run did not get to the end.' : 'No stages.'}</p>}
    </div>
  );
}

/** The lines that end differently than in the run before. */
function Differences({ lines, outcome, picked, onPick }: {
  lines: { line: string }[]; outcome: Outcome; picked?: number; onPick: (n: number) => void;
}) {
  const groups = OUTCOMES.filter((group) => outcome[group].length);
  return (
    <div className="sample-lines">
      <h3>Compared with the run before</h3>
      <p className="note" role="status">
        {groups.length
          ? groups.map((group) => `${OUTCOME_NAMES[group]}: ${outcome[group].length}`).join(' · ')
          : 'Every line ends as before.'}
      </p>
      {groups.map((group) => (
        <div key={group}>
          <h3>{OUTCOME_NAMES[group]} ({outcome[group].length})</h3>
          <LineList lines={lines} numbers={outcome[group]} picked={picked} onPick={onPick} />
        </div>
      ))}
    </div>
  );
}

function LineList({ lines, numbers, picked, disabled, onPick }: {
  lines: { line: string }[]; numbers: number[]; picked?: number; disabled?: boolean; onPick: (n: number) => void;
}) {
  return (
    <ul>
      {numbers.map((n) => (
        <li key={n}>
          <button type="button" className={picked === n ? 'picked' : ''} disabled={disabled} onClick={() => onPick(n)}>
            {lines[n].line}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The final entry of a line before and after the change of the stages. */
function Compared({ before, after }: { before: StageRunResult; after: StageRunResult }) {
  const old = finalEntry(before);
  const now = finalEntry(after);
  const entry = old ?? now;
  return (
    <div className="stage-result">
      <h2>After the stages, before and now</h2>
      {!old && <p className="dry-mark dropped">Before the change the line did not come out.</p>}
      {!now && <p className="dry-mark dropped">Now the line does not come out.</p>}
      {entry && FIELDS.filter((f) => f !== 'extracted').map((field) => (
        <Part key={field} field={field} before={{ ...entry, extracted: {} }} after={{ ...(now ?? entry), extracted: {} }} />
      ))}
    </div>
  );
}

/** All captured lines together: the run, its progress and the lines behind the numbers of the stages. */
function SampleRun({ state }: { state: StageDryRunState }) {
  const { sample, stages, busy } = state;
  const { lines, filter, choices, job, running, ran, choice, choiceStep, picked } = sample;
  if (!state.capture.lines.length && !job) return null;
  const status = job?.status;
  const stopped = ran && (ran.error || status?.state === 'failed' || status?.state === 'cancelled');
  const stage = choice && find(stages, choice.key);
  const chosen = filter && choices.findIndex((c) => c.name === filter.name && c.value === filter.value);
  return (
    <div className="sample">
      {choices.length > 0 && (
        <label>
          <span>Lines</span>
          <select value={chosen ?? -1} onChange={(e) => sample.setFilter(choices[Number(e.target.value)])}>
            <option value={-1}>all</option>
            {choices.map((c, i) => <option key={i} value={i}>{`${c.name}=${c.value} (${c.count})`}</option>)}
          </select>
        </label>
      )}
      <div className="actions">
        <button type="button" disabled={busy || running || !lines.length} onClick={sample.runAll}>
          Run all ({lines.length} {lines.length === 1 ? 'line' : 'lines'})
        </button>
        <button
          type="button" disabled={busy || running || sample.comparable === undefined} onClick={sample.compare}
          title="Runs the lines of the last finished run through the changed stages"
        >
          Compare{sample.comparable !== undefined && ` (${sample.comparable} ${sample.comparable === 1 ? 'line' : 'lines'})`}
        </button>
        {running && <button type="button" onClick={sample.cancel}>Cancel</button>}
      </div>
      {running && (
        <p className="note" role="status">
          {status ? `Running: ${status.done} of ${status.total} parts. This takes minutes.` : 'Starting…'}
          {status && <progress max={status.total} value={status.done} />}
        </p>
      )}
      {sample.outdated && !running && <p className="note">The stages or the lines changed since the last run.</p>}
      {ran?.error && <pre className="failure" role="alert">{ran.error}</pre>}
      {status?.error && ran && <pre className="failure" role="alert">{status.error}</pre>}
      {stopped && status && (
        <p className="failure">
          Incomplete: the run {status.state === 'cancelled' ? 'was cancelled' : 'stopped'} after {status.done} of {status.total} parts.
          Stages without numbers were not run.
        </p>
      )}
      {ran && status && status.state !== 'running' && (
        <p className="note" role="status">
          {ran.lines.length} lines, {cost({ ...status, steps: [] })}. Click a number on a stage to see its lines.
        </p>
      )}
      {ran && sample.joined && (
        <p className="note">
          <b>stage.multiline</b> joined lines. The lines of a sample need not be neighbours in the real log, so such a join
          may not happen there.
        </p>
      )}
      {ran && status?.outcome && (
        <Differences lines={ran.lines} outcome={status.outcome} picked={picked?.n} onPick={(n) => void sample.pick(n)} />
      )}
      {ran && choice && stage && choiceStep && (
        <div className="sample-lines">
          <h3>{createStage(stage).title}: {COUNT_NAMES[choice.count]} ({choiceStep[choice.count].length})</h3>
          {choiceStep.unchecked && <p className="note">Not checkable: {choiceStep.unchecked}</p>}
          <LineList
            lines={ran.lines} numbers={choiceStep[choice.count]} picked={picked?.n} disabled={running}
            onPick={(n) => void sample.pick(n)}
          />
          {running && <p className="note">A line can be opened when the run ends.</p>}
        </div>
      )}
      {ran && picked && (
        <>
          <p className="note" role="status">
            The stages show line {picked.n + 1}; click a stage to see what it did.{' '}
            <button type="button" onClick={sample.unpick}>Back to the counts</button>
          </p>
          {picked.error && <pre className="failure" role="alert">{picked.error}</pre>}
          {picked.result && (picked.before
            ? <Compared before={picked.before} after={picked.result} />
            : <AfterStages state={state} result={picked.result} />)}
        </>
      )}
    </div>
  );
}

/** The input of the dry run and what comes out of the whole pipeline. */
export function StageDryRunPanel({ state, onClose }: { state: StageDryRunState; onClose: () => void }) {
  const { names, input, set, busy, run, result, sample } = state;
  const { line, values, extra } = input;
  const setRow = (at: number, row: [string, string]) => set({ extra: extra.map((r, i) => (i === at ? row : r)) });
  return (
    <SidePanel title="Dry run" hint={HINT} onClose={onClose}>
      <Capture state={state.capture} onPick={({ line, labels }) => set({ line, ...labelRows(names, labels) })} />
      <SampleRun state={state} />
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
          <button type="submit" disabled={busy || sample.running}>{busy ? 'Running…' : 'Run'}</button>
        </div>
        {busy && <p className="note" role="status">This can take about a minute.</p>}
        {state.outdated && !busy && <p className="note">The stages or the input changed since the last run.</p>}
        {state.error && <pre className="failure" role="alert">{state.error}</pre>}
        {result && <p className="note" role="status">{cost({ ...result, steps: [] })}. Click a stage to see what it did.</p>}
      </form>
      {result && <AfterStages state={state} result={result} />}
    </SidePanel>
  );
}
