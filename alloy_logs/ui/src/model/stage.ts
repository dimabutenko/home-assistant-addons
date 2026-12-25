import type { StageData } from './api.ts';
import { Block } from './block.ts';
import type { ChainKind } from './chain.ts';

export { literal } from './block.ts';

/** One stage of loki.process. A type is a line in STAGES; anything without one is an UnknownStage. */
export abstract class Stage extends Block<StageData> {
  readonly children: Stage[];

  constructor(data: StageData) {
    super(data);
    this.children = data.stages.map(createStage);
  }

  get title(): string {
    return `stage.${this.data.type}`;
  }
}

export class UnknownStage extends Stage {
  summary(): string {
    return this.data.args.map((a) => a.name).join(', ');
  }
}

/** Stages that one argument tells apart. */
export class SingleValueStage extends Stage {
  private readonly key: string;

  constructor(data: StageData, key: string) {
    super(data);
    this.key = key;
  }

  summary(): string {
    return this.value(this.key);
  }
}

/** A stage with its own nested chain (stage.match). */
export class MatchStage extends Stage {
  summary(): string {
    const action = this.value('action');
    return this.value('selector') + (action === 'drop' ? '  → drop' : '');
  }
}

interface Declaration {
  /** The argument of the summary. */
  key?: string;
  cls?: new (data: StageData) => Stage;
  /** The starting text of an added stage (see templates.ts). */
  template: string;
}

export const STAGES: Record<string, Declaration> = {
  replace: { key: 'expression', template: 'stage.replace {\n\texpression = "(secret)"\n\treplace    = "***"\n}' },
  match: {
    cls: MatchStage,
    template: 'stage.match {\n\tselector = "{job=\\"name\\"}"\n\n\tstage.label_drop {\n\t\tvalues = ["name"]\n\t}\n}',
  },
  multiline: { key: 'firstline', template: 'stage.multiline {\n\tfirstline = "^\\\\S"\n}' },
  regex: { key: 'expression', template: 'stage.regex {\n\texpression = "(?P<name>\\\\S+)"\n}' },
  template: { key: 'source', template: 'stage.template {\n\tsource   = "name"\n\ttemplate = "{{ .Value }}"\n}' },
  structured_metadata: { key: 'values', template: 'stage.structured_metadata {\n\tvalues = { name = "" }\n}' },
  static_labels: { key: 'values', template: 'stage.static_labels {\n\tvalues = { name = "value" }\n}' },
  labels: { key: 'values', template: 'stage.labels {\n\tvalues = { name = "" }\n}' },
  label_drop: { key: 'values', template: 'stage.label_drop {\n\tvalues = ["name"]\n}' },
};

export function createStage(data: StageData): Stage {
  const declaration = STAGES[data.type];
  if (!declaration) return new UnknownStage(data);
  return declaration.cls ? new declaration.cls(data) : new SingleValueStage(data, declaration.key!);
}

/** The stages of a loki.process; those of a stage.match are a chain of their own. */
export const STAGE_CHAIN: ChainKind = {
  noun: 'stage',
  copies: false,
  of: (component) => component.stages,
  children: (data) => (data as StageData).stages,
  holds: (data) => (data as StageData).type === 'match',
  saved: (data, stages) => ({ ...data, stages }) as StageData,
  added: ({ comment, code }, key): StageData => ({
    type: /^\s*stage\.(\w+)/m.exec(code)?.[1] ?? 'new', comment, commentStart: 0, line: 0, start: key, end: key,
    raw: code, args: [], stages: [],
  }),
};
