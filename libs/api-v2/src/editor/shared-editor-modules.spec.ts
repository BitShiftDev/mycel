import * as codemirrorAutocomplete from '@codemirror/autocomplete';
import * as lezerLr from '@lezer/lr';
import { describe, expect, it } from 'vitest';
import { SHARED_EDITOR_MODULES } from './shared-editor-modules';

describe('SHARED_EDITOR_MODULES', () => {
  it('hands plugins the editor packages the top plugins require', () => {
    expect([...SHARED_EDITOR_MODULES.keys()].sort()).toEqual([
      '@codemirror/autocomplete',
      '@codemirror/commands',
      '@codemirror/language',
      '@codemirror/lint',
      '@codemirror/search',
      '@codemirror/state',
      '@codemirror/view',
      '@lezer/common',
      '@lezer/highlight',
      '@lezer/lr',
    ]);
  });

  it('shares the very instances the editor uses', () => {
    expect(SHARED_EDITOR_MODULES.get('@codemirror/autocomplete')).toBe(codemirrorAutocomplete);
    expect(SHARED_EDITOR_MODULES.get('@lezer/lr')).toBe(lezerLr);
  });
});
