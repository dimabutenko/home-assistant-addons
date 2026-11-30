// State of the device editor kept in the hash query, like the reference: `#/device/<id>?open=...&section=...&layout=...`.

export type EditorLayout = 'form' | 'split' | 'yaml';
export type NavGroup = 'core' | 'components' | 'automations';

export interface EditorState {
  /** Open accordion of the navigator (exclusive). */
  open: NavGroup;
  /** Selected section key inside the open group; empty = none. */
  section: string;
  layout: EditorLayout;
}

export const DEFAULT_EDITOR_STATE: EditorState = { open: 'core', section: '', layout: 'split' };

const LAYOUTS: readonly EditorLayout[] = ['form', 'split', 'yaml'];
const GROUPS: readonly NavGroup[] = ['core', 'components', 'automations'];

type Params = Record<string, string | undefined>;

/** Unknown or missing values fall back to the defaults. */
export function parseEditorState(params: Params): EditorState {
  const layout = LAYOUTS.find((l) => l === params['layout']) ?? DEFAULT_EDITOR_STATE.layout;
  const open = GROUPS.find((g) => g === params['open']) ?? DEFAULT_EDITOR_STATE.open;
  return { open, layout, section: params['section'] ?? '' };
}

/** Query params for the router; defaults are left out to keep the hash short. */
export function editorStateToParams(state: EditorState): Params {
  return {
    open: state.open === DEFAULT_EDITOR_STATE.open ? undefined : state.open,
    section: state.section || undefined,
    layout: state.layout === DEFAULT_EDITOR_STATE.layout ? undefined : state.layout,
  };
}
