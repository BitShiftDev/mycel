import { unitParts } from './unit-text';

it('trennt Links vom Text', () => {
  expect(
    unitParts('**Neu:** [[Fragen 04#Teil|Teil 4]] → [[Zettel#A]] und [Web](https://x.de)'),
  ).toEqual([
    { text: 'Neu: ', link: null },
    { text: 'Teil 4', link: 'Fragen 04#Teil' },
    { text: ' → ', link: null },
    { text: 'Zettel', link: 'Zettel#A' },
    { text: ' und ', link: null },
    { text: 'Web', link: null },
  ]);
});
