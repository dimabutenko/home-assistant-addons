export interface Selection {
  title: string;
  where: string;
  comment: string;
  raw: string;
}

/** Removes the indentation that the block has inside its file (the first line starts at the block itself). */
function dedent(raw: string): string {
  const lines = raw.split('\n');
  const indent = /^[ \t]*/.exec(lines[lines.length - 1])![0];
  return lines.map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l)).join('\n');
}

export function Details({ selection, onClose }: { selection: Selection; onClose: () => void }) {
  return (
    <aside className="details">
      <button type="button" onClick={onClose} aria-label="Close">×</button>
      <h2>{selection.title}</h2>
      <p className="where">{selection.where}</p>
      {selection.comment && <p className="comment">{selection.comment}</p>}
      <pre>{dedent(selection.raw)}</pre>
    </aside>
  );
}
