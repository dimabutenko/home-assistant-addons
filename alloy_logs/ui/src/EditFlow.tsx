import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ActionButton } from './ActionButton.tsx';
import { BUTTONS } from './model/controls.ts';
import { changed, sizeProblem } from './model/change.ts';
import type { FileChange } from './model/change.ts';
import { Review } from './Review.tsx';

interface Props {
  changes: FileChange[];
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
export function EditFlow({ changes, dirty, invalid, onDirty, onCancel, onSaved, onReload, children }: Props) {
  const [review, setReview] = useState(false);
  const tooLarge = sizeProblem(changes);
  const ready = changes.some(changed) && !invalid && !tooLarge;
  const cancel = dirty ? 'Discard' : 'Cancel';

  useUnsaved(dirty, onDirty);

  return (
    <div className="editor">
      {review ? (
        <Review changes={changes} ready={ready} onSaved={onSaved} onReload={onReload}>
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
          {tooLarge && <p className="failure">{tooLarge}</p>}
          <div className="actions">
            <ActionButton control={BUTTONS.review} disabled={!ready} onClick={() => setReview(true)} />
            <button type="button" onClick={onCancel}>{cancel}</button>
          </div>
        </>
      )}
    </div>
  );
}
