// What a component is, for its card: the kind gives colour and icon, the title is a readable name of the type.
export type Kind = 'rules' | 'source' | 'processing' | 'output' | 'other';

export const KINDS: Record<Exclude<Kind, 'other'>, string> = {
  rules: 'Label rules', source: 'Source', processing: 'Processing', output: 'Output',
};

const TYPES: Record<string, [Kind, string]> = {
  'loki.echo': ['output', 'Console Output'],
  'loki.enrich': ['processing', 'Enricher'],
  'loki.process': ['processing', 'Processor'],
  'loki.relabel': ['rules', 'Label Rules'],
  'loki.rules.kubernetes': ['other', 'Kubernetes Rules'],
  'loki.secretfilter': ['processing', 'Secret Filter'],
  'loki.source.api': ['source', 'HTTP Receiver'],
  'loki.source.awsfirehose': ['source', 'Firehose Receiver'],
  'loki.source.azure_event_hubs': ['source', 'Event Hubs Reader'],
  'loki.source.cloudflare': ['source', 'Cloudflare Reader'],
  'loki.source.docker': ['source', 'Docker Reader'],
  'loki.source.file': ['source', 'File Reader'],
  'loki.source.gcplog': ['source', 'GCP Log Reader'],
  'loki.source.gelf': ['source', 'GELF Receiver'],
  'loki.source.heroku': ['source', 'Heroku Receiver'],
  'loki.source.journal': ['source', 'Journal Reader'],
  'loki.source.kafka': ['source', 'Kafka Reader'],
  'loki.source.kubernetes': ['source', 'Pod Log Reader'],
  'loki.source.kubernetes_events': ['source', 'Kubernetes Events'],
  'loki.source.podlogs': ['source', 'PodLogs Reader'],
  'loki.source.syslog': ['source', 'Syslog Receiver'],
  'loki.source.windowsevent': ['source', 'Windows Events'],
  'loki.write': ['output', 'Loki Output'],
};

export function describe(name: string): { kind: Kind; title: string } {
  const [kind, title] = TYPES[name] ?? ['other', name];
  return { kind, title };
}
