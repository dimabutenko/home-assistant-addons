import { locate } from './model/chain.ts';
import type { Place, Result } from './model/chain.ts';
import { OpButton } from './OpButton.tsx';
import type { ChainEditor } from './useChain.ts';

interface Props {
  editor: ChainEditor;
  item: number;
  onApply: (result: Result) => void;
  onAdd: (place: Place) => void;
}

/** Move, add, copy and delete for one block; an operation that cannot be done is off and says why. */
export function ChainActions({ editor: { chain, tree }, item: key, onApply, onAdd }: Props) {
  const { item, parent, index, siblings } = locate(tree, key)!;
  const move = (to: number, side: Place['side']) =>
    to < 0 || to >= siblings.length ? undefined : chain.move(tree, key, { parent, index: to, side });
  const probe = (place: Place) => chain.add(tree, place, { comment: '', code: `${chain.kind.noun} {}` });
  const adds: [string, Place][] = [
    ['Add before', { parent, index, side: 'before' }],
    ['Add after', { parent, index: index + 1, side: 'after' }],
  ];
  if (item.data && chain.kind.holds(item.data)) {
    adds.push(['Add inside', { parent: key, index: item.children.length, side: 'after' }]);
  }

  const operations: [string, Result | undefined, (result: Result) => void][] = [
    ['Move up', move(index - 1, 'before'), onApply],
    ['Move down', move(index + 1, 'after'), onApply],
    ...adds.map(([label, place]): [string, Result, () => void] => [label, probe(place), () => onAdd(place)]),
    ...(chain.kind.copies ? [['Copy', chain.copy(tree, key), onApply] as [string, Result, typeof onApply]] : []),
    ['Delete', chain.remove(tree, key), onApply],
  ];
  const reasons = new Set(operations.flatMap(([, result]) => (result && 'reason' in result ? [result.reason] : [])));
  return (
    <>
      <div className="actions">
        {operations.map(([label, result, run]) => <OpButton key={label} label={label} result={result} onRun={run} />)}
      </div>
      {[...reasons].map((reason) => <p className="failure" key={reason}>{reason}</p>)}
    </>
  );
}
