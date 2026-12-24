import { useState } from 'react';
import type { ReactNode } from 'react';
import type { FileData } from './model/api.ts';
import { diffLines } from './model/diff.ts';
import { MAX_CONTENT, byteLength } from './model/edit.ts';

interface Failure {
  status: number;
  message: string;
}

interface Props {
  /** The file as it was when editing began: its `hash` belongs to the text that was edited. */
  file: FileData;
  content: string;
  ready: boolean;
  /** Buttons behind Save. */
  children: (busy: boolean) => ReactNode;
  onSaved: () => void;
  onReload: () => void;
}

/** The diff of the file and the only Save button. */
export function Review({ file, content, ready, children, onSaved, onReload }: Props) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  const tooLarge = byteLength(content) > MAX_CONTENT;

  const save = async () => {
    setBusy(true);
    setFailure(undefined);
    try {
      const response = await fetch('api/file', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: file.name, base: file.hash, content }),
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
      <pre className="diff">
        {diffLines(file.source, content).map((l, i) => (
          <span key={i} className={l.kind === '+' ? 'add' : l.kind === '-' ? 'del' : l.kind === '@' ? 'hunk' : ''}>
            {l.kind === '@' ? `@@ ${l.text}` : l.kind + l.text}
            {'\n'}
          </span>
        ))}
      </pre>
      {tooLarge && <p className="failure">The file would be larger than {MAX_CONTENT / 1024} KiB.</p>}
      {failure && <pre className="failure">{failure.message}</pre>}
      <div className="actions">
        <button type="button" disabled={busy || !ready || tooLarge} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        {children(busy)}
        {failure?.status === 409 && <button type="button" onClick={onReload}>Discard and reload</button>}
      </div>
    </>
  );
}
