// The starting text of an added stage. Only arguments that `alloy validate` of the pinned version accepts.

/** Indented with tabs; `templateCode` turns them into the indent step of the file. */
export const TEMPLATES: Record<string, string> = {
  replace: 'stage.replace {\n\texpression = "(secret)"\n\treplace    = "***"\n}',
  match: 'stage.match {\n\tselector = "{job=\\"name\\"}"\n\n\tstage.label_drop {\n\t\tvalues = ["name"]\n\t}\n}',
  multiline: 'stage.multiline {\n\tfirstline = "^\\\\S"\n}',
  regex: 'stage.regex {\n\texpression = "(?P<name>\\\\S+)"\n}',
  template: 'stage.template {\n\tsource   = "name"\n\ttemplate = "{{ .Value }}"\n}',
  structured_metadata: 'stage.structured_metadata {\n\tvalues = { name = "" }\n}',
  static_labels: 'stage.static_labels {\n\tvalues = { name = "value" }\n}',
  labels: 'stage.labels {\n\tvalues = { name = "" }\n}',
  label_drop: 'stage.label_drop {\n\tvalues = ["name"]\n}',
  empty: '',
};

export function templateCode(type: string, unit: string): string {
  return TEMPLATES[type].replace(/^\t+/gm, (tabs) => unit.repeat(tabs.length));
}
