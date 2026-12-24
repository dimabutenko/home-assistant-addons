import type { Fields as Values } from './model/edit.ts';

interface Props {
  fields: Values;
  commentEditable?: boolean;
  onChange: (fields: Values) => void;
}

/** The comment and the code of one element. */
export function Fields({ fields, commentEditable = true, onChange }: Props) {
  return (
    <>
      <label>
        Comment
        <textarea
          rows={Math.max(2, fields.comment.split('\n').length)} value={fields.comment} disabled={!commentEditable}
          onChange={(e) => onChange({ ...fields, comment: e.target.value })}
        />
      </label>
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
