// Blocks that several component types have.
import type { BlockDoc } from './doc.ts';

const tlsClient: BlockDoc = {
  hint: 'TLS settings for the connection.',
  attrs: {
    ca_file: 'File with the CA certificate that checks the server.',
    ca_pem: 'The same CA certificate as PEM text.',
    cert_file: 'File with the client certificate.',
    cert_pem: 'The client certificate as PEM text.',
    key_file: 'File with the key of the client certificate.',
    key_pem: 'The key of the client certificate as PEM text.',
    insecure_skip_verify: 'true: the certificate of the server is not checked.',
    min_version: 'The oldest TLS version that is accepted.',
    server_name: 'The server name that the certificate must match.',
  },
};

const basicAuth: BlockDoc = {
  hint: 'Log in with a user name and a password.',
  attrs: {
    username: 'The user name.',
    password: 'The password.',
    password_file: 'File that holds the password, instead of writing it here.',
  },
};

const authorization: BlockDoc = {
  hint: 'Send an Authorization header with each request.',
  attrs: {
    type: 'The kind of the header value, for example "Bearer".',
    credentials: 'The secret value.',
    credentials_file: 'File that holds the secret value.',
  },
};

const oauth2: BlockDoc = {
  hint: 'Log in with OAuth 2.0: a token is fetched and sent with each request.',
  attrs: {
    client_id: 'The id of this client at the token service.',
    client_secret: 'The secret of this client.',
    client_secret_file: 'File that holds the client secret.',
    token_url: 'The address the token is fetched from.',
    scopes: 'The permissions that are asked for.',
    endpoint_params: 'Additional parameters of the token address.',
  },
  blocks: { tls_config: tlsClient },
};

/** The settings and blocks of an HTTP client. */
export const HTTP_CLIENT_ATTRS: Record<string, string> = {
  bearer_token: 'A token that is sent with each request.',
  bearer_token_file: 'File that holds the token.',
  enable_http2: 'Whether HTTP/2 is used. Default: true.',
  follow_redirects: 'Whether redirects of the server are followed. Default: true.',
  http_headers: 'Own HTTP headers for each request.',
  proxy_url: 'The HTTP proxy the requests go through.',
  no_proxy: 'Addresses that are reached without the proxy.',
  proxy_from_environment: 'Take the proxy from the environment variables. Default: false.',
  proxy_connect_header: 'Headers for the proxy when a tunnel is opened.',
};

export const HTTP_CLIENT_BLOCKS: Record<string, BlockDoc> = {
  authorization, basic_auth: basicAuth, oauth2, tls_config: tlsClient,
};

const tlsServer: BlockDoc = {
  hint: 'Serve with TLS.',
  attrs: {
    cert_file: 'File with the certificate of this server.',
    cert_pem: 'The certificate of this server as PEM text.',
    key_file: 'File with the key of the certificate.',
    key_pem: 'The key of the certificate as PEM text.',
    client_ca_file: 'File with the CA that checks client certificates.',
    client_ca_pem: 'The same CA as PEM text.',
    client_auth_type: 'Whether clients must show a certificate. Default: "NoClientCert".',
  },
};

const listen = {
  listen_address: 'The network address the server listens on. Default: all addresses.',
  conn_limit: 'The most connections at the same time. 0: no limit.',
};

export const HTTP_SERVER: BlockDoc = {
  hint: 'The HTTP server that receives the requests.',
  attrs: {
    ...listen,
    listen_port: 'The port of the server. Default: 8080.',
    server_idle_timeout: 'An idle connection is closed after this time. Default: "120s".',
    server_read_timeout: 'The longest time to read a request. Default: "30s".',
    server_write_timeout: 'The longest time to write a response. Default: "30s".',
  },
  blocks: { tls: tlsServer },
};

export const GRPC_SERVER: BlockDoc = {
  hint: 'The gRPC server that receives the requests.',
  attrs: {
    ...listen,
    listen_port: 'The port of the server. Default: 0, a free port is picked.',
    max_connection_age: 'A connection is closed after this time. Default: never.',
    max_connection_age_grace: 'Extra time before the connection is closed by force.',
    max_connection_idle: 'An idle connection is closed after this time. Default: never.',
    server_max_concurrent_streams: 'The most gRPC calls at the same time. Default: 100.',
    server_max_recv_msg_size: 'The largest message that is received. Default: 4MB.',
    server_max_send_msg_size: 'The largest message that is sent. Default: 4MB.',
  },
  blocks: { tls: tlsServer },
};
