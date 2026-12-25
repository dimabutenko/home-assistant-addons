import type { StageData } from './api.ts';
import { Block } from './block.ts';
import type { Values } from './block.ts';
import type { ChainKind } from './chain.ts';
import type { BlockDoc } from './doc.ts';
import { emptyOrigin, originNode } from './draft.ts';
import type { Origin } from './draft.ts';
import { EnumField, ListField, flag, map, number, text } from './fields.ts';
import { StringField } from './fields.ts';
import { docOf } from './settings.ts';
import type { FormDoc } from './settings.ts';

export { literal } from './block.ts';

/** One stage of loki.process. A type is an entry in STAGES; without a summary of its own it is an UnknownStage. */
export abstract class Stage extends Block<StageData> {
  readonly children: Stage[];

  constructor(data: StageData) {
    super(data, STAGES[data.type]?.fields);
    this.children = data.stages.map(createStage);
  }

  get title(): string {
    return `stage.${this.data.type}`;
  }

  get hint(): string {
    return STAGES[this.data.type]?.hint ?? UNKNOWN_HINT;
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

  override warnings(values: Values): Record<string, string> {
    return values.action?.text === 'drop' && this.data.stages.length
      ? { action: 'With drop there can be no inner stages: Alloy rejects the file. Delete them first.' }
      : {};
  }
}

interface Declaration extends FormDoc {
  /** The argument of the summary. */
  key?: string;
  cls?: new (data: StageData) => Stage;
  /** Where a new stage is offered; only a type with fields has one. */
  group?: 'Parse' | 'Change' | 'Labels' | 'Filter';
  /** The text a new stage starts from, indented with tabs; absent: an empty block. */
  start?: (values: Values) => string | undefined;
}

const source = 'The extracted value that is read. Default: the log line.';
const extracted = 'The extracted value that is read.';
const dropReason = 'The reason under which dropped lines are counted.';
const metric = {
  name: 'The name of the metric.',
  description: 'The help text of the metric.',
  prefix: 'Put in front of the name. Default: "loki_process_custom_".',
  source: 'The extracted value the metric reads. Default: the name of the metric.',
  value: 'The metric changes only when the source is equal to this.',
  max_idle_duration: 'A metric without updates is removed after this time. Default: "5m".',
};
const windowsEvent = {
  source: 'The extracted value that is read. Default: "message".',
  drop_invalid_labels: 'Whether fields with invalid label names are left out. Default: false.',
  overwrite_existing: 'Whether extracted values of the same name are overwritten. Default: false.',
};

export const STAGES: Record<string, Declaration> = {
  cri: {
    hint: 'Reads the CRI container log format: time, stream and message.',
    attrs: {
      max_partial_lines: 'The most partial lines held in memory. Default: 100.',
      max_partial_line_size: 'The longest partial line, in characters. Default: 0.',
      max_partial_line_size_truncate: 'Whether longer partial lines are cut. Default: false.',
    },
  },
  decolorize: { hint: 'Removes terminal colour codes from the line.' },
  docker: { hint: 'Reads the Docker JSON log format: time, stream and message.' },
  drop: {
    hint: 'Drops the lines that meet all the conditions given here.',
    attrs: {
      source: 'The extracted values to test. Default: the log line.',
      expression: 'A regular expression that must match.',
      value: 'The source must be exactly this.',
      separator: 'Put between several sources. Default: ";".',
      older_than: 'Drop lines older than this.',
      longer_than: 'Drop lines longer than this size.',
      drop_counter_reason: dropReason,
    },
  },
  eventlogmessage: { hint: 'Extracts fields from the Message of a Windows event.', attrs: windowsEvent },
  geoip: {
    hint: 'Looks up where an IP address is, in a MaxMind database.',
    attrs: {
      db: 'The path of the database file.',
      source: 'The extracted value that holds the IP address.',
      db_type: '"city", "asn" or "country".',
      custom_lookups: 'Own JMESPath expressions on the database record.',
    },
  },
  json: {
    hint: 'Reads the line as JSON and takes values out of it for later stages.',
    attrs: {
      expressions: 'Name of an extracted value = JMESPath expression that finds it.',
      regex: 'Also take the keys that match this.',
      source,
      drop_malformed: 'Whether lines that are not valid JSON are dropped. Default: false.',
    },
  },
  label_drop: {
    key: 'values', group: 'Labels', hint: 'Removes these labels.',
    fields: [new ListField('values', { hint: 'The names of the labels, with commas between them.' })],
  },
  label_keep: { hint: 'Removes all labels except these.', attrs: { values: 'The names of the labels that stay.' } },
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
    hint: 'Limits how many lines per second pass.',
    attrs: {
      rate: 'Lines per second.',
      burst: 'How many lines may pass at once above the rate.',
      drop: 'true: lines above the limit are dropped; false (default): they wait.',
      by_label_name: 'Limit each value of this label on its own.',
      max_distinct_labels: 'The most label values that are tracked. Default: 10000.',
    },
  },
  logfmt: {
    hint: 'Reads the line as logfmt (key=value pairs) and takes values out of it.',
    attrs: {
      mapping: 'Name of an extracted value = key in the line; "" means the same name.',
      regex: 'Also take the keys that match this.',
      source,
    },
  },
  luhn: {
    hint: 'Hides numbers that pass the Luhn check, such as payment card numbers.',
    attrs: {
      replacement: 'What is written instead. Default: "**REDACTED**".',
      min_length: 'The fewest digits of such a number. Default: 13.',
      delimiters: 'Characters that may stand between the digits.',
      skip_regex: 'Text that matches this is not checked.',
      source,
    },
  },
  match: {
    cls: MatchStage, key: 'selector', group: 'Filter',
    hint: 'Runs the stages inside it only for the lines that the selector picks, or drops those lines.',
    fields: [
      new StringField('selector', { required: true, hint: 'A LogQL selector such as {job="name"}, with optional line filters.' }),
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
    hint: 'Builds Prometheus metrics from the lines. The lines stay as they are.',
    blocks: {
      'metric.counter': {
        hint: 'A number that only grows.',
        attrs: {
          ...metric,
          action: '"inc" adds 1, "add" adds the value.',
          match_all: 'Count every line without looking at the source. Default: false.',
          count_entry_bytes: 'Count the bytes of the lines. Default: false.',
        },
      },
      'metric.gauge': {
        hint: 'A number that goes up and down.',
        attrs: { ...metric, action: '"inc", "dec", "set", "add" or "sub".' },
      },
      'metric.histogram': {
        hint: 'Counts how the values spread over ranges.',
        attrs: { ...metric, buckets: 'The upper limits of the ranges.' },
      },
    },
  },
  multiline: {
    key: 'firstline', group: 'Parse', hint: 'Joins several lines into one entry, for example a stack trace.',
    fields: [
      new StringField('firstline', { required: true, hint: 'A regular expression that finds the first line of an entry.' }),
      number('max_lines', 'The most lines in one entry. Default: 128.', '128'),
      text('max_wait_time', 'The longest wait for more lines. Default: "3s".', '3s'),
      flag('trim_newlines', 'Whether line breaks at the end of each line are removed. Default: true.', 'true'),
    ],
  },
  output: { hint: 'Replaces the log line with an extracted value.', attrs: { source: 'The extracted value that becomes the line.' } },
  pack: {
    hint: 'Puts labels and extracted values into the line, as JSON.',
    attrs: {
      labels: 'What is packed.',
      ingest_timestamp: 'Whether the entry gets the time of packing. Default: true.',
    },
  },
  pattern: {
    hint: 'Takes values out of the line with a LogQL pattern.',
    attrs: {
      pattern: 'The pattern; at least one <name> part.',
      source,
      labels_from_groups: 'Whether the named parts also become labels. Default: false.',
    },
  },
  regex: {
    key: 'expression', group: 'Parse', hint: 'Takes values out of the line with a regular expression.',
    fields: [
      new StringField('expression', {
        required: true,
        hint: 'A regular expression (RE2) with named groups (?P<name>...); each group becomes an extracted value.',
      }),
      text('source', 'The extracted value that is read. Default: the log line.'),
      flag('labels_from_groups', 'Whether the named groups also become labels. Default: false.'),
    ],
  },
  replace: {
    key: 'expression', group: 'Change', hint: 'Changes parts of the line, for example to hide a secret.',
    fields: [
      new StringField('expression', {
        required: true, hint: 'A regular expression (RE2); what its groups in parentheses match is replaced.',
      }),
      new StringField('replace', { emptyAllowed: true, hint: 'The new text. Without it the matched part is removed.' }),
      text('source', 'The extracted value that is read and written back. Default: the log line.'),
    ],
  },
  sampling: {
    hint: 'Lets only a random share of the lines pass.',
    attrs: { rate: 'The share that passes, from 0 to 1.', drop_counter_reason: dropReason },
  },
  split_json: { hint: 'Splits a JSON array into one entry per element.', attrs: { source: 'What is split.' } },
  static_labels: {
    key: 'values', group: 'Labels', hint: 'Adds labels with fixed values.',
    fields: [map('values', 'Label name = value.')],
  },
  structured_metadata: {
    key: 'values', group: 'Labels',
    hint: 'Attaches extracted values to the entry without indexing them, for values that differ a lot.',
    fields: [
      map('values', 'Name = name of the extracted value; an empty value means the same name.'),
      text('regex', 'Also attach the extracted values that match this.'),
    ],
  },
  structured_metadata_drop: { hint: 'Removes structured metadata.', attrs: { values: 'The names to remove.' } },
  template: {
    key: 'source', group: 'Change', hint: 'Builds or changes an extracted value with a Go template.',
    fields: [
      new StringField('source', { required: true, hint: 'The extracted value; it is created if missing.' }),
      new StringField('template', { required: true, hint: 'The template; .Value is the current value.' }),
    ],
  },
  tenant: {
    hint: 'Sets the Loki tenant of the entry. Give one of the three settings.',
    attrs: { label: 'Take it from this label.', source: 'Take it from this extracted value.', value: 'A fixed tenant id.' },
  },
  timestamp: {
    hint: 'Sets the time of the entry from an extracted value.',
    attrs: {
      source: extracted,
      format: 'The format of the time, such as "RFC3339" or "Unix".',
      fallback_formats: 'Formats that are tried when format fails.',
      location: 'The time zone, such as "Europe/Berlin".',
      action_on_failure: 'When the time cannot be read: "fudge" (default) or "skip".',
      action_on_duplicate_timestamp: 'When two entries have the same time. Default: "fudge".',
    },
  },
  truncate: {
    hint: 'Cuts values that are too long.',
    blocks: {
      rule: {
        hint: 'One limit.',
        attrs: {
          limit: 'The longest length.',
          source_type: 'What is cut. Default: "line".',
          sources: 'The names to cut. Default: all.',
          suffix: 'Added to a value that was cut.',
        },
      },
    },
  },
  windowsevent: { hint: 'Extracts the fields of a Windows event.', attrs: windowsEvent },
};

/** The stage blocks as they are written, for a loki.process and for a stage.match. */
export const STAGE_BLOCKS: Record<string, BlockDoc> =
  Object.fromEntries(Object.entries(STAGES).map(([type, declaration]) => [`stage.${type}`, docOf(declaration)]));
STAGE_BLOCKS['stage.match'].blocks = STAGE_BLOCKS;

const UNKNOWN_HINT = 'A step of loki.process: each entry passes the stages from top to bottom.';

export function createStage(data: StageData): Stage {
  const declaration = STAGES[data.type];
  if (!declaration) return new UnknownStage(data);
  if (declaration.cls) return new declaration.cls(data);
  return declaration.key ? new SingleValueStage(data, declaration.key) : new UnknownStage(data);
}

/** The text a new stage of this type starts from, in the indent step of the file. */
export function newOrigin(type: string, values: Values, unit: string): Origin {
  const start = STAGES[type].start?.(values);
  return start ? { code: start.replace(/^\t+/gm, (tabs) => unit.repeat(tabs.length)), args: [] } : emptyOrigin(`stage.${type}`);
}

/** The stage of a text that is not in a file yet. */
export const draftStage = (type: string, origin: Origin) => createStage({ ...originNode(origin), type, stages: [] });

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
