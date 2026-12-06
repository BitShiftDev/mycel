import { describe, expect, it } from 'vitest';
import { findRadiusProblems } from './check-radii.mjs';

describe('findRadiusProblems', () => {
  it('accepts roles, shapes and hairlines', () => {
    expect(
      findRadiusProblems(
        'libs/ui/src/x.css',
        `.a { border-radius: var(--radius-m); }
         .b { border-radius: 50%; border-top-left-radius: 0; }
         .c { border-radius: 999px; border-radius: 1px; border-radius: 2px; }
         .d { border-radius: var(--radius-l) var(--radius-l) 0 0; }
         .e { border-radius: var(--bases-embed-border-radius, 8px); }
         .f { --radius-m: 6px; }`,
      ),
    ).toEqual([]);
  });

  it('reports fixed lengths with their line', () => {
    expect(
      findRadiusProblems(
        'libs/ui/src/x.css',
        '.a {\n  border-radius: 6px;\n  border-top-left-radius: 0.5rem;\n}\n.b { border-radius: 4px 4px 0 0 }',
      ),
    ).toEqual([
      { file: 'libs/ui/src/x.css', line: 2, message: expect.stringMatching(/6px/) },
      { file: 'libs/ui/src/x.css', line: 3, message: expect.stringMatching(/0\.5rem/) },
      { file: 'libs/ui/src/x.css', line: 5, message: expect.stringMatching(/4px/) },
      { file: 'libs/ui/src/x.css', line: 5, message: expect.stringMatching(/4px/) },
    ]);
  });

  it('finds radii in inline styles of components and ignores comments', () => {
    const source = 'styles: `.a { border-radius: 8px; } /* border-radius: 8px */`';
    expect(findRadiusProblems('libs/ui/src/a.ts', source)).toHaveLength(1);
  });
});
