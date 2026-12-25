import type { ReactNode } from 'react';
import type { Place } from './model/chain.ts';
import type { Added } from './model/draft.ts';
import type { ChainEditor } from './useChain.ts';

/** What the panel of a chain shows: one of its blocks, or a new one for a place. */
export interface ItemPanelProps {
  editor: ChainEditor;
  target: { key: number } | { place: Place };
  /** false: saved text cannot be edited now. */
  editable: boolean;
  dirty: boolean;
  /** Why saved text cannot be edited, and the operations on the block. */
  actions: ReactNode;
  onAdd: (place: Place, added: Added) => string | undefined;
  onDirty: (dirty: boolean) => void;
  onClose: () => void;
  onSaved: (file: string) => void;
  onReload: () => void;
}
