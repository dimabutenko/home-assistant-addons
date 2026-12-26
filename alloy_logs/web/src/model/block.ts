// Components, stages and rules are all Alloy blocks: a comment, a byte range and attributes. A block type declares its fields; the
// form, the tiles and the writing back of changes work on any block.
import type { NodeData } from './api.ts';
import { stringLiteral } from './fields.ts';
import type { Field, Value } from './fields.ts';
import type { Slots } from './settings.ts';

/** By field name; undefined: the attribute is not there. */
export type Values = Record<string, Value | undefined>;

/** The value of a string literal; any other expression is returned as written, on one line. */
export function literal(raw: string): string {
  return stringLiteral(raw) ?? raw.replace(/\s*\n\s*/g, ' ');
}

// Names that are not their words with spaces.
const NAMES: Record<string, string> = {
  cri: 'CRI', json: 'JSON', geoip: 'GeoIP', split_json: 'Split JSON', eventlogmessage: 'Event log message', windowsevent: 'Windows event',
  hashmod: 'Hash mod', labelmap: 'Label map', labeldrop: 'Label drop', labelkeep: 'Label keep', keepequal: 'Keep equal',
  dropequal: 'Drop equal',
};

/** A stage type or a rule action as the cards show it. */
export function readableName(type: string): string {
  return Object.hasOwn(NAMES, type) ? NAMES[type] : type.charAt(0).toUpperCase() + type.slice(1).replaceAll('_', ' ');
}

export interface Group {
  title: string;
  fields: readonly Field[];
}

/** By card title, the names of the fields in it. */
export type Grouping = Readonly<Record<string, readonly string[]>>;

export abstract class Block<D extends NodeData = NodeData> {
  readonly data: D;
  readonly fields: readonly Field[];
  /** The nested blocks that have a form, by name. */
  readonly slots: Slots;

  constructor(data: D, fields: readonly Field[] = [], slots: Slots = {}) {
    this.data = data;
    this.fields = fields;
    this.slots = slots;
  }

  abstract get title(): string;

  /** What the type declares about its cards; undefined: one card. */
  protected get grouping(): Grouping | undefined {
    return undefined;
  }

  /** The fields as the form shows them, in cards with a title. */
  get groups(): Group[] {
    const declared = this.grouping;
    if (!declared) return this.fields.length ? [{ title: 'Settings', fields: this.fields }] : [];
    return Object.entries(declared).map(([title, names]) =>
      ({ title, fields: names.map((name) => this.fields.find((f) => f.name === name)!) }));
  }

  /** What the block does. */
  abstract get hint(): string;

  /** One line that tells blocks of the same type apart. */
  abstract summary(): string;

  protected value(name: string): string {
    const arg = this.data.args.find((a) => a.name === name);
    return arg ? literal(arg.raw) : '';
  }

  /** The fields as the file has them. */
  values(): Values {
    return Object.fromEntries(this.fields.map((field) => {
      const arg = this.data.args.find((a) => a.name === field.name);
      return [field.name, arg && field.read(arg.raw)];
    }));
  }

  /** The data of the nested blocks of this name, in their order. */
  nested(name: string): NodeData[] {
    const { args } = this.data;
    // A block begins with its name, an attribute has its value behind it.
    return args.filter((a) => a.name === name && a.nameStart === a.start).map((a) => ({
      comment: '', commentStart: a.start, line: 0, start: a.start, end: a.end, raw: a.raw, args: a.args ?? [],
    }));
  }

  /** What can be saved but may not work, by field name. */
  warnings(_values: Values): Record<string, string> {
    return {};
  }

  /** The fields that cannot be set with these values, each with the reason. */
  disabled(_values: Values): Record<string, string> {
    return {};
  }

  /** What is to be written: a field that is off keeps only its default. */
  effective(values: Values): Values {
    const off = this.disabled(values);
    return Object.fromEntries(this.fields.map((field) => {
      const value = values[field.name];
      return [field.name, value && off[field.name] && !field.isDefault(value) ? undefined : value];
    }));
  }

  /** Why the values cannot be saved, by field name. */
  validate(values: Values): Record<string, string> {
    const off = this.disabled(values);
    const problems: Record<string, string> = {};
    for (const field of this.fields) {
      if (off[field.name]) continue;
      const value = values[field.name];
      const problem = value ? field.check(value) : field.required ? 'Required.' : undefined;
      if (problem) problems[field.name] = problem;
    }
    return problems;
  }
}
