// The top-level components. A type is a declaration: what it is for its card, its settings and, if it has a page, its class.
import type { ComponentData } from './api.ts';
import { Block } from './block.ts';
import type { Grouping, Values } from './block.ts';
import type { ChainKind } from './chain.ts';
import type { BlockDoc } from './doc.ts';
import { ForwardField, NumberField, ReferenceField, StringField, TakeField } from './fields.ts';
import type { Signal } from './fields.ts';
import type { Kind } from './kinds.ts';
import { RULE_CHAIN, RULE_DOC } from './rule.ts';
import { docOf, startForm } from './settings.ts';
import type { Form, FormDoc } from './settings.ts';
import { SERVERS, unreachable } from './serverSettings.ts';
import { API_FIELDS, ENDPOINTS, JOURNAL_FIELDS, JOURNAL_SLOTS, LISTENERS, WRITE_FIELDS } from './settingsTypes.ts';
import { HTTP_CLIENT } from './clientSettings.ts';
import { DOCKER_DISCOVERY, DOCKER_READER, FILE_FINDER, FILE_READER } from './sourceSettings.ts';
import { STAGE_BLOCKS, STAGE_CHAIN } from './stage.ts';
import { writeBlock } from './write.ts';

interface Declaration extends FormDoc {
  kind: Kind;
  title: string;
  cls?: typeof ComponentBlock;
  /** The cards of its form. */
  groups?: Grouping;
  /** A component of the type can be created; the attributes its form starts with, as Alloy text. */
  create?: Record<string, string>;
  /** By export name, what other components can take from it or send to it. */
  offers?: Readonly<Record<string, Signal>>;
}

/** The page that opens for a component, `#/<page>/<id>`; without one, its text is shown in the side panel. */
export type Page = 'process' | 'rules';

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export class ComponentBlock extends Block<ComponentData> {
  private readonly declaration: Declaration;

  constructor(data: ComponentData, declaration: Declaration) {
    super(data, declaration.fields, declaration.slots);
    this.declaration = declaration;
  }

  protected override get grouping(): Grouping | undefined {
    return this.declaration.groups;
  }

  get title(): string {
    return this.declaration.title;
  }

  get hint(): string {
    return this.declaration.hint;
  }

  get kind(): Kind {
    return this.declaration.kind;
  }

  /** false: nothing is declared about the type. */
  get known(): boolean {
    return Object.hasOwn(TYPES, this.data.name);
  }

  /** The form a new component of the type starts with; undefined: it cannot be created. */
  get initial(): Form | undefined {
    const { create } = this.declaration;
    if (!create) return undefined;
    const values = this.fields.flatMap((f) => (f.name in create ? [[f.name, f.read(create[f.name])]] : []));
    return startForm(this, Object.fromEntries(values));
  }

  get configurable(): boolean {
    return this.fields.length > 0 || Object.keys(this.slots).length > 0;
  }

  /** By slot name, why a block that is not there should be. */
  get missing(): Readonly<Record<string, string>> {
    return this.declaration.missing ?? {};
  }

  /** The export that carries the signal; undefined: it has none. */
  portOf(signal: Signal): string | undefined {
    return Object.entries(this.declaration.offers ?? {}).find(([, carried]) => carried === signal)?.[0];
  }

  /** The attributes that connect it to other components. */
  get references(): ReferenceField[] {
    return this.fields.filter((f) => f instanceof ReferenceField);
  }

  /** What the attribute names now; undefined: an expression that stays text. */
  refsIn(field: ReferenceField): string[] | undefined {
    const raw = this.data.args.find((a) => a.name === field.name)?.raw;
    return raw === undefined ? [] : field.refs(raw);
  }

  get page(): Page | undefined {
    return undefined;
  }

  /** The ordered child blocks that its page shows and changes. */
  get chain(): ChainKind | undefined {
    return undefined;
  }

  /** What it contains, for its card. */
  count(): string {
    return '';
  }

  override warnings(values: Values): Record<string, string> {
    return this.declaration.warn?.(values) ?? {};
  }

  summary(): string {
    return this.fields
      .map((f) => [f.name, this.value(f.name)])
      .filter(([, value]) => value)
      .map(([name, value]) => `${name} = ${value}`)
      .join('  ');
  }
}

export class ProcessComponent extends ComponentBlock {
  override get page(): Page {
    return 'process';
  }

  override get chain(): ChainKind {
    return STAGE_CHAIN;
  }

  override count(): string {
    return count(this.data.stages.length, 'stage');
  }
}

/** An ordered list of rules. */
export class RelabelComponent extends ComponentBlock {
  override get page(): Page {
    return 'rules';
  }

  override get chain(): ChainKind {
    return RULE_CHAIN;
  }

  override count(): string {
    return count(this.data.rules.length, 'rule');
  }
}

/** Its two caches exclude each other. */
export class PrometheusRelabelComponent extends RelabelComponent {
  override validate(values: Values): Record<string, string> {
    const problems = super.validate(values);
    const size = values.max_cache_size;
    const ttl = values.cache_ttl;
    if (size?.expression || ttl?.expression) return problems;
    const bySize = !size || !/^0+$/.test(size.text);
    const byTime = !!ttl && !/^0[a-z]*$/.test(ttl.text);
    if (bySize === byTime) problems.cache_ttl = 'Exactly one of max_cache_size and cache_ttl must be non-zero.';
    return problems;
  }
}

const forwardHint = {
  required: true,
  hint: 'Where the log lines go next: the receivers of other blocks. [] sends them nowhere, as in a block of rules that '
    + 'a source applies itself.',
};
const forwardLogs = new ForwardField('forward_to', 'logs', forwardHint);
const forwardMetrics = new ForwardField('forward_to', 'metrics', forwardHint);
const relabelRules = new TakeField('relabel_rules', 'rules', {
  hint: 'The rules this source applies to its labels before it sends a line, taken from a Label Rules block. Default: none.',
});
const targets = new TakeField('targets', 'targets', { required: true, hint: 'The list of targets this block works on.' });

/** The attributes that mean the same in every type. */
export const COMMON_ATTRS: Record<string, string> =
  Object.fromEntries([forwardLogs, relabelRules, targets].map((f) => [f.name, f.hint]));

/** The card of the attributes that connect a block to others. */
const connections = (...names: string[]) => ({ Connections: names });
const FORWARD = connections('forward_to');
/** The card of the connections of a source that accepts `relabel_rules`, then its own cards. */
const ruled = (groups: Grouping = {}) => ({ ...connections('forward_to', 'relabel_rules'), ...groups });
const names = (fields: readonly { name: string }[]) => fields.map((f) => f.name);

const cacheSize = (value: string) => new NumberField('max_cache_size', {
  default: value, hint: `How many results of the rules are remembered to save work. Default: ${value}.`,
});


/** A source that only sends on what it reads. */
const sends = (title: string, hint: string): Declaration => ({ kind: 'source', title, hint, fields: [forwardLogs], groups: FORWARD });

/** Such a source that reads what a list of targets names. */
const reads = (title: string, hint: string): Declaration => ({
  kind: 'source', title, hint, fields: [forwardLogs, targets], groups: connections('forward_to', 'targets'),
});

/** The sources that accept `relabel_rules` (`alloy validate` of v1.23.0). */
const withRules = (title: string, hint: string, doc: Omit<FormDoc, 'hint'> = {}, groups?: Grouping): Declaration =>
  ({ kind: 'source', title, hint, ...doc, fields: [forwardLogs, relabelRules, ...doc.fields ?? []], groups: ruled(groups) });

/** A type that can be created: `attrs` is what its form starts with. */
const creatable = (declaration: Declaration, create: Record<string, string> = { forward_to: '[]' }): Declaration =>
  ({ ...declaration, create });

const TYPES: Record<string, Declaration> = {
  'discovery.docker': creatable({
    kind: 'source', title: 'Docker Discovery', hint: 'Finds the running Docker containers: targets for other blocks.',
    offers: { targets: 'targets' }, ...DOCKER_DISCOVERY,
    groups: {
      Docker: ['host', 'port', 'refresh_interval', 'host_networking_host', 'match_first_network'],
      'HTTP client': names(HTTP_CLIENT.fields!),
    },
  }, {}),
  'discovery.relabel': {
    kind: 'rules', title: 'Target Rules', cls: RelabelComponent, fields: [targets], groups: connections('targets'),
    offers: { output: 'targets', rules: 'rules' },
    hint: 'Changes the labels of discovered targets with a list of rules, before something reads them.',
    blocks: { rule: RULE_DOC },
  },
  'loki.echo': {
    kind: 'output', title: 'Console Output', hint: 'Prints the log lines to the output of Alloy, for testing.',
    offers: { receiver: 'logs' },
  },
  'loki.enrich': {
    kind: 'processing', title: 'Enricher', hint: 'Adds labels to log lines from a matching discovered target.',
    fields: [forwardLogs, targets], offers: { receiver: 'logs' }, groups: connections('forward_to', 'targets'),
  },
  'loki.process': {
    kind: 'processing', title: 'Processor', cls: ProcessComponent, fields: [forwardLogs], groups: FORWARD, create: { forward_to: '[]' },
    offers: { receiver: 'logs' },
    hint: 'Changes, filters and labels log lines in a chain of stages, then sends them on.',
    blocks: STAGE_BLOCKS,
  },
  'loki.relabel': {
    kind: 'rules', title: 'Label Rules', cls: RelabelComponent,
    hint: 'Changes the labels of log entries with a list of rules. It either receives lines and sends them on, or a source '
      + 'takes its rules and applies them itself.',
    fields: [forwardLogs, cacheSize('10000')],
    groups: { ...FORWARD, Cache: ['max_cache_size'] },
    blocks: { rule: RULE_DOC },
    create: { forward_to: '[]' }, offers: { receiver: 'logs', rules: 'rules' },
  },
  'loki.rules.kubernetes': {
    kind: 'other', title: 'Kubernetes Rules', hint: 'Loads the alerting and recording rules of Kubernetes into Loki.',
  },
  'loki.secretfilter': {
    kind: 'processing', title: 'Secret Filter', hint: 'Finds passwords and keys in log lines and hides them.',
    fields: [forwardLogs], offers: { receiver: 'logs' }, groups: FORWARD,
  },
  'loki.source.api': creatable(withRules('HTTP Receiver', 'Receives log lines that other programs push over HTTP or gRPC.', {
    fields: API_FIELDS,
    slots: SERVERS,
    missing: { http: unreachable('8080') },
  }, {
    Labels: ['labels'],
    Receiving: ['use_incoming_timestamp', 'max_send_message_size', 'graceful_shutdown_timeout'],
  })),
  'loki.source.awsfirehose': withRules('Firehose Receiver', 'Receives log lines from Amazon Data Firehose.'),
  'loki.source.azure_event_hubs': withRules('Event Hubs Reader', 'Reads log lines from Azure Event Hubs.'),
  'loki.source.cloudflare': sends('Cloudflare Reader', 'Pulls logs from Cloudflare.'),
  'loki.source.docker': creatable({
    kind: 'source', title: 'Docker Reader', hint: 'Reads the logs of Docker containers.', ...DOCKER_READER,
    fields: [forwardLogs, targets, relabelRules, ...DOCKER_READER.fields!],
    groups: { ...connections('forward_to', 'targets', 'relabel_rules'), Docker: ['host'], Labels: ['labels'] },
  }, { forward_to: '[]', targets: '[]' }),
  'loki.source.file': creatable({
    ...reads('File Reader', 'Reads log lines from files and follows them.'), ...FILE_READER,
    fields: [forwardLogs, targets, ...FILE_READER.fields!],
    groups: { ...connections('forward_to', 'targets'), Reading: names(FILE_READER.fields!) },
  }, { forward_to: '[]', targets: '[]' }),
  'loki.source.gcplog': withRules('GCP Log Reader', 'Reads logs of Google Cloud.'),
  'loki.source.gelf': withRules('GELF Receiver', 'Receives messages in the Graylog format over UDP.'),
  'loki.source.heroku': withRules('Heroku Receiver', 'Receives messages from Heroku.'),
  'loki.source.journal': creatable(withRules('Journal Reader', 'Reads the systemd journal: the log of the host and its services.', {
    fields: JOURNAL_FIELDS,
    slots: JOURNAL_SLOTS,
  }, { Labels: ['labels'], Reading: ['matches', 'max_age', 'path', 'format_as_json'] })),
  'loki.source.kafka': withRules('Kafka Reader', 'Reads messages from Kafka.'),
  'loki.source.kubernetes': reads('Pod Log Reader', 'Reads the logs of Kubernetes containers over the Kubernetes API.'),
  'loki.source.kubernetes_events': sends('Kubernetes Events', 'Turns Kubernetes events into log lines.'),
  'loki.source.podlogs': sends('PodLogs Reader', 'Reads the pods that PodLogs resources of Kubernetes describe.'),
  'loki.source.syslog': creatable(withRules('Syslog Receiver', 'Receives syslog messages from devices and servers over TCP or UDP.', {
    slots: LISTENERS,
  })),
  'loki.source.windowsevent': sends('Windows Events', 'Reads the Windows event log.'),
  'loki.write': {
    kind: 'output', title: 'Loki Output', hint: 'Sends log lines to a Loki server. This is where the logs leave Alloy.',
    fields: WRITE_FIELDS,
    groups: { Labels: ['external_labels'] },
    slots: ENDPOINTS,
    offers: { receiver: 'logs' },
    create: {},
    attrs: { max_streams: 'The most label sets at the same time. Default: 0, no limit.' },
    blocks: {
      wal: {
        hint: 'Keep the lines on disk until they are sent (write-ahead log).',
        attrs: {
          enabled: 'Whether it is used. Default: false.',
          max_segment_age: 'Older data on disk is deleted. Default: "1h".',
          min_read_frequency: 'The shortest wait of the backup read. Default: "250ms".',
          max_read_frequency: 'The longest wait of the backup read. Default: "1s".',
          drain_timeout: 'The longest time to send the rest on shutdown. Default: "15s".',
        },
      },
    },
  },
  'local.file_match': creatable({
    kind: 'source', title: 'File Finder', hint: 'Finds files by path patterns: targets for other blocks.',
    offers: { targets: 'targets' }, ...FILE_FINDER, groups: { Search: names(FILE_FINDER.fields!) },
  }, {}),
  'prometheus.relabel': {
    kind: 'rules', title: 'Metric Rules', cls: PrometheusRelabelComponent,
    hint: 'Changes the labels of metrics with a list of rules and sends them on.',
    fields: [
      forwardMetrics, cacheSize('100000'),
      new StringField('cache_ttl', {
        default: '0',
        hint: 'Remember results for this time instead of up to max_cache_size. One of the two must be 0. Default: 0, off.',
      }),
    ],
    groups: { ...FORWARD, Cache: ['max_cache_size', 'cache_ttl'] },
    blocks: { rule: RULE_DOC },
    offers: { receiver: 'metrics', rules: 'rules' },
  },
  'prometheus.remote_write': {
    kind: 'output', title: 'Metrics Output', hint: 'Sends metrics to a Prometheus server.',
    offers: { receiver: 'metrics' },
  },
  'prometheus.scrape': {
    kind: 'source', title: 'Metrics Scraper', hint: 'Reads the metrics of a list of targets and sends them on.',
    fields: [forwardMetrics, targets], groups: connections('forward_to', 'targets'),
  },
};

/** The source text of any block: a component or, in the panel of a stage, a stage. */
export const ROOT_DOC: BlockDoc = {
  hint: '',
  blocks: {
    ...STAGE_BLOCKS,
    ...Object.fromEntries(Object.entries(TYPES).map(([name, declaration]) => [name, docOf(declaration)])),
  },
};

const UNKNOWN_HINT = 'A component without a description here: its text shows what it does.';

/** The types that have a description here. */
export const COMPONENT_TYPES: readonly string[] = Object.keys(TYPES);

/** The types a component can be created of. */
export const CREATABLE: readonly string[] = Object.keys(TYPES).filter((name) => TYPES[name].create);

export function createComponent(data: ComponentData): ComponentBlock {
  const declaration = TYPES[data.name] ?? { kind: 'other', title: data.name, hint: UNKNOWN_HINT };
  return new (declaration.cls ?? ComponentBlock)(data, declaration);
}
