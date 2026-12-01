import type { CommandDefinition } from '@mycel/api-v2';
import { rankCommands } from './command-palette-plugin';

const command = (id: string, name: string): CommandDefinition => ({ id, name, run: () => 0 });
const commands = [
  command('b', 'Rechts teilen'),
  command('a', 'Tab schließen'),
  command('c', 'Datei öffnen'),
];

describe('rankCommands', () => {
  it('zeigt ohne Anfrage die zuletzt genutzten zuerst, dann alphabetisch', () => {
    const ids = rankCommands(commands, '', ['a', 'fehlt']).map((match) => match.command.id);
    expect(ids).toEqual(['a', 'c', 'b']);
  });

  it('sucht unscharf im Namen und sortiert nach Bewertung', () => {
    const matches = rankCommands(commands, 'tsch', []);
    expect(matches.map((match) => match.command.id)).toEqual(['a']);
    expect(matches[0]?.match.matches.length).toBeGreaterThan(0);
  });
});
