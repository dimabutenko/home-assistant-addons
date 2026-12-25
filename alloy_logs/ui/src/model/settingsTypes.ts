// The nested blocks that have a form. Facts are from the reference pages of Alloy v1.23.0. No field for a password or a
// token: a secret is not to come into a form; `password_file` or what is already in the file stays.
import type { Values } from './block.ts';
import { BoolField, EnumField, ListField, MapField, NumberField, StringField } from './fields.ts';
import type { SettingsType } from './settings.ts';
import { HTTP_CLIENT_ATTRS, HTTP_CLIENT_BLOCKS, HTTP_SERVER } from './sharedDocs.ts';

/** The only port that the add-on publishes (config.yaml), TCP. */
const PUBLISHED = '3500';

export const unreachable = (port: string) =>
  `The add-on publishes only port ${PUBLISHED}/tcp: port ${port} is not reachable from the network.`;

export const incomingTime = 'true: keep the time the sender gave; false (default): use the time of arrival.';

const flag = (name: string, hint: string, value = 'false') => new BoolField(name, { default: value, hint });
const text = (name: string, hint: string, value?: string) => new StringField(name, { default: value, hint });
const number = (name: string, hint: string, value: string) => new NumberField(name, { default: value, hint });

const LISTENER: SettingsType = {
  hint: 'One port that accepts syslog messages.',
  required: true,
  repeats: true,
  fields: [
    new StringField('address', { required: true, hint: 'host:port to listen on.' }),
    new EnumField('protocol', { tcp: 'TCP connections.', udp: 'UDP datagrams.' }, {
      default: 'tcp', hint: '"tcp" (default) or "udp".',
    }),
    new MapField('labels', { hint: 'Fixed labels for the messages of this port, as name=value.' }),
    new EnumField('syslog_format', { rfc5424: 'The current format.', rfc3164: 'The old BSD format.', raw: 'No parsing.' }, {
      default: 'rfc5424', hint: 'The format of the messages. Default: "rfc5424".',
    }),
    text('idle_timeout', 'An idle TCP connection is closed after this time. Default: "120s".', '120s'),
    number('max_message_length', 'The longest message. Default: 8192.', '8192'),
    flag('label_structured_data', 'Turn the structured data of a message into labels. Default: false.'),
    flag('use_incoming_timestamp', incomingTime),
    flag('use_rfc5424_message', 'Keep the whole syslog message as the line, not only its text. Default: false.'),
    flag('rfc3164_default_to_current_year', 'Give old-format messages the current year. Default: false.'),
    flag('rfc5424_allow_empty_msg', 'Keep messages without text. Default: false.'),
    number('udp_host_cache_size', 'How many host names of UDP senders are remembered. Default: 128.', '128'),
    number('udp_queue_size', 'How many UDP messages may wait. Default: 10.', '10'),
  ],
  warn: ({ address, protocol }: Values): Record<string, string> => {
    const port = address && !address.expression ? /:(\d+)$/.exec(address.text)?.[1] : undefined;
    if (!port) return {};
    if (protocol?.text === 'udp') return { address: unreachable(`${port}/udp`) };
    return port === PUBLISHED ? {} : { address: unreachable(port) };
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
};

const HTTP: SettingsType = {
  ...HTTP_SERVER,
  fields: [
    text('listen_address', HTTP_SERVER.attrs!.listen_address),
    number('listen_port', HTTP_SERVER.attrs!.listen_port, '8080'),
  ],
  warn: ({ listen_port: port }: Values): Record<string, string> =>
    (port?.expression || port?.text === PUBLISHED ? {} : { listen_port: unreachable(port?.text ?? '8080') }),
};

const BASIC_AUTH: SettingsType = {
  hint: HTTP_CLIENT_BLOCKS.basic_auth.hint,
  attrs: HTTP_CLIENT_BLOCKS.basic_auth.attrs,
  fields: [
    text('username', HTTP_CLIENT_BLOCKS.basic_auth.attrs!.username),
    text('password_file', HTTP_CLIENT_BLOCKS.basic_auth.attrs!.password_file),
  ],
};

const { basic_auth: _, ...OTHER_CLIENT_BLOCKS } = HTTP_CLIENT_BLOCKS;

const ENDPOINT: SettingsType = {
  hint: 'One Loki server to send to.',
  required: true,
  repeats: true,
  fields: [
    new StringField('url', { required: true, hint: 'The full push address of Loki.' }),
    text('name', 'A name of this server in the metrics of Alloy.'),
    text('tenant_id', 'The Loki tenant of the lines.'),
    text('batch_size', 'A batch is sent when it is this large. Default: "1MiB".', '1MiB'),
    text('batch_wait', 'A batch is sent at the latest after this time. Default: "1s".', '1s'),
    text('remote_timeout', 'The longest wait for an answer. Default: "10s".', '10s'),
    text('min_backoff_period', 'The first wait before a retry. Default: "500ms".', '500ms'),
    text('max_backoff_period', 'The longest wait between retries. Default: "5m".', '5m'),
    number('max_backoff_retries', 'How often a batch is retried; 0: forever. Default: 10.', '10'),
    flag('retry_on_http_429', 'Retry when Loki says "too many requests". Default: true.', 'true'),
  ],
  slots: { basic_auth: BASIC_AUTH },
  attrs: { ...HTTP_CLIENT_ATTRS, headers: 'Own HTTP headers for each request.' },
  blocks: {
    ...OTHER_CLIENT_BLOCKS,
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
};

export const LISTENERS = { listener: LISTENER };
export const HTTP_SERVERS = { http: HTTP };
export const ENDPOINTS = { endpoint: ENDPOINT };

export const JOURNAL_FIELDS = [
  new MapField('labels', { hint: 'Fixed labels for every line of this source, as name=value.' }),
  text('matches', 'Read only the journal entries with these FIELD=VALUE pairs. Default: all.'),
  text('max_age', 'How far back from its start Alloy reads. Default: "7h".', '7h'),
  text('path', 'The folder of the journal. Default: the standard places.'),
  flag('format_as_json', 'true: the line is the whole journal entry as JSON. Default: false.'),
];

export const API_FIELDS = [
  new MapField('labels', { hint: 'Fixed labels for every line of this source, as name=value.' }),
  flag('use_incoming_timestamp', incomingTime),
];

export const WRITE_FIELDS = [new MapField('external_labels', { hint: 'Labels added to every line that is sent, as name=value.' })];
