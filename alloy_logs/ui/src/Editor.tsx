import { useEffect, useMemo, useState } from 'react';
import { Fields } from './Fields.tsx';
import type { FileData } from './model/api.ts';
import { MAX_CONTENT, byteLength, openElement } from './model/edit.ts';
import type { Element } from './model/edit.ts';
import { Review } from './Review.tsx';

interface Props {
  file: FileData;
  element: Element;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
  onSaved: () => void;
  onReload: () => void;
}

/** Calls `onDirty` and warns before the page is left with unsaved text. */
export function useUnsaved(dirty: boolean, onDirty: (dirty: boolean) => void) {
  useEffect(() => {
    onDirty(dirty);
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
}

export function Editor({ file, element, onDirty, onCancel, onSaved, onReload }: Props) {
  // The file as it was when editing began: `hash` must belong to the text that is edited.
  const [base] = useState(file);
  const [draft] = useState(() => openElement(file.source, element));
  const [fields, setFields] = useState(draft.fields);
  const [review, setReview] = useState(false);

  const content = useMemo(() => draft.build(fields), [draft, fields]);
  const dirty = fields.comment !== draft.fields.comment || fields.code !== draft.fields.code;
  const tooLarge = byteLength(content) > MAX_CONTENT;
  const ready = content !== base.source && fields.code.trim() !== '' && !tooLarge;
  const cancel = dirty ? 'Discard' : 'Cancel';

  useUnsaved(dirty, onDirty);

  return (
    <div className="editor">
      {review ? (
        <Review file={base} content={content} ready={ready} onSaved={onSaved} onReload={onReload}>
          {(busy) => (
            <>
              <button type="button" disabled={busy} onClick={() => setReview(false)}>Back</button>
              <button type="button" disabled={busy} onClick={onCancel}>{cancel}</button>
            </>
          )}
        </Review>
      ) : (
        <>
          <Fields fields={fields} commentEditable={draft.commentEditable} onChange={setFields} />
          {tooLarge && <p className="failure">The file would be larger than {MAX_CONTENT / 1024} KiB.</p>}
          <div className="actions">
            <button type="button" disabled={!ready} onClick={() => setReview(true)}>Review changes</button>
            <button type="button" onClick={onCancel}>{cancel}</button>
          </div>
        </>
      )}
    </div>
  );
}
