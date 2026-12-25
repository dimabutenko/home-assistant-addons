// The connections between components. Only the file of the referring component is changed, and only its attribute.
import type { FileData } from './api.ts';
import type { FileChange } from './change.ts';
import { createComponent } from './component.ts';
import type { ComponentBlock } from './component.ts';
import type { ReferenceField } from './fields.ts';
import type { ComponentEdge } from './graph.ts';
import { writeBlock } from './write.ts';

/** A component and the file it is in. */
export interface Placed {
  block: ComponentBlock;
  file: FileData;
}

/** The file of the component with `refs` in the attribute. */
export function rewire({ block, file }: Placed, field: ReferenceField, refs: readonly string[]): FileChange {
  const values = block.values();
  values[field.name] = field.valueOf(refs, values[field.name]?.text);
  const content = writeBlock(file.source, block, { comment: block.data.comment, values });
  return { name: file.name, before: file, content };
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
