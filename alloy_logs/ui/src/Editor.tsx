import { useEffect, useMemo, useState } from 'react';
import type { FileData } from './model/api.ts';
import { diffLines } from './model/diff.ts';
import { MAX_CONTENT, byteLength, openElement } from './model/edit.ts';
import type { Element } from './model/edit.ts';

interface Failure {
  status: number;
  message: string;
}

interface Props {
  file: FileData;
  element: Element;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
  onSaved: () => void;
  onReload: () => void;
}

export function Editor({ file, element, onDirty, onCancel, onSaved, onReload }: Props) {
  // The file as it was when editing began: `hash` must belong to the text that is edited.
  const [base] = useState(file);
  const [draft] = useState(() => openElement(file.source, element));
  const [fields, setFields] = useState(draft.fields);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>();

  const content = useMemo(() => draft.build(fields), [draft, fields]);
  const dirty = fields.comment !== draft.fields.comment || fields.code !== draft.fields.code;
  const tooLarge = byteLength(content) > MAX_CONTENT;
  const ready = content !== base.source && fields.code.trim() !== '' && !tooLarge;

  useEffect(() => {
    onDirty(dirty);
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);

  const save = async () => {
    setBusy(true);
    setFailure(undefined);
    try {
      const response = await fetch('api/file', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: base.name, base: base.hash, content }),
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
    <div className="editor">
      {review ? (
        <pre className="diff">
          {diffLines(base.source, content).map((l, i) => (
            <span key={i} className={l.kind === '+' ? 'add' : l.kind === '-' ? 'del' : l.kind === '@' ? 'hunk' : ''}>
              {l.kind === '@' ? `@@ ${l.text}` : l.kind + l.text}
              {'\n'}
            </span>
          ))}
        </pre>
      ) : (
        <>
          <label>
            Comment
            <textarea
              rows={Math.max(2, fields.comment.split('\n').length)} value={fields.comment} disabled={!draft.commentEditable}
              onChange={(e) => setFields({ ...fields, comment: e.target.value })}
            />
          </label>
          <label>
            Code
            <textarea
              className="code" wrap="off" spellCheck={false} rows={Math.min(30, fields.code.split('\n').length + 2)}
              value={fields.code} onChange={(e) => setFields({ ...fields, code: e.target.value })}
            />
          </label>
        </>
      )}
      {tooLarge && <p className="failure">The file would be larger than {MAX_CONTENT / 1024} KiB.</p>}
      {failure && <pre className="failure">{failure.message}</pre>}
      <div className="actions">
        {review ? (
          <>
            <button type="button" disabled={busy || !ready} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" disabled={busy} onClick={() => setReview(false)}>Back</button>
          </>
        ) : (
          <button type="button" disabled={!ready} onClick={() => setReview(true)}>Review changes</button>
        )}
        {failure?.status === 409 && <button type="button" onClick={onReload}>Discard and reload</button>}
        <button type="button" disabled={busy} onClick={onCancel}>{dirty ? 'Discard' : 'Cancel'}</button>
      </div>
    </div>
  );
}
