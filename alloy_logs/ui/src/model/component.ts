// The top-level components. A type is a declaration: what it is for its card, its settings and, if it has a page, its class.
import type { ComponentData } from './api.ts';
import { Block } from './block.ts';
import type { Values } from './block.ts';
import type { ChainKind } from './chain.ts';
import type { BlockDoc } from './doc.ts';
import { ForwardField, NumberField, ReferenceField, StringField, TakeField } from './fields.ts';
import type { Signal } from './fields.ts';
import type { Kind } from './kinds.ts';
import { RULE_CHAIN, RULE_DOC } from './rule.ts';
import { docOf, startForm } from './settings.ts';
import type { Form, FormDoc } from './settings.ts';
import { API_FIELDS, ENDPOINTS, HTTP_SERVERS, JOURNAL_FIELDS, LISTENERS, WRITE_FIELDS, unreachable } from './settingsTypes.ts';
import { GRPC_SERVER, HTTP_CLIENT_ATTRS, HTTP_CLIENT_BLOCKS } from './sharedDocs.ts';
import { STAGE_BLOCKS, STAGE_CHAIN } from './stage.ts';
import { writeBlock } from './write.ts';

interface Declaration extends FormDoc {
  kind: Kind;
  title: string;
  cls?: typeof ComponentBlock;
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

const cacheSize = (value: string) => new NumberField('max_cache_size', {
  default: value, hint: `How many results of the rules are remembered to save work. Default: ${value}.`,
});


/** A source that only sends on what it reads. */
const sends = (title: string, hint: string): Declaration => ({ kind: 'source', title, hint, fields: [forwardLogs] });

/** Such a source that reads what a list of targets names. */
const reads = (title: string, hint: string): Declaration => ({ kind: 'source', title, hint, fields: [forwardLogs, targets] });

/** The sources that accept `relabel_rules` (`alloy validate` of v1.23.0). */
const withRules = (title: string, hint: string, doc: Omit<FormDoc, 'hint'> = {}): Declaration =>
  ({ kind: 'source', title, hint, fields: [forwardLogs, relabelRules], ...doc });

/** Such a source with a form for all its settings. */
const creatable = (title: string, hint: string, doc: Omit<FormDoc, 'hint'>): Declaration => ({
  ...withRules(title, hint), ...doc, fields: [forwardLogs, relabelRules, ...doc.fields ?? []], create: { forward_to: '[]' },
});

const TYPES: Record<string, Declaration> = {
  'discovery.docker': {
    kind: 'source', title: 'Docker Discovery', hint: 'Finds the running Docker containers: targets for other blocks.',
    offers: { targets: 'targets' },
  },
  'discovery.relabel': {
    kind: 'rules', title: 'Target Rules', cls: RelabelComponent, fields: [targets],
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
    fields: [forwardLogs, targets], offers: { receiver: 'logs' },
  },
  'loki.process': {
    kind: 'processing', title: 'Processor', cls: ProcessComponent, fields: [forwardLogs], create: { forward_to: '[]' },
    offers: { receiver: 'logs' },
    hint: 'Changes, filters and labels log lines in a chain of stages, then sends them on.',
    blocks: STAGE_BLOCKS,
  },
  'loki.relabel': {
    kind: 'rules', title: 'Label Rules', cls: RelabelComponent,
    hint: 'Changes the labels of log entries with a list of rules. It either receives lines and sends them on, or a source '
      + 'takes its rules and applies them itself.',
    fields: [forwardLogs, cacheSize('10000')],
    blocks: { rule: RULE_DOC },
    create: { forward_to: '[]' }, offers: { receiver: 'logs', rules: 'rules' },
  },
  'loki.rules.kubernetes': {
    kind: 'other', title: 'Kubernetes Rules', hint: 'Loads the alerting and recording rules of Kubernetes into Loki.',
  },
  'loki.secretfilter': {
    kind: 'processing', title: 'Secret Filter', hint: 'Finds passwords and keys in log lines and hides them.',
    fields: [forwardLogs], offers: { receiver: 'logs' },
  },
  'loki.source.api': creatable('HTTP Receiver', 'Receives log lines that other programs push over HTTP or gRPC.', {
    fields: API_FIELDS,
    slots: HTTP_SERVERS,
    missing: { http: unreachable('8080') },
    attrs: {
      max_send_message_size: 'The largest request that is accepted. Default: "100MiB".',
      graceful_shutdown_timeout: 'How long the server may take to stop. Default: "30s".',
    },
    blocks: { grpc: GRPC_SERVER },
  }),
  'loki.source.awsfirehose': withRules('Firehose Receiver', 'Receives log lines from Amazon Data Firehose.'),
  'loki.source.azure_event_hubs': withRules('Event Hubs Reader', 'Reads log lines from Azure Event Hubs.'),
  'loki.source.cloudflare': sends('Cloudflare Reader', 'Pulls logs from Cloudflare.'),
  'loki.source.docker': withRules('Docker Reader', 'Reads the logs of Docker containers.', {
    fields: [forwardLogs, targets, relabelRules],
    attrs: {
      host: 'The address of the Docker daemon.',
      targets: 'The containers to read, usually from a discovery.docker block.',
      labels: 'Fixed labels for every line.',
      refresh_interval: 'Deprecated: it has no effect.',
    },
    blocks: {
      http_client_config: {
        hint: 'How Alloy connects to the Docker daemon.', attrs: HTTP_CLIENT_ATTRS, blocks: HTTP_CLIENT_BLOCKS,
      },
    },
  }),
  'loki.source.file': {
    ...reads('File Reader', 'Reads log lines from files and follows them.'),
    attrs: {
      targets: 'The files to read; __path__ is the path of a file.',
      encoding: 'The character encoding of the files.',
      tail_from_end: 'Start at the end of a file that was not read before. Default: false.',
      on_positions_file_error: 'What to do when the saved position is broken. Default: "restart_from_beginning".',
      legacy_positions_file: 'The position file of an older tool, to continue from.',
    },
    blocks: {
      decompression: {
        hint: 'Read compressed files.',
        attrs: {
          enabled: 'Whether files are unpacked.',
          format: 'The compression format.',
          initial_delay: 'The wait before a new compressed file is read.',
        },
      },
      file_match: {
        hint: 'Find files by patterns such as /var/log/*.log.',
        attrs: {
          enabled: 'Whether the paths are patterns. Default: false.',
          sync_period: 'How often the files are searched. Default: "10s".',
          ignore_older_than: 'Skip files not changed for this long. Default: none.',
        },
      },
      file_watch: {
        hint: 'How often the files are checked for new lines.',
        attrs: {
          min_poll_frequency: 'The shortest time between two checks. Default: 250ms.',
          max_poll_frequency: 'The longest time between two checks. Default: 250ms.',
        },
      },
    },
  },
  'loki.source.gcplog': withRules('GCP Log Reader', 'Reads logs of Google Cloud.'),
  'loki.source.gelf': withRules('GELF Receiver', 'Receives messages in the Graylog format over UDP.'),
  'loki.source.heroku': withRules('Heroku Receiver', 'Receives messages from Heroku.'),
  'loki.source.journal': creatable('Journal Reader', 'Reads the systemd journal: the log of the host and its services.', {
    fields: JOURNAL_FIELDS,
    blocks: {
      legacy_position: {
        hint: 'Take over the position file of an older tool.',
        attrs: { file: 'The file to convert.', name: 'The job name that tool used.' },
      },
    },
  }),
  'loki.source.kafka': withRules('Kafka Reader', 'Reads messages from Kafka.'),
  'loki.source.kubernetes': reads('Pod Log Reader', 'Reads the logs of Kubernetes containers over the Kubernetes API.'),
  'loki.source.kubernetes_events': sends('Kubernetes Events', 'Turns Kubernetes events into log lines.'),
  'loki.source.podlogs': sends('PodLogs Reader', 'Reads the pods that PodLogs resources of Kubernetes describe.'),
  'loki.source.syslog': creatable('Syslog Receiver', 'Receives syslog messages from devices and servers over TCP or UDP.', {
    slots: LISTENERS,
  }),
  'loki.source.windowsevent': sends('Windows Events', 'Reads the Windows event log.'),
  'loki.write': {
    kind: 'output', title: 'Loki Output', hint: 'Sends log lines to a Loki server. This is where the logs leave Alloy.',
    fields: WRITE_FIELDS,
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
  'local.file_match': {
    kind: 'source', title: 'File Finder', hint: 'Finds files by path patterns: targets for other blocks.',
    offers: { targets: 'targets' },
  },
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
    blocks: { rule: RULE_DOC },
    offers: { receiver: 'metrics', rules: 'rules' },
  },
  'prometheus.remote_write': {
    kind: 'output', title: 'Metrics Output', hint: 'Sends metrics to a Prometheus server.',
    offers: { receiver: 'metrics' },
  },
  'prometheus.scrape': {
    kind: 'source', title: 'Metrics Scraper', hint: 'Reads the metrics of a list of targets and sends them on.',
    fields: [forwardMetrics, targets],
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

/** The types a component can be created of. */
export const CREATABLE: readonly string[] = Object.keys(TYPES).filter((name) => TYPES[name].create);

export function createComponent(data: ComponentData): ComponentBlock {
  const declaration = TYPES[data.name] ?? { kind: 'other', title: data.name, hint: UNKNOWN_HINT };
  return new (declaration.cls ?? ComponentBlock)(data, declaration);
}
