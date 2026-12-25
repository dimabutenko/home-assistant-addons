interface Props {
  title: string;
  summary: string;
  comment: string;
}

/** What a stage box and a rule tile say about their block. */
export function BlockText({ title, summary, comment }: Props) {
  const caption = comment.split('\n')[0];
  return (
    <>
      <strong>{title}</strong>
      <code>{summary}</code>
      {caption && <span>{caption}</span>}
    </>
  );
}
