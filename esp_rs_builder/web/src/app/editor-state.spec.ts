import { DEFAULT_EDITOR_STATE, editorStateToParams, parseEditorState } from './editor-state';

describe('editor state in the hash query', () => {
  it('falls back to the defaults for missing or unknown values', () => {
    expect(parseEditorState({})).toEqual(DEFAULT_EDITOR_STATE);
    expect(parseEditorState({ open: 'nope', layout: 'wide' })).toEqual(DEFAULT_EDITOR_STATE);
  });

  it('round-trips a non-default state and omits the defaults', () => {
    const state = { open: 'components', section: 'sensor-1', layout: 'yaml' } as const;
    const params = editorStateToParams(state);
    expect(params).toEqual({ open: 'components', section: 'sensor-1', layout: 'yaml' });
    expect(parseEditorState(params)).toEqual(state);
    expect(editorStateToParams(DEFAULT_EDITOR_STATE)).toEqual({ open: undefined, section: undefined, layout: undefined });
  });
});
