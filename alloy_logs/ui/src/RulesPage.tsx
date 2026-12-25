import { BlockText } from './BlockText.tsx';
import type { Block } from './model/block.ts';
import type { RelabelComponent } from './model/component.ts';

interface Props {
  component: RelabelComponent;
  /** The start of the block that the side panel shows. */
  selected?: number;
  onOpen: (block: Block, title: string) => void;
}

/** The settings of a relabel component and its rules in the order of execution. */
export function RulesPage({ component, selected, onOpen }: Props) {
  const tile = (block: Block, title: string, number?: number) => (
    <button
      type="button" className={`tile ${block.data.start === selected ? 'selected' : ''}`}
      onClick={() => onOpen(block, title)}
    >
      {number !== undefined && <i>{number}</i>}
      <BlockText title={title} summary={block.summary()} comment={block.data.comment} />
    </button>
  );
  const { rules } = component;
  return (
    <div className="rules kind-rules">
      {tile(component, 'Settings')}
      <h3>Rules</h3>
      <ol>
        {rules.map((rule, i) => <li key={rule.data.start}>{tile(rule, rule.title, i + 1)}</li>)}
      </ol>
      {!rules.length && <p>No rules.</p>}
    </div>
  );
}
