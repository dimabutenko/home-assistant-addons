import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { Editor } from './Editor.tsx';
import type { FileData } from './model/api.ts';
import type { Element } from './model/edit.ts';

export interface Selection {
  title: string;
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
}

export function Details({ selection, editable, onDirty, onClose, onSaved, onReload, actions }: Props) {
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
      <h2>{selection.title}</h2>
      <p className="where">{selection.where}</p>
      {editing && editable ? (
        <Editor
          file={file} element={element} onDirty={changed} onCancel={() => setEditing(false)}
          onSaved={() => onSaved(file.name)} onReload={onReload}
        />
      ) : (
        <>
          {editable && <button type="button" onClick={() => setEditing(true)}>Edit</button>}
          {actions}
          {element.comment && <p className="comment">{element.comment}</p>}
          <pre>{dedent(element.raw)}</pre>
        </>
      )}
    </aside>
  );
}
