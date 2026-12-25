import { useState } from 'react';
import type { DragEvent } from 'react';
import { ActionButton } from './ActionButton.tsx';
import { Capture } from './Capture.tsx';
import { BlockText } from './BlockText.tsx';
import { DryRunPanel, FinalResult, StepResult } from './DryRun.tsx';
import { labelRows, ruleSources } from './model/capture.ts';
import type { ComponentData } from './model/api.ts';
import type { Block } from './model/block.ts';
import { placeBeside } from './model/chain.ts';
import type { Result } from './model/chain.ts';
import type { RelabelComponent } from './model/component.ts';
import { BUTTONS } from './model/controls.ts';
import { RULE_HINT, Rule } from './model/rule.ts';
import { OpButton } from './OpButton.tsx';
import { Hint, Hinted } from './Tooltip.tsx';
import type { ChainEditor } from './useChain.ts';
import { useCapture } from './useCapture.ts';
import { useDryRun } from './useDryRun.ts';

interface Props {
  component: RelabelComponent;
  /** All components, to find the sources that use these rules. */
  all: ComponentData[];
  editor: ChainEditor;
  /** The start of the component or the key of the rule that the side panel shows. */
  selected?: number;
  onSettings: () => void;
  onRule: (key: number) => void;
  onApply: (result: Result) => void;
  onAdd: () => void;
}

/** The rule under the dragged one and the half of it. */
interface Over {
  key: number;
  lower: boolean;
}

/** The settings of a relabel component and its rules in the order of execution. */
export function RulesPage({ component, all, editor, selected, onSettings, onRule, onApply, onAdd }: Props) {
  const { chain, tree, operable } = editor;
  const [dragged, setDragged] = useState<number>();
  const [over, setOver] = useState<Over>();
  const tile = (block: Block, title: string, onClick: () => void, number?: number) => (
    <button type="button" className={`tile ${block.data.start === selected ? 'selected' : ''}`} onClick={onClick}>
      {number !== undefined && <i>{number}</i>}
      <BlockText title={title} summary={block.summary()} comment={block.data.comment} />
    </button>
  );

  /** What a drop at this point would do; undefined: nothing. */
  const drop = (event: DragEvent, key: number) => {
    if (dragged === undefined) return undefined;
    const { top, height } = event.currentTarget.getBoundingClientRect();
    const lower = event.clientY > top + height / 2;
    const place = placeBeside(tree, dragged, key, lower);
    const result = place && chain.move(tree, dragged, place);
    return result && 'tree' in result ? { result, lower } : undefined;
  };
  const end = () => {
    setDragged(undefined);
    setOver(undefined);
  };

  const dryRun = useDryRun(component, editor.blocks);
  const rules = editor.blocks.map((data) => new Rule(data));
  const sources = ruleSources(all, component.data.id);
  const capture = useCapture(sources);
  return (
    <div className="rules kind-rules">
      <Hinted about={component.data.id} text={component.hint}>{tile(component, 'Settings', onSettings)}</Hinted>
      {!!rules.length && !!sources.length && (
        <Capture
          state={capture}
          onPick={({ labels }) => {
            const { values, extra } = labelRows(dryRun.names, labels);
            dryRun.setValues(values);
            dryRun.setExtra(extra);
          }}
        />
      )}
      {!!rules.length && <DryRunPanel state={dryRun} />}
      <h3>Rules<Hint about="rules" text={RULE_HINT} /></h3>
      <ol>
        {rules.map((rule, i) => {
          const key = rule.data.start;
          const mark = over?.key === key ? (over.lower ? 'drop-after' : 'drop-before') : '';
          return (
            <li
              key={key} draggable={operable} className={`${key < 0 ? 'added' : ''} ${mark}`}
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', rule.title);
                e.dataTransfer.effectAllowed = 'move';
                setDragged(key);
              }}
              onDragOver={(e) => {
                const found = drop(e, key);
                setOver(found && { key, lower: found.lower });
                if (found) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                const found = drop(e, key);
                end();
                if (found) onApply(found.result);
              }}
              onDragEnd={end}
            >
              {tile(rule, rule.title, () => onRule(key), i + 1)}
              <div className="tools">
                {operable && (
                  <>
                    <OpButton control={BUTTONS.copy} noun={chain.kind.noun} result={chain.copy(tree, key)} onRun={onApply} />
                    <OpButton control={BUTTONS.remove} noun={chain.kind.noun} result={chain.remove(tree, key)} onRun={onApply} />
                  </>
                )}
                <Hint
                  about={`rule ${i + 1}`}
                  text={(
                    <>
                      <p>{rule.hint}</p>
                      {operable && [BUTTONS.copy, BUTTONS.remove].map((c) => <span key={c.label}>{c.label}: {c.hint(chain.kind.noun)}</span>)}
                    </>
                  )}
                />
              </div>
              <StepResult state={dryRun} index={i} />
            </li>
          );
        })}
      </ol>
      {!rules.length && <p>No rules.</p>}
      {operable && <p><ActionButton control={BUTTONS.addRule} onClick={onAdd} /></p>}
      <FinalResult state={dryRun} />
    </div>
  );
}
