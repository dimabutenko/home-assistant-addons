// Components, stages and rules are all Alloy blocks: a comment, a byte range and attributes. A block type declares its fields; the
// form, the tiles and the writing back of changes work on any block.
import type { NodeData } from './api.ts';
import { stringLiteral } from './fields.ts';
import type { Field, Value } from './fields.ts';

/** By field name; undefined: the attribute is not there. */
export type Values = Record<string, Value | undefined>;

/** The value of a string literal; any other expression is returned as written, on one line. */
export function literal(raw: string): string {
  return stringLiteral(raw) ?? raw.replace(/\s*\n\s*/g, ' ');
}

export abstract class Block<D extends NodeData = NodeData> {
  readonly data: D;
  readonly fields: readonly Field[];

  constructor(data: D, fields: readonly Field[] = []) {
    this.data = data;
    this.fields = fields;
  }

  abstract get title(): string;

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
