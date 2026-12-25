import { ButtonsHint } from './ActionButton.tsx';
import { locate } from './model/chain.ts';
import type { Place, Result } from './model/chain.ts';
import { BUTTONS } from './model/controls.ts';
import type { Control } from './model/controls.ts';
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
  const adds: [Control, Place][] = [
    [BUTTONS.addBefore, { parent, index, side: 'before' }],
    [BUTTONS.addAfter, { parent, index: index + 1, side: 'after' }],
  ];
  if (item.data && chain.kind.holds(item.data)) {
    adds.push([BUTTONS.addInside, { parent: key, index: item.children.length, side: 'after' }]);
  }

  const operations: [Control, Result | undefined, (result: Result) => void][] = [
    [BUTTONS.moveUp, move(index - 1, 'before'), onApply],
    [BUTTONS.moveDown, move(index + 1, 'after'), onApply],
    ...adds.map(([control, place]): [Control, Result, () => void] => [control, probe(place), () => onAdd(place)]),
    ...(chain.kind.copies ? [[BUTTONS.copy, chain.copy(tree, key), onApply] as [Control, Result, typeof onApply]] : []),
    [BUTTONS.remove, chain.remove(tree, key), onApply],
  ];
  const reasons = new Set(operations.flatMap(([, result]) => (result && 'reason' in result ? [result.reason] : [])));
  return (
    <>
      <div className="actions">
        {operations.map(([control, result, run]) => (
          <OpButton key={control.label} control={control} noun={chain.kind.noun} result={result} onRun={run} />
        ))}
        <ButtonsHint controls={operations.map(([control]) => control)} noun={chain.kind.noun} />
      </div>
      {[...reasons].map((reason) => <p className="failure" key={reason}>{reason}</p>)}
    </>
  );
}
