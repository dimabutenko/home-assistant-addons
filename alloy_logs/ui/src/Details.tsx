import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { ActionButton } from './ActionButton.tsx';
import { Editor } from './Editor.tsx';
import type { FileData } from './model/api.ts';
import { BUTTONS } from './model/controls.ts';
import type { Element } from './model/edit.ts';
import { SourceText } from './SourceText.tsx';
import { Hint } from './Tooltip.tsx';

export interface Selection {
  title: string;
  /** What the shown block does. */
  hint: string;
  where: string;
  file: FileData;
  element: Element & { raw: string };
}

/** Removes the indentation that the block has inside its file (the first line starts at the block itself). */
function dedent(raw: string): string {
  const lines = raw.split('\n');
  const indent = /^[ \t]*/.exec(lines[lines.length - 1])![0];
  return lines.map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l)).join('\n');
}

interface Props {
  selection: Selection;
  editable: boolean;
  onDirty: (dirty: boolean) => void;
  onClose: () => void;
  onSaved: (file: string) => void;
  onReload: () => void;
  /** Buttons that change the stages; hidden while the text is edited. */
  actions?: ReactNode;
  /** Opens the form; absent: there is none. */
  onSettings?: () => void;
  /** Asks for the removal of the shown component; absent: it cannot be removed. */
  onDelete?: () => void;
}

export function Details({ selection, editable, onDirty, onClose, onSaved, onReload, actions, onSettings, onDelete }: Props) {
  const { file, element } = selection;
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const changed = useCallback((value: boolean) => {
    setDirty(value);
    onDirty(value);
  }, [onDirty]);

  return (
    <aside className={editing && editable ? 'details editing' : 'details'}>
      {!dirty && <button type="button" className="close" onClick={onClose} aria-label="Close">×</button>}
      <h2>{selection.title}<Hint about={selection.title} text={selection.hint} /></h2>
      <p className="where">{selection.where}</p>
      {editing && editable ? (
        <Editor
          file={file} element={element} onDirty={changed} onCancel={() => setEditing(false)}
          onSaved={() => onSaved(file.name)} onReload={onReload}
        />
      ) : (
        <>
          {onSettings && <ActionButton control={BUTTONS.settings} onClick={onSettings} />}
          {editable && <ActionButton control={BUTTONS.edit} onClick={() => setEditing(true)} />}
          {onDelete && <ActionButton control={BUTTONS.deleteComponent} onClick={onDelete} />}
          {actions}
          {element.comment && <p className="comment">{element.comment}</p>}
          <SourceText text={dedent(element.raw)} />
        </>
      )}
    </aside>
  );
}
