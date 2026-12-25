import type { Result } from './model/chain.ts';

interface Props {
  label: string;
  /** Undefined or with a reason: the button is off and says why. */
  result: Result | undefined;
  onRun: (result: Result) => void;
}

/** A button for one operation on a chain. */
export function OpButton({ label, result, onRun }: Props) {
  const reason = result && 'reason' in result ? result.reason : undefined;
  return (
    <button type="button" disabled={!result || !!reason} title={reason} onClick={() => onRun(result!)}>{label}</button>
  );
}
