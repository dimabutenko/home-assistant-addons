// The nested blocks and settings with a form. Facts are from the reference pages of Alloy v1.23.0. No field for a password or a
// token: a secret is not to come into a form; `password_file` or what is already in the file stays.
import type { Values } from './block.ts';
import { BASIC_AUTH, HTTP_CLIENT, HTTP_CLIENT_DOC, TLS_CLIENT } from './clientSettings.ts';
import { EnumField, MapField, flag, map, needed, number, text } from './fields.ts';
import { PUBLISHED, PUBLISHED_UDP, unreachable } from './serverSettings.ts';
import type { SettingsType } from './settings.ts';

export const incomingTime = 'true: keep the time the sender gave; false (default): use the time of arrival.';

const fixedLabels = (of: string) => map('labels', `Fixed labels for every line of ${of}, as name=value.`);

const LISTENER: SettingsType = {
  hint: 'One port that accepts syslog messages.',
  required: true,
  repeats: true,
  fields: [
    needed('address', 'host:port to listen on.'),
    new EnumField('protocol', { tcp: 'TCP connections.', udp: 'UDP datagrams.' }, {
      default: 'tcp', hint: '"tcp" (default) or "udp".',
    }),
    new MapField('labels', { hint: 'Fixed labels for the messages of this port, as name=value.' }),
    // "raw" is experimental: the add-on does not run Alloy at that stability level, so it would not load.
    new EnumField('syslog_format', { rfc5424: 'The current format.', rfc3164: 'The old BSD format.' }, {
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
  slots: { tls_config: { ...TLS_CLIENT, hint: 'Accept TCP connections with TLS only.' } },
  warn: ({ address, protocol }: Values): Record<string, string> => {
    const port = address && !address.expression ? /:(\d+)$/.exec(address.text)?.[1] : undefined;
    if (!port) return {};
    if (protocol?.text === 'udp') return port === PUBLISHED_UDP ? {} : { address: unreachable(`${port}/udp`) };
    return port === PUBLISHED ? {} : { address: unreachable(port) };
  },
  // Both are experimental: explained in a text, not offered in the form.
  blocks: {
    raw_format_options: {
      hint: 'Options of the raw format (experimental).',
      attrs: { use_null_terminator_delimiter: 'Messages end with a zero byte, not a line break. Default: false.' },
    },
    rfc3164_cisco_components: {
      hint: 'The extensions of Cisco devices to the old syslog format (experimental).',
      attrs: {
        enable_all: 'Read all of them. Default: false.',
        message_counter: 'Read the message counter. Default: false.',
        sequence_number: 'Read the sequence number. Default: false.',
        hostname: 'Read the host name. Default: false.',
        second_fractions: 'Read milliseconds in the time. Default: false.',
      },
    },
  },
};

const { basic_auth: _, ...otherClientBlocks } = HTTP_CLIENT_DOC.blocks!;

const ENDPOINT: SettingsType = {
  hint: 'One Loki server to send to.',
  required: true,
  repeats: true,
  fields: [
    needed('url', 'The full push address of Loki.'),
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
  attrs: {
    ...HTTP_CLIENT_DOC.attrs, proxy_url: HTTP_CLIENT.fields!.find((f) => f.name === 'proxy_url')!.hint,
    headers: 'Own HTTP headers for each request.',
  },
  blocks: {
    ...otherClientBlocks,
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
export const ENDPOINTS = { endpoint: ENDPOINT };

export const JOURNAL_FIELDS = [
  fixedLabels('this source'),
  text('matches', 'Read only the journal entries with these FIELD=VALUE pairs. Default: all.'),
  text('max_age', 'How far back from its start Alloy reads. Default: "7h".', '7h'),
  text('path', 'The folder of the journal. Default: the standard places.'),
  flag('format_as_json', 'true: the line is the whole journal entry as JSON. Default: false.'),
];

export const JOURNAL_SLOTS = {
  legacy_position: {
    hint: 'Take over the position file of an older tool, once.',
    fields: [needed('file', 'The file to convert.'), needed('name', 'The job name that tool used.')],
  } satisfies SettingsType,
};

export const API_FIELDS = [
  fixedLabels('this source'),
  flag('use_incoming_timestamp', incomingTime),
  text('max_send_message_size', 'The largest request that is accepted. Default: "100MiB".', '100MiB'),
  text('graceful_shutdown_timeout', 'How long the server may take to stop. Default: "30s".', '30s'),
];

export const WRITE_FIELDS = [map('external_labels', 'Labels added to every line that is sent, as name=value.')];
