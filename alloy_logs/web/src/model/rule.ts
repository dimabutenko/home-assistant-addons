// One `rule` block of the relabel components.
import type { NodeData } from './api.ts';
import { Block, literal, readableName } from './block.ts';
import type { Values } from './block.ts';
import type { ChainKind } from './chain.ts';
import type { BlockDoc } from './doc.ts';
import { EnumField, ListField, NumberField, RegexField, StringField } from './fields.ts';

interface Action {
  hint: string;
  /** The fields besides `action` that may differ from their default; absent: all of them. */
  allows?: readonly string[];
  /** The fields that must be set. */
  needs?: readonly string[];
}

const COPY = { allows: ['source_labels', 'separator', 'regex', 'modulus', 'target_label'], needs: ['target_label'] };
const EQUAL = { allows: ['source_labels', 'target_label'], needs: ['target_label'] };
const NAMES = { allows: ['regex'] };

/** From `Validate()` in internal/component/common/relabel/relabel.go of Alloy v1.23.0. */
const ACTIONS: Record<string, Action> = {
  replace: {
    needs: ['target_label'],
    hint: 'If regex matches the source values, write replacement into target_label.',
  },
  keep: { hint: 'Keep only the entries whose source values match regex; drop all others.' },
  drop: { hint: 'Drop the entries whose source values match regex.' },
  keepequal: { ...EQUAL, hint: 'Keep only the entries whose source values are equal to the value of target_label.' },
  dropequal: { ...EQUAL, hint: 'Drop the entries whose source values are equal to the value of target_label.' },
  hashmod: {
    needs: ['target_label', 'modulus'],
    hint: 'Hash the source values and write the remainder of the division by modulus into target_label, to split entries into groups.',
  },
  labelmap: { hint: 'Every label whose name matches regex is copied to the name that replacement builds from the match.' },
  labeldrop: { ...NAMES, hint: 'Remove the labels whose name matches regex.' },
  labelkeep: { ...NAMES, hint: 'Remove all labels except those whose name matches regex.' },
  lowercase: { ...COPY, hint: 'Write the source values in lower case into target_label.' },
  uppercase: { ...COPY, hint: 'Write the source values in upper case into target_label.' },
};

export const RULE_HINT = 'One step of relabeling. The rules run from top to bottom, each on the labels the one above left.';

export const RULE_FIELDS = [
  new EnumField('action', Object.fromEntries(Object.entries(ACTIONS).map(([name, a]) => [name, a.hint])), {
    default: 'replace', hint: 'What the rule does. Default: replace.',
  }),
  new ListField('source_labels', {
    hint: 'The labels whose values the rule reads, joined with separator. Names that begin with __ are temporary '
      + 'and are removed after the rules.',
  }),
  new StringField('separator', {
    default: ';', emptyAllowed: true, hint: 'Put between the values of source_labels when they are joined. Default: ";".',
  }),
  new RegexField('regex', {
    default: '(.*)',
    wholeValue: true,
    hint: 'A regular expression (RE2) that the joined value, or a label name, must match. Default: "(.*)", everything.',
  }),
  new StringField('target_label', { hint: 'The label the result is written into.' }),
  new StringField('replacement', {
    default: '$1', emptyAllowed: true,
    hint: 'The new value; $1 is the first group in parentheses of regex. Default: "$1".',
  }),
  new NumberField('modulus', { hint: 'For hashmod: the number of groups.' }),
];

export const RULE_DOC: BlockDoc = {
  hint: RULE_HINT,
  attrs: Object.fromEntries(RULE_FIELDS.map((f) => [f.name, f.hint])),
};

/** The hints of the actions, by name. */
export const ACTION_HINTS = (RULE_FIELDS[0] as EnumField).choices;

export class Rule extends Block {
  constructor(data: NodeData) {
    super(data, RULE_FIELDS);
  }

  protected override get grouping() {
    return {
      Action: ['action'],
      Source: ['source_labels', 'separator'],
      Match: ['regex', 'modulus'],
      Result: ['target_label', 'replacement'],
    };
  }

  private get name(): string {
    return this.value('action') || 'replace';
  }

  get title(): string {
    return readableName(this.name);
  }

  /** What its action does; for an unknown one, what a rule is. */
  get hint(): string {
    return ACTIONS[this.name]?.hint ?? RULE_HINT;
  }

  summary(): string {
    const raw = (name: string) => this.data.args.find((a) => a.name === name)?.raw;
    const sources = raw('source_labels');
    const list = sources && (RULE_FIELDS[1].read(sources).expression ? literal(sources) : RULE_FIELDS[1].read(sources).text);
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
