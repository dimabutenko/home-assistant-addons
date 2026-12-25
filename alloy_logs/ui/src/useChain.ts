import { useMemo, useState } from 'react';
import { useUnsaved } from './EditFlow.tsx';
import type { FileData, NodeData } from './model/api.ts';
import { openChain } from './model/chain.ts';
import type { Chain, Item, Result } from './model/chain.ts';
import type { ComponentBlock } from './model/component.ts';

/** The changes of the child blocks of one component that are not saved yet; `history` is never empty. */
interface Pending {
  componentId: string;
  /** The file as it was when the changes began: `hash` must belong to the text that is changed. */
  file: FileData;
  chain: Chain;
  history: Item[][];
}

/** The child blocks of the shown component, with the pending changes. */
export interface ChainEditor {
  chain: Chain;
  tree: Item[];
  blocks: NodeData[];
  /** The file that the saved blocks are part of. */
  file: FileData;
  /** false: no operation now. */
  operable: boolean;
  /** Adds the tree of a change to the pending ones; returns why it cannot be done. */
  apply: (result: Result) => string | undefined;
}

const ignore = () => undefined;

/** One pending-changes flow for every chain: stages and rules. A change that gives the file back leaves nothing pending. */
export function useChain(
  component: ComponentBlock | undefined, file: FileData | undefined, editable: boolean, onChange: () => void,
) {
  const [pending, setPending] = useState<Pending>();
  useUnsaved(!!pending, ignore);

  const opened = useMemo(
    () => (component?.chain && file ? openChain(file.source, component.data, component.chain) : undefined),
    [component, file],
  );
  const id = component?.data.id;
  const own = pending && pending.componentId === id ? pending : undefined;
  const chain = own?.chain ?? opened;
  const tree = own ? own.history.at(-1)! : chain?.tree;
  const blocks = useMemo(() => (chain && tree ? chain.blocks(tree) : []), [chain, tree]);
  const content = useMemo(() => pending?.chain.build(pending.history.at(-1)!), [pending]);

  const editor: ChainEditor | undefined = chain && tree && file ? {
    chain, tree, blocks,
    file: own?.file ?? file,
    // Changes of one component at a time.
    operable: editable && (!pending || pending === own),
    apply: (result) => {
      if ('reason' in result) return result.reason;
      if (result.tree === tree) return undefined;
      const base = own?.file ?? file;
      onChange();
      setPending(
        chain.build(result.tree) === base.source
          ? undefined
          : { componentId: id!, file: base, chain, history: [...(own?.history ?? []), result.tree] },
      );
      return undefined;
    },
  } : undefined;

  const discard = () => setPending(undefined);
  return {
    editor,
    discard,
    pending: pending && {
      componentId: pending.componentId,
      file: pending.file,
      content: content!,
      undo: () => setPending(pending.history.length > 1 ? { ...pending, history: pending.history.slice(0, -1) } : undefined),
    },
  };
}
