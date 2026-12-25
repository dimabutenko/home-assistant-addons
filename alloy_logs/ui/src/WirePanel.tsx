import { useState } from 'react';
import { ActionButton } from './ActionButton.tsx';
import type { Control } from './model/controls.ts';
import type { Outcome } from './model/wiring.ts';
import { Review } from './Review.tsx';
import { SidePanel } from './SidePanel.tsx';

interface Props {
  title: string;
  about: string;
  /** The button that asks for the change; absent: the panel opens with it. */
  ask?: Control;
  /** Absent: nothing can be changed now. */
  outcome?: Outcome;
  onClose: () => void;
  onSaved: (file: string) => void;
  onReload: () => void;
}

/** One line of the component graph, to be drawn or removed: the diff of the file, then the save. */
export function WirePanel({ title, about, ask, outcome, onClose, onSaved, onReload }: Props) {
  const [asked, setAsked] = useState(!ask);

  const change = () => {
    if (!outcome) return undefined;
    if (ask && !asked) return <ActionButton control={ask} onClick={() => setAsked(true)} />;
    if ('reason' in outcome) return <p className="failure">{outcome.reason}</p>;
    return (
      <Review changes={[outcome.change]} ready onSaved={() => onSaved(outcome.change.name)} onReload={onReload}>
        {(busy) => <button type="button" disabled={busy} onClick={onClose}>Cancel</button>}
      </Review>
    );
  };

  return (
    <SidePanel title={title} onClose={onClose}>
      <p>{about}</p>
      {change()}
    </SidePanel>
  );
}
