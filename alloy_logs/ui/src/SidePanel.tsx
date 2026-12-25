import type { ReactNode } from 'react';

import { Hint } from './Tooltip.tsx';

interface Props {
  title: string;
  /** What the shown block does. */
  hint?: string;
  where?: string;
  /** true: unsaved input, the panel cannot be closed. */
  dirty?: boolean;
  onClose?: () => void;
  children: ReactNode;
}

export function SidePanel({ title, hint, where, dirty, onClose, children }: Props) {
  return (
    <aside className="details editing">
      {onClose && !dirty && <button type="button" className="close" onClick={onClose} aria-label="Close">×</button>}
      <h2>{title}{hint && <Hint about={title} text={hint} />}</h2>
      {where && <p className="where">{where}</p>}
      {children}
    </aside>
  );
}
