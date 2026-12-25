// The connections between components. Only the file of the referring component is changed, and only its attribute.
import type { ArgData, FileData } from './api.ts';
import type { FileChange } from './change.ts';
import { createComponent } from './component.ts';
import type { ComponentBlock } from './component.ts';
import type { ReferenceField } from './fields.ts';
import type { ComponentEdge } from './graph.ts';
import { ByteText } from './splice.ts';
import { writeBlock } from './write.ts';

/** A component and the file it is in. */
export interface Placed {
  block: ComponentBlock;
  file: FileData;
}

/** What one attribute is to name. */
type Edit = readonly [ReferenceField, readonly string[]];

/** `source` with these references in the attributes of the block. */
function withRefs(source: string, block: ComponentBlock, edits: readonly Edit[]): string {
  const values = block.values();
  for (const [field, refs] of edits) values[field.name] = field.valueOf(refs, values[field.name]?.text);
  return writeBlock(source, block, { comment: block.data.comment, values });
}

/** The file of the component with `refs` in the attribute. */
export function rewire({ block, file }: Placed, field: ReferenceField, refs: readonly string[]): FileChange {
  return { name: file.name, before: file, content: withRefs(file.source, block, [[field, refs]]) };
}

/** The changes that remove a component, and what that disconnects. */
export type Removal = { changes: FileChange[]; notes: string[] } | { reason: string };

/** The line of the file where the attribute of the block is, also inside a nested block. */
function lineOf({ block, file }: Placed, attr: string): number {
  const find = (args: ArgData[]): ArgData | undefined => args.reduce<ArgData | undefined>(
    (found, a) => found ?? (a.name === attr && a.nameStart < a.start ? a : find(a.args ?? [])), undefined);
  const arg = find(block.data.args);
  const { line, start } = block.data;
  return arg ? line + new ByteText(file.source).text(start, arg.nameStart).split('\n').length - 1 : line;
}

/** The changed files, or why nothing can be changed. */
export type Outcome = { changes: FileChange[] } | { reason: string };

/** The attribute that a line from one component to another goes into. */
interface Plug {
  holder: Placed;
  field: ReferenceField;
  ref: string;
}

const asText = (id: string, field: ReferenceField) => `${field.name} of ${id} is not ${field.shape}: change its text.`;

/** The components of all files and what can be done with the lines between them, `from` and `to` as the graph draws them. */
export class Wiring {
  private readonly placed: ReadonlyMap<string, Placed>;

  constructor(files: FileData[]) {
    this.placed = new Map(files.flatMap((file) =>
      file.components.map((data) => [data.id, { block: createComponent(data), file }])));
  }

  /** true: one has an attribute for something that the other one offers. */
  matches(from: string, to: string): boolean {
    return !!this.plug(from, to);
  }

  /** What the attribute of `holder` may name; `holder` may be a block that is not in a file yet. */
  choices(holder: string, field: ReferenceField): string[] {
    return [...this.placed].flatMap(([id, { block }]) => {
      const port = block.portOf(field.signal);
      return port && id !== holder && !this.dependsOn(id, holder) ? [`${id}.${port}`] : [];
    });
  }

  /** The sources and processors of log lines that have no path to a `loki.write`. */
  sendsNowhere(): Set<string> {
    return new Set([...this.placed].flatMap(([id, { block }]) =>
      block.kind !== 'rules' && this.forwardOf(block) && !this.reachesWrite(id) ? [id] : []));
  }

  private forwardOf(block: ComponentBlock): ReferenceField | undefined {
    return block.references.find((f) => f.push && f.signal === 'logs');
  }

  /** true also where the path leaves what is known: an unknown type or an expression that stays text. */
  private reachesWrite(id: string, seen = new Set<string>()): boolean {
    const block = this.placed.get(id)?.block;
    if (!block?.known || block.data.name === 'loki.write') return true;
    if (seen.has(id)) return false;
    seen.add(id);
    const field = this.forwardOf(block);
    if (!field) return false;
    const refs = block.refsIn(field);
    return !refs || refs.some((ref) => this.reachesWrite(ref.slice(0, ref.lastIndexOf('.')), seen));
  }

  connect(from: string, to: string): Outcome {
    const plug = this.plug(from, to);
    if (!plug) return { reason: `${from} has nothing that ${to} can take.` };
    const { holder, field, ref } = plug;
    const id = holder.block.data.id;
    const refs = holder.block.refsIn(field);
    if (!refs) return { reason: asText(id, field) };
    if (refs.includes(ref)) return { reason: `${from} and ${to} are connected already.` };
    const other = id === from ? to : from;
    if (this.dependsOn(other, id)) return { reason: 'This would close a loop: Alloy does not load such a configuration.' };
    return { changes: [rewire(holder, field, field.plug(refs, ref))] };
  }

  disconnect({ source, target, data, attr }: ComponentEdge): Outcome {
    const [id, other] = data ? [source, target] : [target, source];
    const holder = this.placed.get(id);
    const field = holder?.block.references.find((f) => f.name === attr);
    if (!holder || !field) return { reason: `${attr} of ${id} is not edited here: change its text.` };
    const refs = holder.block.refsIn(field);
    if (!refs) return { reason: asText(id, field) };
    return { changes: [rewire(holder, field, refs.filter((ref) => !ref.startsWith(`${other}.`)))] };
  }

  /** Takes the component out, together with every reference to it. */
  remove(id: string): Removal {
    const target = this.placed.get(id);
    if (!target) return { reason: `${id} is not in the files.` };
    const notes: string[] = [];
    /** What is to be done to the blocks of each file. */
    const work = new Map<FileData, { block: ComponentBlock; edits?: Edit[] }[]>([[target.file, [{ block: target.block }]]]);
    for (const [other, holder] of this.placed) {
      const used = holder.block.data.refs.filter((ref) => ref.target === id);
      if (other === id || !used.length) continue;
      const edits: Edit[] = [];
      for (const attr of new Set(used.map((ref) => ref.attr))) {
        const field = holder.block.references.find((f) => f.name === attr);
        const refs = field && holder.block.refsIn(field);
        const kept = refs?.filter((ref) => !ref.startsWith(`${id}.`));
        const own = used.filter((ref) => ref.attr === attr);
        // Every use of the component must be an item of the attribute: not a part of an expression or of a nested block.
        if (!field || !refs || !kept || refs.length - kept.length !== own.length) {
          return {
            reason: `${other} uses ${id} in ${attr} (${holder.file.name}, line ${lineOf(holder, attr)}) `
              + 'in a way that cannot be removed here: change that text first.',
          };
        }
        edits.push([field, kept]);
        notes.push(own.some((ref) => ref.export === 'receiver')
          ? `${other} stops sending to ${id}.`
          : `${other} no longer takes ${field.signal} from ${id}.`);
      }
      work.set(holder.file, [...work.get(holder.file) ?? [], { block: holder.block, edits }]);
    }
    for (const ref of target.block.data.refs) {
      if (ref.target === id) continue;
      notes.push(ref.export === 'receiver' ? `${id} stops sending to ${ref.target}.` : `${id} no longer takes from ${ref.target}.`);
    }

    const changes = [...work].map(([file, blocks]): FileChange => {
      // From the end, so that the places of the blocks in front stay valid.
      const content = [...blocks].sort((a, b) => b.block.data.start - a.block.data.start).reduce(
        (source, { block, edits }) =>
          edits ? withRefs(source, block, edits) : new ByteText(source).withoutBlock(block.data),
        file.source);
      return { name: file.name, before: file, content: /[^\s\ufeff]/.test(content) ? content : undefined };
    });
    // The file of the component comes last: the others stop referring to it first.
    changes.push(...changes.splice(0, 1));
    const own = changes.at(-1)!;
    notes.push(own.content === undefined ? `${own.name} is removed.` : `${own.name} stays: it holds more than this block.`);
    return { changes, notes: [...new Set(notes)] };
  }

  private plug(from: string, to: string): Plug | undefined {
    const one = this.placed.get(from);
    const other = this.placed.get(to);
    if (!one || !other || one === other) return undefined;
    // What `from` sends goes into its attribute, what `to` takes into the one of `to`.
    for (const [holder, offering, push] of [[one, other, true], [other, one, false]] as const) {
      for (const field of holder.block.references) {
        const port = field.push === push ? offering.block.portOf(field.signal) : undefined;
        if (port) return { holder, field, ref: `${offering.block.data.id}.${port}` };
      }
    }
    return undefined;
  }

  /** true: `id` refers to `other`, directly or over others. */
  private dependsOn(id: string, other: string, seen = new Set<string>()): boolean {
    if (id === other) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return !!this.placed.get(id)?.block.data.refs.some((ref) => this.dependsOn(ref.target, other, seen));
  }
}
