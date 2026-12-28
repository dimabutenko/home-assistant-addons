// The servers that receive requests (loki.source.api). Facts are from the reference pages of Alloy v1.23.0; the values of
// client_auth_type are those that its exporter-toolkit accepts.
import type { Values } from './block.ts';
import { EnumField, number, text } from './fields.ts';
import type { SettingsType } from './settings.ts';

/** The ports that the add-on publishes (config.yaml). */
export const PUBLISHED = '3500';
export const PUBLISHED_UDP = '5514';
const PORTS = `${PUBLISHED}/tcp and ${PUBLISHED_UDP}/udp`;

export const unreachable = (port: string) =>
  `The add-on publishes only the ports ${PORTS}: port ${port} is not reachable from the network.`;

const CLIENT_AUTH = {
  NoClientCert: 'Clients need no certificate.',
  RequestClientCert: 'A certificate is asked for, not required.',
  RequireAnyClientCert: 'A certificate is required, not checked.',
  VerifyClientCertIfGiven: 'A certificate that is sent is checked.',
  RequireAndVerifyClientCert: 'A checked certificate is required.',
};

const TLS_SERVER: SettingsType = {
  hint: 'Serve with TLS.',
  fields: [
    text('cert_file', 'File with the certificate of this server.'),
    text('key_file', 'File with the key of the certificate.'),
    text('client_ca_file', 'File with the CA that checks client certificates.'),
    new EnumField('client_auth_type', CLIENT_AUTH, {
      default: 'NoClientCert', hint: 'Whether clients must show a certificate. Default: "NoClientCert".',
    }),
  ],
  attrs: {
    cert_pem: 'The certificate of this server as PEM text.',
    key_pem: 'The key of the certificate as PEM text.',
    client_ca_pem: 'The CA that checks client certificates, as PEM text.',
  },
  warn: ({ client_ca_file: ca, client_auth_type: type }: Values): Record<string, string> =>
    (ca && (!type || type.text === 'NoClientCert')
      ? { client_auth_type: 'With a client CA, choose a type that asks for a certificate: Alloy does not load it otherwise.' } : {}),
};

const listen = (port: string, portHint: string) => [
  text('listen_address', 'The network address the server listens on. Default: all addresses.'),
  number('listen_port', portHint, port),
  number('conn_limit', 'The most connections at the same time. Default: 0, no limit.', '0'),
];

const HTTP: SettingsType = {
  hint: 'The HTTP server that receives the requests.',
  fields: [
    ...listen('8080', 'The port of the server. Default: 8080.'),
    text('server_idle_timeout', 'An idle connection is closed after this time. Default: "120s".', '120s'),
    text('server_read_timeout', 'The longest time to read a request. Default: "30s".', '30s'),
    text('server_write_timeout', 'The longest time to write a response. Default: "30s".', '30s'),
  ],
  slots: { tls: TLS_SERVER },
  warn: ({ listen_port: port }: Values): Record<string, string> =>
    (port?.expression || port?.text === PUBLISHED ? {} : { listen_port: unreachable(port?.text ?? '8080') }),
};

const GRPC: SettingsType = {
  hint: 'The gRPC server that receives the requests.',
  fields: [
    ...listen('0', 'The port of the server. Default: 0, a free port is picked.'),
    text('max_connection_age', 'A connection is closed after this time. Default: never.'),
    text('max_connection_age_grace', 'Extra time before the connection is closed by force. Default: no limit.'),
    text('max_connection_idle', 'An idle connection is closed after this time. Default: never.'),
    number('server_max_concurrent_streams', 'The most gRPC calls at the same time; 0: no limit. Default: 100.', '100'),
    number('server_max_recv_msg_size', 'The largest message that is received, in bytes. Default: 4194304 (4 MiB).', '4194304'),
    number('server_max_send_msg_size', 'The largest message that is sent, in bytes. Default: 4194304 (4 MiB).', '4194304'),
  ],
  slots: { tls: TLS_SERVER },
  warn: ({ listen_port: port }: Values): Record<string, string> => (port?.expression || port?.text === PUBLISHED ? {} : {
    listen_port: `The add-on publishes only the ports ${PORTS}: this server is reachable by other add-ons, not from the network.`,
  }),
};

export const SERVERS = { http: HTTP, grpc: GRPC };
