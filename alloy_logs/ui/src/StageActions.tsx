import { locate } from './model/chain.ts';
import type { Chain, Item, Place, Result } from './model/chain.ts';

interface Props {
  chain: Chain;
  tree: Item[];
  stage: number;
  onApply: (result: Result) => void;
  onAdd: (place: Place) => void;
}

/** Move, add and delete for one stage; an operation that cannot be done is off and says why. */
export function StageActions({ chain, tree, stage, onApply, onAdd }: Props) {
  const { item, parent, index, siblings } = locate(tree, stage)!;
  const reasons = new Set<string>();
  const button = (label: string, result: Result | undefined, run: (result: Result) => void) => {
    const reason = result && 'reason' in result ? result.reason : undefined;
    if (reason) reasons.add(reason);
    return (
      <button type="button" disabled={!result || !!reason} title={reason} onClick={() => run(result!)}>{label}</button>
    );
  };
  const move = (to: number, side: Place['side']) =>
    to < 0 || to >= siblings.length ? undefined : chain.move(tree, stage, { parent, index: to, side });
  const add = (label: string, place: Place) =>
    button(label, chain.add(tree, place, { comment: '', code: 'stage.new {}' }), () => onAdd(place));

  const buttons = (
    <>
      {button('Move up', move(index - 1, 'before'), onApply)}
      {button('Move down', move(index + 1, 'after'), onApply)}
      {add('Add before', { parent, index, side: 'before' })}
      {add('Add after', { parent, index: index + 1, side: 'after' })}
      {item.data && chain.kind.holds(item.data) && add('Add inside', { parent: stage, index: item.children.length, side: 'after' })}
      {button('Delete', chain.remove(tree, stage), onApply)}
    </>
  );
  return (
    <>
      <div className="actions">{buttons}</div>
      {[...reasons].map((reason) => <p className="failure" key={reason}>{reason}</p>)}
    </>
  );
}
