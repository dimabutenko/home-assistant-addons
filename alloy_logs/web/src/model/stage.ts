import type { ArgData, BlockData, SlotData, StageData } from './api.ts';
import { Block, literal, readableName } from './block.ts';
import type { Grouping, Values } from './block.ts';
import type { ChainKind } from './chain.ts';
import type { BlockDoc } from './doc.ts';
import { emptyOrigin, originNode } from './draft.ts';
import type { Origin } from './draft.ts';
import { BoolField, DecimalField, EnumField, ListField, NumberField, NumberListField, flag, map, needed, number, text } from './fields.ts';
import { RegexField, SelectorField, StringField, stringLiteral } from './fields.ts';
import type { Field } from './fields.ts';
import { docOf } from './settings.ts';
import type { FormDoc, Slots } from './settings.ts';

export { literal } from './block.ts';

/** One stage of loki.process. A type is an entry in STAGES; without a summary of its own it is an UnknownStage. */
export abstract class Stage extends Block<StageData> {
  readonly children: Stage[];

  /** `blocks`: the definitions, for a stage.use among the inner stages. */
  constructor(data: StageData, fields = STAGES[data.type]?.fields, blocks: readonly BlockData[] = []) {
    super(data, fields, STAGES[data.type]?.slots);
    this.children = data.stages.map((stage) => stageWith(blocks, stage));
  }

  get title(): string {
    return readableName(this.data.type);
  }

  protected override get grouping(): Grouping | undefined {
    return STAGES[this.data.type]?.groups;
  }

  get hint(): string {
    return STAGES[this.data.type]?.hint ?? UNKNOWN_HINT;
  }

  /** false: the type is edited as text only. */
  get hasForm(): boolean {
    return !!STAGES[this.data.type]?.fields;
  }

  /** The reason under which Alloy counts the lines this stage drops; undefined: none, or not a literal. */
  dropReason(): string | undefined {
    const reason = (fallback: string) => {
      const arg = this.data.args.find((a) => a.name === 'drop_counter_reason');
      return arg ? stringLiteral(arg.raw) : fallback;
    };
    switch (this.data.type) {
      case 'drop': return reason('drop_stage');
      case 'sampling': return reason('sampling_stage');
      // match takes an empty reason for the default.
      case 'match': return this.value('action') === 'drop' ? reason('match_stage') || 'match_stage' : undefined;
      case 'limit': return this.value('drop') === 'true' ? 'ratelimit_drop_stage' : undefined;
      default: return undefined;
    }
  }

  override validate(values: Values): Record<string, string> {
    return { ...STAGES[this.data.type]?.check?.(values), ...super.validate(values) };
  }
}

export class UnknownStage extends Stage {
  summary(): string {
    return this.data.args.map((a) => a.name).join(', ');
  }
}

/** How many stages of a chain, inner ones included, count their dropped lines under each reason. */
export function dropsByReason(stages: readonly Stage[], out: Record<string, number> = {}): Record<string, number> {
  for (const stage of stages) {
    const reason = stage.dropReason();
    if (reason !== undefined) out[reason] = (out[reason] ?? 0) + 1;
    dropsByReason(stage.children, out);
  }
  return out;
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

  override warnings(values: Values): Record<string, string> {
    return values.action?.text === 'drop' && this.data.stages.length
      ? { action: 'With drop there can be no inner stages: Alloy rejects the file. Delete them first.' }
      : {};
  }
}

/** The field of the stage attribute which every parameter of a definition fills as a whole value, by parameter. */
function filled(stages: readonly StageData[]): Map<string, Field> {
  const found = new Map<string, Field>();
  const walk = (args: readonly ArgData[], fields: readonly Field[] = [], slots: Slots = {}) => args.forEach((arg) => {
    // A nested block begins with its name, an attribute has its value behind it.
    if (arg.nameStart === arg.start) return walk(arg.args ?? [], slots[arg.name]?.fields, slots[arg.name]?.slots);
    const name = /^\$\{(\w+)\}$/.exec(stringLiteral(arg.raw) ?? '')?.[1];
    const field = fields.find((f) => f.name === arg.name);
    if (name && field && !found.has(name)) found.set(name, field);
  });
  const visit = (list: readonly StageData[]) => list.forEach((stage) => {
    walk(stage.args, STAGES[stage.type]?.fields, STAGES[stage.type]?.slots);
    visit(stage.stages);
  });
  visit(stages);
  return found;
}

/** A field per parameter. The definition has no types: a parameter is typed as the attribute it fills, else as text. */
function paramFields(definition: BlockData | undefined): Field[] {
  if (!definition) return [];
  const attributes = filled(definition.stages);
  return definition.params.map((param) => {
    const attribute = attributes.get(param.name);
    const label = param.label || param.name;
    const options = { label, required: param.required, hint: `${label}: the parameter ${param.name} of the block.` };
    if (param.switch) return new BoolField(param.name, { ...options, default: 'false' });
    if (attribute instanceof RegexField) return new RegexField(param.name, { ...options, use: attribute.use });
    if (attribute instanceof SelectorField) return new SelectorField(param.name, options);
    if (attribute instanceof DecimalField) return new DecimalField(param.name, options);
    if (attribute instanceof NumberField) return new NumberField(param.name, options);
    if (attribute instanceof BoolField) return new BoolField(param.name, options);
    return new StringField(param.name, options);
  });
}

/** A place of a reusable block, stage.use. Its values are read from the text; the expansion comes from the backend. */
export class UseStage extends Stage {
  readonly definition?: BlockData;

  constructor(data: StageData, definition?: BlockData) {
    super(data, paramFields(definition));
    this.definition = definition;
  }

  /** false: without a usable definition the place is edited as text. */
  override get hasForm(): boolean {
    return !!this.definition && !this.definition.error;
  }

  override get title(): string {
    return this.definition?.title || this.data.label || 'Block';
  }

  override get hint(): string {
    return 'A reusable block: the add-on puts the stages of its definition here in the config that Alloy runs.';
  }

  summary(): string {
    const labels = new Map(this.definition?.params.map((p) => [p.name, p.label || p.name]));
    return this.data.args.map((a) => `${labels.get(a.name) ?? a.name}: ${literal(a.raw)}`).join(' · ');
  }
}

export const definitionOf = (blocks: readonly BlockData[], label: string | undefined) =>
  blocks.find((block) => block.name === `blocks/${label}.stages`);

/** The name a definition is used by. */
export const blockId = (definition: BlockData) => definition.name.slice('blocks/'.length, -'.stages'.length);

/** The text a place of this block starts from. */
export const useOrigin = (id: string): Origin => emptyOrigin(`stage.use "${id}"`);

interface Declaration extends FormDoc {
  /** The argument of the summary. */
  key?: string;
  cls?: new (data: StageData, fields?: undefined, blocks?: readonly BlockData[]) => Stage;
  /** The names of the fields by the title of their card; absent: one card with all of them. */
  groups?: Grouping;
  /** Where a new stage is offered; only a type with fields has one. */
  group?: 'Parse' | 'Change' | 'Labels' | 'Filter' | 'Metrics';
  /** By field name, a combination of values that Alloy rejects. */
  check?: (values: Values) => Record<string, string>;
  /** The text a new stage starts from, indented with tabs; absent: an empty block. */
  start?: (values: Values) => string | undefined;
}

const source = 'The extracted value that is read. Default: the log line.';
const dropReason = 'The reason under which dropped lines are counted.';
/** The attributes of every metric block, with those of one kind in their place. */
const metric = (...own: Field[]) => [
  needed('name', 'The name of the metric.'),
  ...own,
  text('description', 'The help text of the metric.'),
  text('prefix', 'Put in front of the name. Default: "loki_process_custom_".', 'loki_process_custom_'),
  text('source', 'The extracted value the metric reads. Default: the name of the metric.'),
  text('value', 'The metric changes only when the source is equal to this.'),
  text('max_idle_duration', 'A metric without updates is removed after this time; at least "1s". Default: "5m".', '5m'),
];
const action = (meanings: Record<string, string>) =>
  new EnumField('action', meanings, { required: true, hint: 'What a line does to the metric.' });
const windowsEvent = [
  text('source', 'The extracted value that is read. Default: "message".'),
  flag('drop_invalid_labels', 'Whether fields with invalid label names are left out. Default: false.'),
  flag('overwrite_existing', 'Whether extracted values of the same name are overwritten. Default: false.'),
];
/** A problem at `field` unless one of the attributes is there. */
const oneOf = (values: Values, field: string, ...names: string[]): Record<string, string> =>
  (names.some((name) => values[name]) ? {} : { [field]: `Give ${names.join(' or ')}.` });

export const STAGES: Record<string, Declaration> = {
  cri: {
    group: 'Parse', hint: 'Reads the CRI container log format: time, stream and message.',
    fields: [
      number('max_partial_lines', 'The most partial lines held in memory. Default: 100.', '100'),
      number('max_partial_line_size', 'The longest partial line, in characters. Default: 0.', '0'),
      flag('max_partial_line_size_truncate', 'Whether longer partial lines are cut. Default: false.'),
    ],
  },
  decolorize: { group: 'Change', hint: 'Removes terminal colour codes from the line.', fields: [] },
  docker: { group: 'Parse', hint: 'Reads the Docker JSON log format: time, stream and message.', fields: [] },
  drop: {
    group: 'Filter', hint: 'Drops the lines that meet all the conditions given here.',
    groups: {
      'Which lines': ['source', 'expression', 'value', 'separator'],
      'Age and size': ['older_than', 'longer_than'],
      Counting: ['drop_counter_reason'],
    },
    fields: [
      text('source', 'The extracted value to test. Default: the log line.'),
      new RegexField('expression', { hint: 'A regular expression that must match.' }),
      text('value', 'The source must be exactly this.'),
      text('separator', 'Put between several sources. Default: ";".', ';'),
      text('older_than', 'Drop lines older than this, such as "24h".'),
      text('longer_than', 'Drop lines longer than this size, such as "8KiB".'),
      text('drop_counter_reason', dropReason),
    ],
    check: (values) => ({
      ...oneOf(values, 'source', 'source', 'expression', 'older_than', 'longer_than'),
      ...(values.value && values.expression && { value: 'Give value or expression, not both.' }),
      ...(values.value && !values.source && { value: 'A value needs a source.' }),
    }),
  },
  eventlogmessage: { group: 'Parse', hint: 'Extracts fields from the Message of a Windows event.', fields: windowsEvent },
  geoip: {
    group: 'Parse', hint: 'Looks up where an IP address is, in a MaxMind database.',
    groups: {
      Database: ['db', 'db_type', 'custom_lookups'],
      Input: ['source'],
    },
    fields: [
      needed('db', 'The path of the database file.'),
      needed('source', 'The extracted value that holds the IP address.'),
      new EnumField('db_type', { city: 'A city database.', asn: 'A database of networks.', country: 'A country database.' },
        { hint: 'The kind of the database. Give it or custom_lookups.' }),
      map('custom_lookups', 'Name of an extracted value = JMESPath expression on the database record.'),
    ],
    check: (values) => oneOf(values, 'db_type', 'db_type', 'custom_lookups'),
  },
  json: {
    group: 'Parse', hint: 'Reads the line as JSON and takes values out of it for later stages.',
    groups: {
      Values: ['expressions', 'regex'],
      Input: ['source', 'drop_malformed'],
    },
    fields: [
      map('expressions', 'Name of an extracted value = JMESPath expression that finds it.'),
      new RegexField('regex', { use: 'keys', hint: 'Also take the keys that match this.' }),
      text('source', source),
      flag('drop_malformed', 'Whether lines that are not valid JSON are dropped. Default: false.'),
    ],
    check: (values) => oneOf(values, 'expressions', 'expressions', 'regex'),
  },
  label_drop: {
    key: 'values', group: 'Labels', hint: 'Removes these labels.',
    fields: [new ListField('values', { hint: 'The names of the labels, with commas between them.' })],
  },
  label_keep: {
    group: 'Labels', hint: 'Removes all labels except these.',
    fields: [new ListField('values', { required: true, hint: 'The names of the labels that stay, with commas between them.' })],
  },
  labels: {
    key: 'values', group: 'Labels',
    hint: 'Turns extracted values into labels. Loki indexes labels, so keep the number of different values small.',
    fields: [
      map('values', 'Label name = name of the extracted value; an empty value means the same name.'),
      new EnumField('source_type', {
        extracted: 'Values that earlier stages took out of the line.',
        structured_metadata: 'Values of the structured metadata of the entry.',
      }, { default: 'extracted', hint: 'Where the values come from. Default: extracted.' }),
    ],
  },
  limit: {
    group: 'Filter', hint: 'Limits how many lines per second pass.',
    groups: {
      Rate: ['rate', 'burst', 'drop'],
      'Per label': ['by_label_name', 'max_distinct_labels'],
    },
    fields: [
      new DecimalField('rate', { required: true, hint: 'Lines per second.' }),
      new NumberField('burst', { required: true, hint: 'How many lines may pass at once above the rate.' }),
      flag('drop', 'true: lines above the limit are dropped; false (default): they wait.'),
      text('by_label_name', 'Limit each value of this label on its own.'),
      number('max_distinct_labels', 'The most label values that are tracked. Default: 10000.', '10000'),
    ],
    check: (values): Record<string, string> => (values.by_label_name && values.drop?.text !== 'true' && !values.drop?.expression
      ? { drop: 'With by_label_name, drop must be true.' } : {}),
  },
  logfmt: {
    group: 'Parse', hint: 'Reads the line as logfmt (key=value pairs) and takes values out of it.',
    groups: {
      Values: ['mapping', 'regex'],
      Input: ['source'],
    },
    fields: [
      map('mapping', 'Name of an extracted value = key in the line; an empty value means the same name.'),
      new RegexField('regex', { use: 'keys', hint: 'Also take the keys that match this.' }),
      text('source', source),
    ],
    check: (values) => oneOf(values, 'mapping', 'mapping', 'regex'),
  },
  luhn: {
    group: 'Change', hint: 'Hides numbers that pass the Luhn check, such as payment card numbers.',
    groups: {
      'What is hidden': ['min_length', 'delimiters', 'skip_regex'],
      Replacement: ['replacement'],
      Input: ['source'],
    },
    fields: [
      text('replacement', 'What is written instead. Default: "**REDACTED**".', '**REDACTED**'),
      number('min_length', 'The fewest digits of such a number. Default: 13.', '13'),
      text('delimiters', 'Characters that may stand between the digits.'),
      new RegexField('skip_regex', { use: 'skip', hint: 'Text that matches this is not checked.' }),
      text('source', source),
    ],
  },
  match: {
    cls: MatchStage, key: 'selector', group: 'Filter',
    hint: 'Runs the stages inside it only for the lines that the selector picks, or drops those lines.',
    groups: {
      'Which lines': ['selector'],
      'What happens': ['action', 'drop_counter_reason', 'pipeline_name'],
    },
    fields: [
      new SelectorField('selector', { required: true, hint: 'A LogQL selector such as {job="name"}, with optional line filters.' }),
      new EnumField('action', { keep: 'Run the inner stages on these lines.', drop: 'Drop these lines.' },
        { default: 'keep', hint: 'What happens to the lines that are picked. Default: keep.' }),
      text('drop_counter_reason', 'The reason under which dropped lines are counted. Default: "match_stage".', 'match_stage'),
      text('pipeline_name', 'A name for the inner pipeline.'),
    ],
    // Alloy does not load an empty match that keeps its lines, and none with stages that drops them.
    start: (values) => (values.action?.text === 'drop'
      ? undefined : 'stage.match {\n\n\tstage.label_drop {\n\t\tvalues = ["name"]\n\t}\n}'),
  },
  metrics: {
    group: 'Metrics', hint: 'Builds Prometheus metrics from the lines. The lines stay as they are.',
    fields: [],
    slots: {
      'metric.counter': {
        hint: 'A number that only grows.', repeats: true,
        fields: [
          ...metric(action({ inc: 'Add 1.', add: 'Add the value.' })),
          flag('match_all', 'Count every line without looking at the source. Default: false.'),
          flag('count_entry_bytes', 'Count the bytes of the lines. Default: false.'),
        ],
        warn: (values): Record<string, string> => ({
          ...(values.match_all?.text === 'true' && values.value && { value: 'Alloy rejects a value together with match_all.' }),
          ...(values.count_entry_bytes?.text === 'true' && values.match_all?.text !== 'true' && values.action?.text !== 'add'
            && { count_entry_bytes: 'Alloy needs match_all or the action add for this.' }),
        }),
      },
      'metric.gauge': {
        hint: 'A number that goes up and down.', repeats: true,
        fields: metric(action({ set: 'Take the value.', inc: 'Add 1.', dec: 'Subtract 1.', add: 'Add the value.', sub: 'Subtract the value.' })),
      },
      'metric.histogram': {
        hint: 'Counts how the values spread over ranges.', repeats: true,
        fields: metric(new NumberListField('buckets', { required: true, hint: 'The upper limits of the ranges, with commas between them.' })),
      },
    },
  },
  multiline: {
    key: 'firstline', group: 'Parse', hint: 'Joins several lines into one entry, for example a stack trace.',
    groups: {
      'Start of an entry': ['firstline'],
      Limits: ['max_lines', 'max_wait_time', 'trim_newlines'],
    },
    fields: [
      new RegexField('firstline', { use: 'firstline', required: true, hint: 'A regular expression that finds the first line of an entry.' }),
      number('max_lines', 'The most lines in one entry. Default: 128.', '128'),
      text('max_wait_time', 'The longest wait for more lines. Default: "3s".', '3s'),
      flag('trim_newlines', 'Whether line breaks at the end of each line are removed. Default: true.', 'true'),
    ],
  },
  output: {
    group: 'Change', hint: 'Replaces the log line with an extracted value.',
    fields: [needed('source', 'The extracted value that becomes the line.')],
  },
  pack: {
    group: 'Change', hint: 'Puts labels and extracted values into the line, as JSON.',
    fields: [
      new ListField('labels', { required: true, hint: 'The labels and extracted values that are packed, with commas between them.' }),
      flag('ingest_timestamp', 'Whether the entry gets the time of packing. Default: true.', 'true'),
    ],
  },
  pattern: {
    group: 'Parse', hint: 'Takes values out of the line with a LogQL pattern.',
    fields: [
      needed('pattern', 'The pattern; at least one <name> part.'),
      text('source', source),
      flag('labels_from_groups', 'Whether the named parts also become labels. Default: false.'),
    ],
  },
  regex: {
    key: 'expression', group: 'Parse', hint: 'Takes values out of the line with a regular expression.',
    fields: [
      new RegexField('expression', {
        use: 'extract', required: true,
        hint: 'A regular expression (RE2) with named groups (?P<name>...); each group becomes an extracted value.',
      }),
      text('source', 'The extracted value that is read. Default: the log line.'),
      flag('labels_from_groups', 'Whether the named groups also become labels. Default: false.'),
    ],
  },
  replace: {
    key: 'expression', group: 'Change', hint: 'Changes parts of the line, for example to hide a secret.',
    fields: [
      new RegexField('expression', {
        use: 'replace', required: true, hint: 'A regular expression (RE2); what its groups in parentheses match is replaced.',
      }),
      new StringField('replace', { emptyAllowed: true, hint: 'The new text. Without it the matched part is removed.' }),
      text('source', 'The extracted value that is read and written back. Default: the log line.'),
    ],
  },
  sampling: {
    group: 'Filter', hint: 'Lets only a random share of the lines pass.',
    fields: [
      new DecimalField('rate', { required: true, hint: 'The share that passes, from 0 to 1.' }, 1),
      text('drop_counter_reason', dropReason),
    ],
  },
  split_json: {
    group: 'Parse', hint: 'Splits a JSON array into one entry per element.',
    fields: [text('source', 'The extracted value that is split. Default: the log line.')],
  },
  static_labels: {
    key: 'values', group: 'Labels', hint: 'Adds labels with fixed values.',
    fields: [map('values', 'Label name = value.')],
  },
  structured_metadata: {
    key: 'values', group: 'Labels',
    hint: 'Attaches extracted values to the entry without indexing them, for values that differ a lot.',
    fields: [
      map('values', 'Name = name of the extracted value; an empty value means the same name.'),
      new RegexField('regex', { use: 'keys', hint: 'Also attach the extracted values that match this.' }),
    ],
  },
  structured_metadata_drop: {
    group: 'Labels', hint: 'Removes structured metadata.',
    fields: [new ListField('values', { required: true, hint: 'The names to remove, with commas between them.' })],
  },
  template: {
    key: 'source', group: 'Change', hint: 'Builds or changes an extracted value with a Go template.',
    fields: [
      new StringField('source', { required: true, hint: 'The extracted value; it is created if missing.' }),
      new StringField('template', { required: true, hint: 'The template; .Value is the current value.' }),
    ],
  },
  tenant: {
    group: 'Labels', hint: 'Sets the Loki tenant of the entry. Give one of the three settings.',
    fields: [
      text('label', 'Take it from this label.'),
      text('source', 'Take it from this extracted value.'),
      text('value', 'A fixed tenant id.'),
    ],
    check: (values): Record<string, string> => ([values.label, values.source, values.value].filter(Boolean).length === 1
      ? {} : { label: 'Give exactly one of label, source and value.' }),
  },
  timestamp: {
    group: 'Change', hint: 'Sets the time of the entry from an extracted value.',
    groups: {
      Reading: ['source', 'format', 'fallback_formats', 'location'],
      'When it goes wrong': ['action_on_failure', 'action_on_duplicate_timestamp'],
    },
    fields: [
      needed('source', 'The extracted value that is read.'),
      needed('format', 'The format of the time, such as "RFC3339" or "Unix".'),
      new ListField('fallback_formats', { hint: 'Formats that are tried when format fails, with commas between them.' }),
      text('location', 'The time zone, such as "Europe/Berlin".'),
      new EnumField('action_on_failure', { fudge: 'Use the time of the previous entry.', skip: 'Keep the time the entry has.' },
        { default: 'fudge', hint: 'When the time cannot be read. Default: fudge.' }),
      new EnumField('action_on_duplicate_timestamp', { fudge: 'Move it a little later.', keep: 'Leave it as it is.' },
        { default: 'fudge', hint: 'When two entries have the same time. Default: fudge.' }),
    ],
  },
  truncate: {
    group: 'Change', hint: 'Cuts values that are too long.',
    fields: [],
    slots: {
      rule: {
        hint: 'One limit.', required: true, repeats: true,
        fields: [
          needed('limit', 'The longest length, such as "8KiB".'),
          new EnumField('source_type', {
            line: 'The log line.', label: 'Labels.', structured_metadata: 'Structured metadata.', extracted: 'Extracted values.',
          }, { default: 'line', hint: 'What is cut. Default: line.' }),
          new ListField('sources', { hint: 'The names to cut, with commas between them. Default: all.' }),
          text('suffix', 'Added to a value that was cut.'),
        ],
        warn: (values): Record<string, string> => (values.sources && (values.source_type?.text ?? 'line') === 'line'
          ? { sources: 'Alloy rejects sources with the source_type line.' } : {}),
      },
    },
  },
  windowsevent: { group: 'Parse', hint: 'Extracts the fields of a Windows event.', fields: windowsEvent },
};

/** The stage blocks as they are written, for a loki.process and for a stage.match. */
export const STAGE_BLOCKS: Record<string, BlockDoc> =
  Object.fromEntries(Object.entries(STAGES).map(([type, declaration]) => [`stage.${type}`, docOf(declaration)]));
STAGE_BLOCKS['stage.match'].blocks = STAGE_BLOCKS;

const UNKNOWN_HINT = 'A step of loki.process: each entry passes the stages from top to bottom.';

/** A stage of a page which knows the definitions of reusable blocks. */
export const stageWith = (blocks: readonly BlockData[], data: StageData): Stage => {
  if (data.type === 'use') return new UseStage(data, definitionOf(blocks, data.label));
  const declaration = STAGES[data.type];
  if (declaration?.cls) return new declaration.cls(data, undefined, blocks);
  if (declaration?.key) return new SingleValueStage(data, declaration.key);
  return new UnknownStage(data);
};

/** A stage of a page without the definitions of reusable blocks. */
export const createStage = (data: StageData): Stage => stageWith([], data);

/** The text a new stage of this type starts from, in the indent step of the file. */
export function newOrigin(type: string, values: Values, unit: string): Origin {
  const start = STAGES[type].start?.(values);
  return start ? { code: start.replace(/^\t+/gm, (tabs) => unit.repeat(tabs.length)), args: [] } : emptyOrigin(`stage.${type}`);
}

/** The stage of a text that is not in a file yet; `blocks`: the definitions, for a stage.use. */
export const draftStage = (type: string, origin: Origin, blocks: readonly BlockData[] = []) => stageWith(blocks,
  { ...originNode(origin), type, stages: [], label: /^stage\.use "(\w+)"/.exec(origin.code)?.[1] });

/** A slot of a stage.use as a stage which holds its own stages. */
const slotStage = (slot: Omit<SlotData, 'name'>, name: string): StageData => ({ ...slot, type: 'slot', label: name });

const slotsOf = (data: StageData) => (data.slots ?? []).map((slot) => slotStage(slot, slot.name));

const offeredSlot = (name: string, key: number, stages: StageData[]): StageData =>
  slotStage({ comment: '', commentStart: 0, line: 0, start: key, end: key, raw: '', args: [], stages }, name);

/** The `//` lines at the start of a text. */
const leadingComment = (code: string) =>
  (/^(?:\s*\/\/.*\n)*/.exec(code)![0].match(/\/\/.*/g) ?? []).map((line) => line.slice(2).trim()).join('\n');

/** The stages of a loki.process; those of a stage.match are a chain of their own, and so are the slots of a stage.use. */
export const STAGE_CHAIN: ChainKind = {
  noun: 'stage',
  copies: false,
  of: (component) => component.stages,
  children: (data) => ((data as StageData).type === 'use' ? slotsOf(data as StageData) : (data as StageData).stages),
  // A stage.slot of a definition is a stage; the slot of a place holds stages.
  holds: (data) => (data as StageData).type === 'match'
    || ((data as StageData).type === 'slot' && !(data as StageData).raw.startsWith('stage.')),
  saved: (data, children) => {
    const stage = data as StageData;
    return (stage.type === 'use' ? { ...stage, slots: (children as StageData[]).map((c) => ({ ...c, name: c.label! })) }
      : { ...stage, stages: children }) as StageData;
  },
  added: ({ comment, code }, key): StageData => ({
    type: /^\s*stage\.(\w+)/m.exec(code)?.[1] ?? 'new', label: /^\s*stage\.use\s+"(\w+)"/m.exec(code)?.[1],
    comment: comment || leadingComment(code), commentStart: 0, line: 0, start: key, end: key, raw: code, args: [], stages: [],
  }),
  offered: (name, key, children) => offeredSlot(name, key, children as StageData[]),
};
