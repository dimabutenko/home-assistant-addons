// Nested blocks with a form (`listener`, `endpoint`, ...): each is a declaration, described by its fields and its own nested
// blocks. A form is the values of a block and of the nested blocks in its slots.
import type { NodeData } from './api.ts';
import { Block } from './block.ts';
import type { Values } from './block.ts';
import type { BlockDoc } from './doc.ts';
import { emptyOrigin, originNode } from './draft.ts';
import type { Field } from './fields.ts';

/** What a block with a form declares. `attrs` and `blocks` describe the parts of its text that have no field. */
export interface FormDoc extends BlockDoc {
  fields?: readonly Field[];
  slots?: Slots;
  /** By slot name, why the block should be there: shown while it is not. */
  missing?: Record<string, string>;
  /** What can be saved but may not work, by field name. */
  warn?: (values: Values) => Record<string, string>;
}

export interface SettingsType extends FormDoc {
  /** At least one is needed. */
  required?: boolean;
  /** There may be several. */
  repeats?: boolean;
}

export type Slots = Readonly<Record<string, SettingsType>>;

export class SettingsBlock extends Block {
  readonly name: string;
  readonly slotType: SettingsType;

  constructor(name: string, type: SettingsType, data: NodeData) {
    super(data, type.fields, type.slots);
    this.name = name;
    this.slotType = type;
  }

  get title(): string {
    return this.name;
  }

  get hint(): string {
    return this.slotType.hint;
  }

  summary(): string {
    return '';
  }

  override warnings(values: Values): Record<string, string> {
    return this.slotType.warn?.(values) ?? {};
  }
}

/** A nested block that is not in any file yet. */
export const blankSettings = (name: string, type: SettingsType) =>
  new SettingsBlock(name, type, originNode(emptyOrigin(name)));

export interface Form {
  values: Values;
  children: Record<string, Child[]>;
}

export interface Child extends Form {
  /** Tells the blocks of a slot apart while the form is open. */
  key: number;
  block: SettingsBlock;
  /** true: the block is in the text. */
  saved: boolean;
}

let added = 0;

/** A new block of a slot; the required blocks inside it are there from the start. */
export function newChild(name: string, type: SettingsType): Child {
  const block = blankSettings(name, type);
  return { key: --added, block, saved: false, ...startForm(block, {}) };
}

/** The form of a block that is being created. */
export function startForm(block: Block, values: Values): Form {
  const children = Object.fromEntries(Object.entries(block.slots).map(([name, type]) =>
    [name, type.required ? [newChild(name, type)] : []]));
  return { values, children };
}

/** The form of a saved block. */
export function formOf(block: Block): Form {
  const children = Object.fromEntries(Object.entries(block.slots).map(([name, type]) => [
    name,
    block.nested(name).map((data) => {
      const own = new SettingsBlock(name, type, data);
      return { key: data.start, block: own, saved: true, ...formOf(own) };
    }),
  ]));
  return { values: block.values(), children };
}

/** true if nothing of the form, nested blocks included, stands in the way of a save. */
export function complete(block: Block, { values, children }: Form): boolean {
  return Object.keys(block.validate(values)).length === 0
    && Object.entries(block.slots).every(([name, type]) =>
      (!type.required || children[name].length > 0) && children[name].every((c) => complete(c.block, c)));
}

/** The description of a block for its text: the fields of the form are attributes and blocks of the text too. */
export function docOf({ hint, fields = [], slots = {}, attrs, blocks }: FormDoc): BlockDoc {
  return {
    hint,
    attrs: { ...Object.fromEntries(fields.map((f) => [f.name, f.hint])), ...attrs },
    blocks: { ...blocks, ...Object.fromEntries(Object.entries(slots).map(([name, type]) => [name, docOf(type)])) },
  };
}
