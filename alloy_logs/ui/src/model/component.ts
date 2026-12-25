// The top-level components. A type is a declaration: what it is for its card, its settings and, if it has a page, its class.
import type { ComponentData } from './api.ts';
import { Block } from './block.ts';
import type { Values } from './block.ts';
import type { ChainKind } from './chain.ts';
import type { BlockDoc } from './doc.ts';
import { NumberField, ReferenceField, StringField } from './fields.ts';
import type { Field } from './fields.ts';
import type { Kind } from './kinds.ts';
import { RULE_CHAIN, RULE_DOC } from './rule.ts';
import { GRPC_SERVER, HTTP_CLIENT_ATTRS, HTTP_CLIENT_BLOCKS, HTTP_SERVER } from './sharedDocs.ts';
import { STAGE_BLOCKS, STAGE_CHAIN } from './stage.ts';
import { writeBlock } from './write.ts';

interface Declaration extends BlockDoc {
  kind: Kind;
  title: string;
  fields?: readonly Field[];
  cls?: typeof ComponentBlock;
  /** A component of the type can be created; the attributes its form starts with, as Alloy text. */
  create?: Record<string, string>;
  /** Sources can use its export `rules`. */
  givesRules?: boolean;
}

/** The page that opens for a component, `#/<page>/<id>`; without one, its text is shown in the side panel. */
export type Page = 'process' | 'rules';

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export class ComponentBlock extends Block<ComponentData> {
  private readonly declaration: Declaration;

  constructor(data: ComponentData, declaration: Declaration) {
    super(data, declaration.fields);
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

  /** The values a new component of the type starts with; undefined: it cannot be created. */
  get initial(): Values | undefined {
    const { create } = this.declaration;
    return create && Object.fromEntries(this.fields.flatMap((f) => (f.name in create ? [[f.name, f.read(create[f.name])]] : [])));
  }

  get givesRules(): boolean {
    return !!this.declaration.givesRules;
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

/** A source that can use the rules of another component (`relabel_rules`). */
export class SourceComponent extends ComponentBlock {
  /** The component whose rules it uses; undefined: none; null: an expression that is not one such reference. */
  rulesFrom(): string | null | undefined {
    const value = this.value('relabel_rules');
    if (!value) return undefined;
    return /^([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+)\.rules$/.exec(value)?.[1] ?? null;
  }

  /** Its file with the rules of `id` in place of the ones it used; the component they came from stays. */
  useRules(source: string, id: string): string {
    const values = { ...this.values(), relabel_rules: { text: `${id}.rules`, expression: true } };
    return writeBlock(source, this, { comment: this.data.comment, values });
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

const forwardTo = new ReferenceField('forward_to', {
  required: true,
  hint: 'Where the log lines go next: the receivers of other blocks. [] sends them nowhere, as in a block of rules that '
    + 'a source applies itself.',
});
const relabelRules = new ReferenceField('relabel_rules', {
  hint: 'The rules this source applies to its labels before it sends a line, taken from a Label Rules block. Default: none.',
});
const targets = new ReferenceField('targets', { required: true, hint: 'The list of targets this block works on.' });

/** The attributes that mean the same in every type. */
export const COMMON_ATTRS: Record<string, string> =
  Object.fromEntries([forwardTo, relabelRules, targets].map((f) => [f.name, f.hint]));

const cacheSize = (value: string) => new NumberField('max_cache_size', {
  default: value, hint: `How many results of the rules are remembered to save work. Default: ${value}.`,
});

const labels = 'Fixed labels for every line of this source.';
const incomingTime = 'true: keep the time the sender gave; false (default): use the time of arrival.';

/** The sources that accept `relabel_rules` (`alloy validate` of v1.23.0). */
const withRules = (title: string, hint: string, doc: Omit<BlockDoc, 'hint'> = {}): Declaration =>
  ({ kind: 'source', title, hint, cls: SourceComponent, fields: [relabelRules], ...doc });

const TYPES: Record<string, Declaration> = {
  'discovery.relabel': {
    kind: 'rules', title: 'Target Rules', cls: RelabelComponent, fields: [targets],
    hint: 'Changes the labels of discovered targets with a list of rules, before something reads them.',
    blocks: { rule: RULE_DOC },
  },
  'loki.echo': { kind: 'output', title: 'Console Output', hint: 'Prints the log lines to the output of Alloy, for testing.' },
  'loki.enrich': {
    kind: 'processing', title: 'Enricher', hint: 'Adds labels to log lines from a matching discovered target.',
  },
  'loki.process': {
    kind: 'processing', title: 'Processor', cls: ProcessComponent,
    hint: 'Changes, filters and labels log lines in a chain of stages, then sends them on.',
    blocks: STAGE_BLOCKS,
  },
  'loki.relabel': {
    kind: 'rules', title: 'Label Rules', cls: RelabelComponent,
    hint: 'Changes the labels of log entries with a list of rules. It either receives lines and sends them on, or a source '
      + 'takes its rules and applies them itself.',
    fields: [forwardTo, cacheSize('10000')],
    blocks: { rule: RULE_DOC },
    create: { forward_to: '[]' }, givesRules: true,
  },
  'loki.rules.kubernetes': {
    kind: 'other', title: 'Kubernetes Rules', hint: 'Loads the alerting and recording rules of Kubernetes into Loki.',
  },
  'loki.secretfilter': {
    kind: 'processing', title: 'Secret Filter', hint: 'Finds passwords and keys in log lines and hides them.',
  },
  'loki.source.api': withRules('HTTP Receiver', 'Receives log lines that other programs push over HTTP or gRPC.', {
    attrs: {
      labels,
      use_incoming_timestamp: incomingTime,
      max_send_message_size: 'The largest request that is accepted. Default: "100MiB".',
      graceful_shutdown_timeout: 'How long the server may take to stop. Default: "30s".',
    },
    blocks: { http: HTTP_SERVER, grpc: GRPC_SERVER },
  }),
  'loki.source.awsfirehose': withRules('Firehose Receiver', 'Receives log lines from Amazon Data Firehose.'),
  'loki.source.azure_event_hubs': withRules('Event Hubs Reader', 'Reads log lines from Azure Event Hubs.'),
  'loki.source.cloudflare': { kind: 'source', title: 'Cloudflare Reader', hint: 'Pulls logs from Cloudflare.' },
  'loki.source.docker': withRules('Docker Reader', 'Reads the logs of Docker containers.', {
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
    kind: 'source', title: 'File Reader', hint: 'Reads log lines from files and follows them.',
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
  'loki.source.journal': withRules('Journal Reader', 'Reads the systemd journal: the log of the host and its services.', {
    attrs: {
      labels,
      matches: 'Read only the journal entries with these FIELD=VALUE pairs. Default: all.',
      max_age: 'How far back from its start Alloy reads. Default: "7h".',
      path: 'The folder of the journal. Default: the standard places.',
      format_as_json: 'true: the line is the whole journal entry as JSON. Default: false.',
    },
    blocks: {
      legacy_position: {
        hint: 'Take over the position file of an older tool.',
        attrs: { file: 'The file to convert.', name: 'The job name that tool used.' },
      },
    },
  }),
  'loki.source.kafka': withRules('Kafka Reader', 'Reads messages from Kafka.'),
  'loki.source.kubernetes': {
    kind: 'source', title: 'Pod Log Reader', hint: 'Reads the logs of Kubernetes containers over the Kubernetes API.',
  },
  'loki.source.kubernetes_events': {
    kind: 'source', title: 'Kubernetes Events', hint: 'Turns Kubernetes events into log lines.',
  },
  'loki.source.podlogs': {
    kind: 'source', title: 'PodLogs Reader', hint: 'Reads the pods that PodLogs resources of Kubernetes describe.',
  },
  'loki.source.syslog': withRules('Syslog Receiver', 'Receives syslog messages from devices and servers over TCP or UDP.', {
    blocks: {
      listener: {
        hint: 'One port that accepts syslog messages.',
        attrs: {
          address: 'host:port to listen on.',
          protocol: '"tcp" (default) or "udp".',
          labels: 'Fixed labels for the messages of this port.',
          syslog_format: 'The format of the messages. Default: "rfc5424".',
          idle_timeout: 'An idle TCP connection is closed after this time. Default: "120s".',
          label_structured_data: 'Turn the structured data of a message into labels. Default: false.',
          max_message_length: 'The longest message. Default: 8192.',
          use_incoming_timestamp: incomingTime,
          use_rfc5424_message: 'Keep the whole syslog message as the line, not only its text. Default: false.',
          rfc3164_default_to_current_year: 'Give old-format messages the current year. Default: false.',
          rfc5424_allow_empty_msg: 'Keep messages without text. Default: false.',
          udp_host_cache_size: 'How many host names of UDP senders are remembered. Default: 128.',
          udp_queue_size: 'How many UDP messages may wait. Default: 10.',
        },
        blocks: {
          raw_format_options: {
            hint: 'Options of the raw format.',
            attrs: { use_null_terminator_delimiter: 'Messages end with a zero byte, not a line break. Default: false.' },
          },
          rfc3164_cisco_components: {
            hint: 'The extensions of Cisco devices to the old syslog format.',
            attrs: {
              enable_all: 'Read all of them. Default: false.',
              message_counter: 'Read the message counter. Default: false.',
              sequence_number: 'Read the sequence number. Default: false.',
              hostname: 'Read the host name. Default: false.',
              second_fractions: 'Read milliseconds in the time. Default: false.',
            },
          },
          tls_config: {
            hint: 'Accept TCP connections with TLS only.',
            attrs: {
              cert_file: 'File with the certificate of this server.',
              key_file: 'File with the key of the certificate.',
              ca_file: 'File with the CA that checks the senders.',
              min_version: 'The oldest TLS version that is accepted.',
            },
          },
        },
      },
    },
  }),
  'loki.source.windowsevent': { kind: 'source', title: 'Windows Events', hint: 'Reads the Windows event log.' },
  'loki.write': {
    kind: 'output', title: 'Loki Output', hint: 'Sends log lines to a Loki server. This is where the logs leave Alloy.',
    attrs: {
      external_labels: 'Labels added to every line that is sent.',
      max_streams: 'The most label sets at the same time. Default: 0, no limit.',
    },
    blocks: {
      endpoint: {
        hint: 'One Loki server to send to.',
        attrs: {
          ...HTTP_CLIENT_ATTRS,
          url: 'The full push address of Loki.',
          name: 'A name of this server in the metrics of Alloy.',
          tenant_id: 'The Loki tenant of the lines.',
          batch_size: 'A batch is sent when it is this large. Default: "1MiB".',
          batch_wait: 'A batch is sent at the latest after this time. Default: "1s".',
          headers: 'Own HTTP headers for each request.',
          remote_timeout: 'The longest wait for an answer. Default: "10s".',
          min_backoff_period: 'The first wait before a retry. Default: "500ms".',
          max_backoff_period: 'The longest wait between retries. Default: "5m".',
          max_backoff_retries: 'How often a batch is retried; 0: forever. Default: 10.',
          retry_on_http_429: 'Retry when Loki says "too many requests". Default: true.',
        },
        blocks: {
          ...HTTP_CLIENT_BLOCKS,
          queue_config: {
            hint: 'The queue of batches that wait to be sent.',
            attrs: {
              capacity: 'The size of the queue. Default: "10MiB".',
              min_shards: 'The fewest batches sent at the same time. Default: 1.',
              drain_timeout: 'How long the queue is sent out on shutdown. Default: "15s".',
              block_on_overflow: 'When the queue is full: true (default) wait, false drop lines.',
            },
          },
        },
      },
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
  'prometheus.relabel': {
    kind: 'rules', title: 'Metric Rules', cls: PrometheusRelabelComponent,
    hint: 'Changes the labels of metrics with a list of rules and sends them on.',
    fields: [
      forwardTo, cacheSize('100000'),
      new StringField('cache_ttl', {
        default: '0',
        hint: 'Remember results for this time instead of up to max_cache_size. One of the two must be 0. Default: 0, off.',
      }),
    ],
    blocks: { rule: RULE_DOC },
  },
};

/** The source text of any block: a component or, in the panel of a stage, a stage. */
export const ROOT_DOC: BlockDoc = {
  hint: '',
  blocks: {
    ...STAGE_BLOCKS,
    // The fields of the form are attributes of the text too.
    ...Object.fromEntries(Object.entries(TYPES).map(([name, declaration]) => {
      const fields = Object.fromEntries((declaration.fields ?? []).map((f) => [f.name, f.hint]));
      return [name, { ...declaration, attrs: { ...fields, ...declaration.attrs } }];
    })),
  },
};

const UNKNOWN_HINT = 'A component without a description here: its text shows what it does.';

/** The types a component can be created of. */
export const CREATABLE: readonly string[] = Object.keys(TYPES).filter((name) => TYPES[name].create);

export function createComponent(data: ComponentData): ComponentBlock {
  const declaration = TYPES[data.name] ?? { kind: 'other', title: data.name, hint: UNKNOWN_HINT };
  return new (declaration.cls ?? ComponentBlock)(data, declaration);
}
