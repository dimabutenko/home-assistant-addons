// How a component connects to another program: TLS and the ways to log in. Facts are from the reference pages of Alloy v1.23.0.
// No field for a secret or for PEM text (it has several lines): both are only explained, and stay as they are in the file.
import { EnumField, ListField, flag, map, needed, text } from './fields.ts';
import { docOf } from './settings.ts';
import type { SettingsType, Slots } from './settings.ts';

const TLS_VERSIONS = { TLS10: 'TLS 1.0', TLS11: 'TLS 1.1', TLS12: 'TLS 1.2 (the default minimum)', TLS13: 'TLS 1.3' };

export const TLS_CLIENT: SettingsType = {
  hint: 'TLS settings for the connection.',
  fields: [
    text('ca_file', 'File with the CA certificate that checks the other side.'),
    text('cert_file', 'File with the certificate of this side.'),
    text('key_file', 'File with the key of that certificate.'),
    new EnumField('min_version', TLS_VERSIONS, { hint: 'The oldest TLS version that is accepted. Default: TLS 1.2.' }),
    text('server_name', 'The server name that the certificate must match.'),
    flag('insecure_skip_verify', 'true: the certificate of the server is not checked. Default: false.'),
  ],
  attrs: {
    ca_pem: 'The CA certificate as PEM text.',
    cert_pem: 'The certificate as PEM text.',
    key_pem: 'The key of the certificate as PEM text.',
  },
};

export const BASIC_AUTH: SettingsType = {
  hint: 'Log in with a user name and a password.',
  fields: [
    text('username', 'The user name.'),
    text('password_file', 'File that holds the password, instead of writing it here.'),
  ],
  attrs: { password: 'The password.' },
};

const AUTHORIZATION: SettingsType = {
  hint: 'Send an Authorization header with each request.',
  fields: [
    text('type', 'The kind of the header value, for example "Bearer".'),
    text('credentials_file', 'File that holds the secret value.'),
  ],
  attrs: { credentials: 'The secret value.' },
};

const proxyFields = [
  text('proxy_url', 'The HTTP proxy the requests go through.'),
  text('no_proxy', 'Addresses that are reached without the proxy, with commas between them.'),
  flag('proxy_from_environment', 'Take the proxy from the environment variables. Default: false.'),
];
const proxyAttrs = { proxy_connect_header: 'Headers for the proxy when a tunnel is opened.' };

const JWT = 'urn:ietf:params:oauth:grant-type:jwt-bearer';

const OAUTH2: SettingsType = {
  hint: 'Log in with OAuth 2.0: a token is fetched and sent with each request.',
  fields: [
    needed('client_id', 'The id of this client at the token service.'),
    needed('token_url', 'The address the token is fetched from.'),
    new EnumField('grant_type', { client_credentials: 'With a client secret.', [JWT]: 'With a signed JWT.' }, {
      default: 'client_credentials', hint: 'How the token is asked for.',
    }),
    text('client_secret_file', 'File that holds the client secret. With client_credentials, this or client_secret in the text is needed.'),
    new ListField('scopes', { hint: 'The permissions that are asked for, with commas between them.' }),
    map('endpoint_params', 'Additional parameters of the token address, as name=value.'),
    text('audience', 'JWT grant: the audience claim. Default: token_url.'),
    text('iss', 'JWT grant: the issuer claim. Default: client_id.'),
    text('client_certificate_key_file', 'JWT grant: file with the private key that signs.'),
    text('client_certificate_key_id', 'JWT grant: the id of that key.'),
    new EnumField('signature_algorithm', { RS256: '', RS384: '', RS512: '' }, {
      default: 'RS256', hint: 'JWT grant: the signing algorithm. Default: RS256.',
    }),
    ...proxyFields,
  ],
  slots: { tls_config: TLS_CLIENT },
  attrs: {
    client_secret: 'The secret of this client.',
    client_certificate_key: 'JWT grant: the private key that signs.',
    claims: 'JWT grant: further claims.',
    ...proxyAttrs,
  },
};

const AUTH_SLOTS: Slots = { authorization: AUTHORIZATION, basic_auth: BASIC_AUTH, oauth2: OAUTH2, tls_config: TLS_CLIENT };

/** The settings and blocks of an HTTP client. */
export const HTTP_CLIENT: SettingsType = {
  hint: 'How Alloy connects to the server over HTTP.',
  fields: [
    text('bearer_token_file', 'File that holds a token that is sent with each request.'),
    flag('enable_http2', 'Whether HTTP/2 is used. Default: true.', 'true'),
    flag('follow_redirects', 'Whether redirects of the server are followed. Default: true.', 'true'),
    ...proxyFields,
  ],
  slots: AUTH_SLOTS,
  attrs: {
    bearer_token: 'A token that is sent with each request.',
    http_headers: 'Own HTTP headers for each request.',
    ...proxyAttrs,
  },
};

/** The same for a block that only explains them in its text. */
export const HTTP_CLIENT_DOC = docOf(HTTP_CLIENT);
