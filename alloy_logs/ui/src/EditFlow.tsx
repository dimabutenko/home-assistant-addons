import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { FileData } from './model/api.ts';
import { MAX_CONTENT, byteLength } from './model/edit.ts';
import { Review } from './Review.tsx';

interface Props {
  /** The file as it was when editing began: `hash` must belong to the text that is edited. */
  file: FileData;
  /** The file with the changes. */
  content: string;
  dirty: boolean;
  /** true: something must be corrected before the changes can be saved. */
  invalid: boolean;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
  onSaved: () => void;
  onReload: () => void;
  /** The inputs. */
  children: ReactNode;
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

/** Inputs, then the diff, then the save: the same for a text and for a form. */
export function EditFlow({ file, content, dirty, invalid, onDirty, onCancel, onSaved, onReload, children }: Props) {
  const [review, setReview] = useState(false);
  const tooLarge = byteLength(content) > MAX_CONTENT;
  const ready = content !== file.source && !invalid && !tooLarge;
  const cancel = dirty ? 'Discard' : 'Cancel';

  useUnsaved(dirty, onDirty);

  return (
    <div className="editor">
      {review ? (
        <Review file={file} content={content} ready={ready} onSaved={onSaved} onReload={onReload}>
          {(busy) => (
            <>
              <button type="button" disabled={busy} onClick={() => setReview(false)}>Back</button>
              <button type="button" disabled={busy} onClick={onCancel}>{cancel}</button>
            </>
          )}
        </Review>
      ) : (
        <>
          {children}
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
