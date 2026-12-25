// The starting text of an added stage. Only arguments that `alloy validate` of the pinned version accepts.
import { STAGES } from './stage.ts';

/** Indented with tabs; `templateCode` turns them into the indent step of the file. */
export const TEMPLATES: Record<string, string> = {
  ...Object.fromEntries(Object.entries(STAGES).flatMap(([type, { template }]) => (template ? [[type, template]] : []))),
  empty: '',
};

export function templateCode(type: string, unit: string): string {
  return TEMPLATES[type].replace(/^\t+/gm, (tabs) => unit.repeat(tabs.length));
}
