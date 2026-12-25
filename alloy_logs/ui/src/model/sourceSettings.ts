// The settings of the Docker and file types. Facts are from the reference pages of Alloy v1.23.0.
import type { Values } from './block.ts';
import { HTTP_CLIENT } from './clientSettings.ts';
import { BoolField, EnumField, ListField, TargetsField, flag, map, needed, number, text } from './fields.ts';
import type { FormDoc, SettingsType } from './settings.ts';

const NO_SOCKET = 'The add-on has no access to the Docker of this host: only a Docker daemon over the network can be reached.';

const dockerHost = needed('host', 'The address of the Docker daemon, for example tcp://host:2375.');
const warnSocket = ({ host }: Values): Record<string, string> =>
  (host && !host.expression && host.text.startsWith('unix:') ? { host: NO_SOCKET } : {});

export const DOCKER_READER: Omit<FormDoc, 'hint'> = {
  fields: [dockerHost, map('labels', 'Fixed labels for every line, as name=value.')],
  slots: { http_client_config: { ...HTTP_CLIENT, hint: 'How Alloy connects to a Docker daemon over HTTP or HTTPS.' } },
  attrs: {
    targets: 'The containers to read, usually from a discovery.docker block.',
    refresh_interval: 'Deprecated: it has no effect.',
  },
  warn: warnSocket,
};

const FILTER: SettingsType = {
  hint: 'Find only some containers, by a filter of the Docker Engine API.',
  repeats: true,
  fields: [
    needed('name', 'The filter, for example "label" or "name".'),
    new ListField('values', { required: true, hint: 'The values of the filter, with commas between them.' }),
  ],
};

export const DOCKER_DISCOVERY: Omit<FormDoc, 'hint'> = {
  fields: [
    dockerHost,
    number('port', 'The port of a container that publishes none. Default: 80.', '80'),
    text('refresh_interval', 'How often the list of containers is read. Default: "1m".', '1m'),
    text('host_networking_host', 'The host of a container in host network mode. Default: "localhost".', 'localhost'),
    flag('match_first_network', 'Take only the first network of a container with several. Default: true.', 'true'),
    ...HTTP_CLIENT.fields!,
  ],
  slots: { filter: FILTER, ...HTTP_CLIENT.slots },
  attrs: HTTP_CLIENT.attrs,
  warn: warnSocket,
};

const PATTERNS = 'Skip files that were not changed for this long. Default: none.';

export const FILE_READER: Omit<FormDoc, 'hint'> = {
  fields: [
    text('encoding', 'The character encoding of the files (an IANA name). Default: UTF-8.'),
    flag('tail_from_end', 'Start at the end of a file that was not read before. Default: false.'),
    new EnumField('on_positions_file_error', {
      restart_from_beginning: 'Read the whole file again.', restart_from_end: 'Go on at the end.', skip: 'Do not read the file.',
    }, { default: 'restart_from_beginning', hint: 'What to do when the saved position is broken.' }),
    text('legacy_positions_file', 'The position file of an older tool, to continue from.'),
  ],
  slots: {
    file_match: {
      hint: 'Read the paths of the targets as patterns such as /var/log/*.log.',
      fields: [
        flag('enabled', 'Whether the paths are patterns. Default: false.'),
        text('sync_period', 'How often the files are searched. Default: "10s".', '10s'),
        text('ignore_older_than', PATTERNS),
      ],
    },
    file_watch: {
      hint: 'How often the files are checked for new lines.',
      fields: [
        text('min_poll_frequency', 'The shortest time between two checks. Default: 250ms.', '250ms'),
        text('max_poll_frequency', 'The longest time between two checks. Default: 250ms.', '250ms'),
      ],
    },
    decompression: {
      hint: 'Read compressed files.',
      fields: [
        new BoolField('enabled', { required: true, hint: 'Whether files are unpacked.' }),
        new EnumField('format', { gz: 'Gzip.', z: 'zlib.', bz2: 'bzip2.' }, { required: true, hint: 'The compression format.' }),
        text('initial_delay', 'The wait before a new compressed file is read. Default: none.'),
      ],
    },
  },
  attrs: { targets: 'The files to read; __path__ is the path of a file.' },
};

export const FILE_FINDER: Omit<FormDoc, 'hint'> = {
  fields: [
    new TargetsField('path_targets', '__path__', {
      required: true,
      hint: 'What to look for, one target per line: __path__=/config/logs/*.log, job=app. __path_exclude__ leaves files out, '
        + 'other names become labels. A pattern with a comma is edited in the text.',
    }),
    text('sync_period', 'How often the files are searched. Default: "10s".', '10s'),
    text('ignore_older_than', PATTERNS),
  ],
};
