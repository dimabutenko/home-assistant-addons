import { MAX_CAPTURED } from './model/capture.ts';
import type { Captured } from './model/capture.ts';
import { Hint } from './Tooltip.tsx';
import type { CaptureState } from './useCapture.ts';

const HINT = 'Lines as they arrive now, read from the live debugging of the running Alloy, before any masking. They stay in '
  + 'this tab only. A click fills the input of the dry run. Needs the add-on option Live debugging.';

/** Takes real lines for a dry run. */
export function Capture({ state, onPick }: { state: CaptureState; onPick: (entry: Captured) => void }) {
  const { lines, busy, error, start, stop } = state;
  return (
    <div className="capture">
      <div className="actions">
        <button type="button" onClick={busy ? stop : start}>{busy ? 'Stop' : 'Capture lines'}</button>
        <Hint about="captured lines" text={HINT} />
        <span className="note" role="status">
          {busy ? `Waiting… ${lines.length} of ${MAX_CAPTURED}` : lines.length ? `${lines.length} lines` : ''}
        </span>
      </div>
      {error && <pre className="failure" role="alert">{error}</pre>}
      {!!lines.length && (
        <ul>
          {lines.map((entry, i) => (
            <li key={i}>
              <button type="button" onClick={() => onPick(entry)} title={Object.entries(entry.labels).map(([n, v]) => `${n}=${v}`).join('\n')}>
                {entry.line}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
