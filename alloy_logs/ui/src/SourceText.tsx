import { explain } from './model/explain.ts';
import { Tooltip } from './Tooltip.tsx';

/** The text of a block; the parts that can be explained are underlined and say what they are. */
export function SourceText({ text }: { text: string }) {
  const terms = explain(text);
  return (
    <pre>
      {terms.map(({ from, to, hint }, i) => (
        <span key={from}>
          {text.slice(i ? terms[i - 1].to : 0, from)}
          <Tooltip content={hint}><span className="term" tabIndex={0}>{text.slice(from, to)}</span></Tooltip>
        </span>
      ))}
      {text.slice(terms.length ? terms[terms.length - 1].to : 0)}
    </pre>
  );
}
