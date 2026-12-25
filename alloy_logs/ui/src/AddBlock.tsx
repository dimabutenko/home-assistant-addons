import { useState } from 'react';
import { CreateForm } from './CreateForm.tsx';
import type { FileData } from './model/api.ts';
import { CREATABLE } from './model/component.ts';
import type { Page } from './model/component.ts';
import { NewComponent } from './model/create.ts';
import { SidePanel } from './SidePanel.tsx';
import { Hinted } from './Tooltip.tsx';

interface Props {
  files: FileData[];
  dirty: boolean;
  onDirty: (dirty: boolean) => void;
  onClose: () => void;
  /** The saved files, and the new component with its page. */
  onSaved: (names: string, page: Page | undefined, id: string) => void;
  onReload: () => void;
}

/** The side panel that adds a block: first its type, then the form of that type. */
export function AddBlock({ files, dirty, onClose, onSaved, ...form }: Props) {
  // The files as they were when the panel was opened: their hashes belong to the texts that are changed.
  const [base] = useState(files);
  const [types] = useState(() => CREATABLE.map((name) => new NewComponent(name, base)));
  const [chosen, setChosen] = useState<NewComponent>();

  return (
    <SidePanel
      title={chosen ? `New ${chosen.block.title}` : 'Add block'} where={chosen?.name ?? 'Choose the type.'} dirty={dirty}
      hint={chosen?.block.hint}
      onClose={onClose}
    >
      {chosen ? (
        <CreateForm
          component={chosen} {...form} onCancel={() => setChosen(undefined)}
          onSaved={(names, id) => onSaved(names, chosen.block.page, id)}
        />
      ) : (
        <div className="types">
          {types.map((type) => (
            <Hinted key={type.name} about={type.name} text={type.block.hint}>
              <button type="button" className={`tile kind-${type.block.kind}`} onClick={() => setChosen(type)}>
                <strong>{type.block.title}</strong>
                <span>{type.name}</span>
              </button>
            </Hinted>
          ))}
        </div>
      )}
    </SidePanel>
  );
}
