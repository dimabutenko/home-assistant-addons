// The top-level components. A type is a declaration: what it is for its card, its settings and, if it has a page, its class.
import type { ComponentData } from './api.ts';
import { Block } from './block.ts';
import type { Values } from './block.ts';
import type { ChainKind } from './chain.ts';
import { NumberField, ReferenceField, StringField } from './fields.ts';
import type { Field } from './fields.ts';
import type { Kind } from './kinds.ts';
import { RULE_CHAIN } from './rule.ts';
import { STAGE_CHAIN } from './stage.ts';
import { writeBlock } from './write.ts';

interface Declaration {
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

const forwardTo = new ReferenceField('forward_to', { required: true });
const relabelRules = new ReferenceField('relabel_rules');

/** The sources that accept `relabel_rules` (`alloy validate` of v1.23.0). */
const withRules = (title: string): Declaration => ({ kind: 'source', title, cls: SourceComponent, fields: [relabelRules] });

const TYPES: Record<string, Declaration> = {
  'discovery.relabel': {
    kind: 'rules', title: 'Target Rules', cls: RelabelComponent, fields: [new ReferenceField('targets', { required: true })],
  },
  'loki.echo': { kind: 'output', title: 'Console Output' },
  'loki.enrich': { kind: 'processing', title: 'Enricher' },
  'loki.process': { kind: 'processing', title: 'Processor', cls: ProcessComponent },
  'loki.relabel': {
    kind: 'rules', title: 'Label Rules', cls: RelabelComponent,
    fields: [forwardTo, new NumberField('max_cache_size', { default: '10000' })],
    create: { forward_to: '[]' }, givesRules: true,
  },
  'loki.rules.kubernetes': { kind: 'other', title: 'Kubernetes Rules' },
  'loki.secretfilter': { kind: 'processing', title: 'Secret Filter' },
  'loki.source.api': withRules('HTTP Receiver'),
  'loki.source.awsfirehose': withRules('Firehose Receiver'),
  'loki.source.azure_event_hubs': withRules('Event Hubs Reader'),
  'loki.source.cloudflare': { kind: 'source', title: 'Cloudflare Reader' },
  'loki.source.docker': withRules('Docker Reader'),
  'loki.source.file': { kind: 'source', title: 'File Reader' },
  'loki.source.gcplog': withRules('GCP Log Reader'),
  'loki.source.gelf': withRules('GELF Receiver'),
  'loki.source.heroku': withRules('Heroku Receiver'),
  'loki.source.journal': withRules('Journal Reader'),
  'loki.source.kafka': withRules('Kafka Reader'),
  'loki.source.kubernetes': { kind: 'source', title: 'Pod Log Reader' },
  'loki.source.kubernetes_events': { kind: 'source', title: 'Kubernetes Events' },
  'loki.source.podlogs': { kind: 'source', title: 'PodLogs Reader' },
  'loki.source.syslog': withRules('Syslog Receiver'),
  'loki.source.windowsevent': { kind: 'source', title: 'Windows Events' },
  'loki.write': { kind: 'output', title: 'Loki Output' },
  'prometheus.relabel': {
    kind: 'rules', title: 'Metric Rules', cls: PrometheusRelabelComponent,
    fields: [forwardTo, new NumberField('max_cache_size', { default: '100000' }), new StringField('cache_ttl', { default: '0' })],
  },
};

/** The types a component can be created of. */
export const CREATABLE: readonly string[] = Object.keys(TYPES).filter((name) => TYPES[name].create);

export function createComponent(data: ComponentData): ComponentBlock {
  const declaration = TYPES[data.name] ?? { kind: 'other', title: data.name };
  return new (declaration.cls ?? ComponentBlock)(data, declaration);
}
