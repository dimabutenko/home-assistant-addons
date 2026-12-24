import type { StageData } from './api.ts';

/** The value of a string literal; any other expression is returned as written, on one line. */
export function literal(raw: string): string {
  if (raw.length >= 2 && raw.startsWith('`') && raw.endsWith('`')) return raw.slice(1, -1);
  if (raw.startsWith('"')) {
    try {
      const value: unknown = JSON.parse(raw);
      if (typeof value === 'string') return value;
    } catch {
      // an Alloy escape that JSON does not know: show the source text
    }
  }
  return raw.replace(/\s*\n\s*/g, ' ');
}

/** One stage of loki.process. Subclasses describe their type; anything without a subclass is an UnknownStage. */
export abstract class Stage {
  readonly data: StageData;
  readonly children: Stage[];

  constructor(data: StageData) {
    this.data = data;
    this.children = data.stages.map(createStage);
  }

  get title(): string {
    return `stage.${this.data.type}`;
  }

  /** One line that tells stages of the same type apart. */
  abstract summary(): string;

  protected value(name: string): string {
    const arg = this.data.args.find((a) => a.name === name);
    return arg ? literal(arg.raw) : '';
  }
}

export class UnknownStage extends Stage {
  summary(): string {
    return this.data.args.map((a) => a.name).join(', ');
  }
}

/** Stages whose main argument is one value. */
export abstract class SingleValueStage extends Stage {
  protected abstract readonly key: string;

  summary(): string {
    return this.value(this.key);
  }
}

export class ReplaceStage extends SingleValueStage {
  protected get key() { return 'expression'; }
}

export class RegexStage extends SingleValueStage {
  protected get key() { return 'expression'; }
}

export class MultilineStage extends SingleValueStage {
  protected get key() { return 'firstline'; }
}

export class TemplateStage extends SingleValueStage {
  protected get key() { return 'source'; }
}

/** static_labels, labels, structured_metadata and label_drop: `values`. */
export class ValuesStage extends SingleValueStage {
  protected get key() { return 'values'; }
}

/** A stage with its own nested chain (stage.match). */
export class MatchStage extends Stage {
  summary(): string {
    const action = this.value('action');
    return this.value('selector') + (action === 'drop' ? '  → drop' : '');
  }
}

const TYPES: Record<string, new (data: StageData) => Stage> = {
  match: MatchStage,
  replace: ReplaceStage,
  regex: RegexStage,
  multiline: MultilineStage,
  template: TemplateStage,
  static_labels: ValuesStage,
  labels: ValuesStage,
  structured_metadata: ValuesStage,
  label_drop: ValuesStage,
};

export function createStage(data: StageData): Stage {
  return new (TYPES[data.type] ?? UnknownStage)(data);
}
