import { ActionButton } from './ActionButton.tsx';
import type { Result } from './model/chain.ts';
import type { Control } from './model/controls.ts';

interface Props {
  control: Control;
  noun: string;
  /** Undefined or with a reason: the button is off and says why. */
  result: Result | undefined;
  onRun: (result: Result) => void;
}

/** A button for one operation on a chain. */
export function OpButton({ control, noun, result, onRun }: Props) {
  const reason = result && 'reason' in result ? result.reason : undefined;
  return (
    <ActionButton control={control} noun={noun} reason={reason} disabled={!result || !!reason} onClick={() => onRun(result!)} />
  );
}
