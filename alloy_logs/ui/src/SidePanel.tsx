import type { ReactNode } from 'react';

interface Props {
  title: string;
  where?: string;
  /** true: unsaved input, the panel cannot be closed. */
  dirty?: boolean;
  onClose?: () => void;
  children: ReactNode;
}

export function SidePanel({ title, where, dirty, onClose, children }: Props) {
  return (
    <aside className="details editing">
      {onClose && !dirty && <button type="button" className="close" onClick={onClose} aria-label="Close">×</button>}
      <h2>{title}</h2>
      {where && <p className="where">{where}</p>}
      {children}
    </aside>
  );
}
