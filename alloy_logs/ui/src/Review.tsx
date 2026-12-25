import { useState } from 'react';
import type { ReactNode } from 'react';
import { ActionButton } from './ActionButton.tsx';
import { changed, saveBody, sizeProblem } from './model/change.ts';
import type { FileChange } from './model/change.ts';
import { BUTTONS } from './model/controls.ts';
import { diffLines } from './model/diff.ts';

interface Failure {
  status: number;
  message: string;
}

interface Props {
  changes: FileChange[];
  ready: boolean;
  /** Buttons behind Save. */
  children: (busy: boolean) => ReactNode;
  onSaved: () => void;
  onReload: () => void;
}

/** The diff of the files and the only Save button. */
export function Review({ changes, ready, children, onSaved, onReload }: Props) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  const tooLarge = sizeProblem(changes);

  const save = async () => {
    setBusy(true);
    setFailure(undefined);
    try {
      const response = await fetch('api/file', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: saveBody(changes),
      });
      if (response.ok) return onSaved();
      const body = await response.json().catch(() => ({}));
      setFailure({ status: response.status, message: body.error ?? `HTTP ${response.status}` });
    } catch (e) {
      setFailure({
        status: 0,
        message: `The result is unknown, reload the page to see the current files.\n${(e as Error).message}`,
      });
    }
    setBusy(false);
  };

  return (
    <>
      {changes.filter(changed).map(({ name, before, content }) => (
        <section key={name}>
          <p className="where">{name}{!before && ' (new file)'}{content === undefined && ' (the file is removed)'}</p>
          <pre className="diff">
            {diffLines(before?.source ?? '', content ?? '').map((l, i) => (
              <span key={i} className={l.kind === '+' ? 'add' : l.kind === '-' ? 'del' : l.kind === '@' ? 'hunk' : ''}>
                {l.kind === '@' ? `@@ ${l.text}` : l.kind + l.text}
                {'\n'}
              </span>
            ))}
          </pre>
        </section>
      ))}
      {tooLarge && <p className="failure">{tooLarge}</p>}
      {failure && <pre className="failure">{failure.message}</pre>}
      <div className="actions">
        <ActionButton control={BUTTONS.save} disabled={busy || !ready || !!tooLarge} onClick={save}>
          {busy ? 'Saving…' : undefined}
        </ActionButton>
        {children(busy)}
        {failure?.status === 409 && <button type="button" onClick={onReload}>Discard and reload</button>}
      </div>
    </>
  );
}
