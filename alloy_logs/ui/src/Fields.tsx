import type { Fields as Values } from './model/edit.ts';

interface CommentProps {
  value: string;
  disabled?: boolean;
  onChange: (comment: string) => void;
}

/** The `//` lines above an element. */
export function CommentField({ value, disabled, onChange }: CommentProps) {
  return (
    <label>
      Comment
      <textarea
        rows={Math.max(2, value.split('\n').length)} value={value} disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

interface Props {
  fields: Values;
  commentEditable?: boolean;
  onChange: (fields: Values) => void;
}

/** The comment and the code of one element. */
export function Fields({ fields, commentEditable = true, onChange }: Props) {
  return (
    <>
      <CommentField value={fields.comment} disabled={!commentEditable} onChange={(comment) => onChange({ ...fields, comment })} />
      <label>
        Code
        <textarea
          className="code" wrap="off" spellCheck={false} rows={Math.min(30, fields.code.split('\n').length + 2)}
          value={fields.code} onChange={(e) => onChange({ ...fields, code: e.target.value })}
        />
      </label>
    </>
  );
}
