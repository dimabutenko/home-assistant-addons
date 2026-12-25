import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { Control } from './model/controls.ts';
import { Hint, Tooltip } from './Tooltip.tsx';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  control: Control;
  noun?: string;
  /** Why the button is off. */
  reason?: string;
  /** In place of the label of the control. */
  children?: ReactNode;
}

/** A button that says what it does, and why it is off. */
export function ActionButton({ control, noun = '', reason, children, ...button }: Props) {
  return (
    <Tooltip content={<><span>{control.hint(noun)}</span>{reason && <span className="failure">{reason}</span>}</>}>
      <button type="button" {...button}>{children ?? control.label}</button>
    </Tooltip>
  );
}

/** One `?` for a row of buttons: on a touch screen a tap on a button runs it. */
export function ButtonsHint({ controls, noun = '' }: { controls: Control[]; noun?: string }) {
  return (
    <Hint
      about="the buttons"
      text={<dl>{controls.map((c) => <div key={c.label}><dt>{c.label}</dt><dd>{c.hint(noun)}</dd></div>)}</dl>}
    />
  );
}
