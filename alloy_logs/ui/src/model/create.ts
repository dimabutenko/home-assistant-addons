// A component that is not in any file yet. It gets a file of its own, and a source can be connected to it in the same save.
import type { ComponentData, FileData } from './api.ts';
import type { FileChange } from './change.ts';
import { createComponent } from './component.ts';
import type { ComponentBlock } from './component.ts';
import { emptyOrigin, originNode } from './draft.ts';
import { components } from './graph.ts';
import { indentUnit } from './lines.ts';
import { rewire } from './wiring.ts';
import { writeBlock } from './write.ts';
import type { Changes } from './write.ts';

/** A source that could use the rules of the new component. */
export interface SourceChoice {
  id: string;
  /** The component whose rules it uses now. */
  from?: string;
  /** Why it cannot be chosen. */
  blocked?: string;
}

/** A block of the type with this label, before anything is set. */
function blank(name: string, label: string): ComponentData {
  const node = originNode(emptyOrigin(`${name} ${JSON.stringify(label)}`));
  return { ...node, id: `${name}.${label}`, name, label, stages: [], refs: [], rules: [] };
}

export class NewComponent {
  readonly name: string;
  /** For the title and the fields of the form. */
  readonly block: ComponentBlock;
  private readonly files: FileData[];

  constructor(name: string, files: FileData[]) {
    this.name = name;
    this.files = files;
    this.block = createComponent(blank(name, ''));
  }

  id(label: string): string {
    return `${this.name}.${label}`;
  }

  fileName(label: string): string {
    return `${this.id(label)}.alloy`;
  }

  labelProblem(label: string): string | undefined {
    if (!label) return 'Required.';
    if (!/^[A-Za-z_]\w*$/.test(label)) return 'Letters, digits and _, not starting with a digit.';
    const taken = components({ files: this.files, stale: false, editable: true }).find((c) => c.id === this.id(label));
    if (taken) return `${taken.id} is already in ${taken.file}.`;
    return this.files.some((f) => f.name === this.fileName(label)) ? `${this.fileName(label)} already exists.` : undefined;
  }

  /** The sources it can be connected to; none if its type gives no rules. */
  sources(): SourceChoice[] {
    if (!this.block.portOf('rules')) return [];
    return this.sourceBlocks().map(({ block, field }) => {
      const refs = block.refsIn(field);
      return {
        id: block.data.id,
        from: refs?.[0]?.replace(/\.[^.]+$/, ''),
        blocked: refs ? undefined : `its ${field.name} is not ${field.shape}`,
      };
    });
  }

  private sourceBlocks() {
    return this.files.flatMap((file) => file.components.flatMap((data) => {
      const block = createComponent(data);
      const field = block.references.find((f) => f.signal === 'rules');
      return field ? [{ block, field, file }] : [];
    }));
  }

  /** The new file, and the file of the source that is to use it. The new one is first: the other refers to it. */
  changes(label: string, changes: Changes, sourceId?: string): FileChange[] {
    const block = createComponent(blank(this.name, label));
    const unit = indentUnit(this.files.flatMap((f) => f.source.split('\n')));
    const content = `${writeBlock(block.data.raw, block, changes, unit)}\n`;
    const out: FileChange[] = [{ name: this.fileName(label), content }];
    const chosen = this.sourceBlocks().find((s) => s.block.data.id === sourceId);
    if (chosen) {
      const ref = `${this.id(label)}.${this.block.portOf('rules')}`;
      out.push(rewire(chosen, chosen.field, chosen.field.plug(chosen.block.refsIn(chosen.field) ?? [], ref)));
    }
    return out;
  }
}
