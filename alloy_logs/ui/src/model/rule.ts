// One `rule` block of the relabel components.
import type { NodeData } from './api.ts';
import { Block, literal } from './block.ts';
import type { Values } from './block.ts';
import type { ChainKind } from './chain.ts';
import { EnumField, ListField, NumberField, StringField } from './fields.ts';

interface Action {
  /** The fields besides `action` that may differ from their default; absent: all of them. */
  allows?: readonly string[];
  /** The fields that must be set. */
  needs?: readonly string[];
}

const COPY: Action = { allows: ['source_labels', 'separator', 'regex', 'modulus', 'target_label'], needs: ['target_label'] };
const EQUAL: Action = { allows: ['source_labels', 'target_label'], needs: ['target_label'] };
const NAMES: Action = { allows: ['regex'] };

/** From `Validate()` in internal/component/common/relabel/relabel.go of Alloy v1.23.0. */
const ACTIONS: Record<string, Action> = {
  replace: { needs: ['target_label'] },
  keep: {},
  drop: {},
  keepequal: EQUAL,
  dropequal: EQUAL,
  hashmod: { needs: ['target_label', 'modulus'] },
  labelmap: {},
  labeldrop: NAMES,
  labelkeep: NAMES,
  lowercase: COPY,
  uppercase: COPY,
};

const FIELDS = [
  new EnumField('action', Object.keys(ACTIONS), { default: 'replace' }),
  new ListField('source_labels'),
  new StringField('separator', { default: ';', emptyAllowed: true }),
  new StringField('regex', { default: '(.*)' }),
  new StringField('target_label'),
  new StringField('replacement', { default: '$1', emptyAllowed: true }),
  new NumberField('modulus'),
];

export class Rule extends Block {
  constructor(data: NodeData) {
    super(data, FIELDS);
  }

  get title(): string {
    return this.value('action') || 'replace';
  }

  summary(): string {
    const raw = (name: string) => this.data.args.find((a) => a.name === name)?.raw;
    const sources = raw('source_labels');
    const list = sources && (FIELDS[1].read(sources).expression ? literal(sources) : FIELDS[1].read(sources).text);
    const match = raw('regex') && `~ ${this.value('regex')}`;
    const target = this.value('target_label');
    const replacement = raw('replacement') === undefined ? '' : ` = ${this.value('replacement') || '""'}`;
    return [list, match, target && `→ ${target}${replacement}`].filter(Boolean).join('  ');
  }

  /** The entry of the chosen action; undefined when it cannot be told, e.g. for an expression. */
  private action(values: Values): [string, Action] | undefined {
    const value = values.action;
    const name = value ? (value.expression ? '' : value.text) : 'replace';
    return name in ACTIONS ? [name, ACTIONS[name]] : undefined;
  }

  override disabled(values: Values): Record<string, string> {
    const [name, action] = this.action(values) ?? ['', {} as Action];
    const allows = action.allows;
    if (!allows) return {};
    const reason = `${name} allows only ${allows.join(', ')}.`;
    return Object.fromEntries(
      this.fields.filter((f) => f.name !== 'action' && !allows.includes(f.name)).map((f) => [f.name, reason]),
    );
  }

  override validate(values: Values): Record<string, string> {
    const problems = super.validate(values);
    const [name, action] = this.action(values) ?? ['', {} as Action];
    for (const field of action.needs ?? []) {
      const value = values[field];
      if (!value?.text || (field === 'modulus' && /^0+$/.test(value.text))) problems[field] = `${name} needs it.`;
    }
    return problems;
  }
}

/** The rules of a relabel component. */
export const RULE_CHAIN: ChainKind = {
  noun: 'rule',
  copies: true,
  of: (component) => component.rules,
  children: () => [],
  holds: () => false,
  saved: (data) => data,
  added: ({ comment, code, args = [] }, key) =>
    ({ comment, commentStart: 0, line: 0, start: key, end: key, raw: code, args }),
};
