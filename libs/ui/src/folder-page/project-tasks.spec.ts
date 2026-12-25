import { loadLanguage, PROFILE_TEMPLATES, useProfile } from '@mycel/i18n';
import type { OpenTask } from './open-tasks';
import { groupByProject, projectsIn, shownProjects } from './project-tasks';

const TODAY = '2026-12-23';
const task = (path: string, text: string, due: string | null = null) =>
  ({ file: { path }, text, due, people: [], from: 0, to: 1 }) as unknown as OpenTask;
const place = (path: string) => ({ path, name: path.split('/').at(-1)! });

describe('projectsIn', () => {
  it('nimmt Ordner mit Terminen, die daneben und alles in „Projekte“', () => {
    const paths = projectsIn(
      [place('Kunden/Lindner'), place('Intern')],
      ['Kunden', 'Kunden/Ohm', 'Wissen', 'Projekte', 'Projekte/Umzug', 'Projekte/Umzug/Alt'].map(
        place,
      ),
    ).map(({ path }) => path);
    // „Intern“ liegt im Stamm; „Wissen“ daneben ist deshalb noch kein Projekt.
    expect(paths).toEqual(['Kunden/Lindner', 'Intern', 'Kunden/Ohm', 'Projekte/Umzug']);
  });

  it('nimmt auch alles in „Baustellen“, wenn ein Profil Projekte so nennt', async () => {
    const paths = () =>
      projectsIn([], ['Baustellen', 'Baustellen/Rathaus', 'Projekte/Umzug'].map(place)).map(
        ({ path }) => path,
      );
    expect(paths()).toEqual(['Projekte/Umzug']);
    const terms = { area: ['Baustelle', 'Baustellen'] } as const;
    await useProfile({ ...PROFILE_TEMPLATES.work, id: 'baustellen', terms });
    expect(paths()).toEqual(['Baustellen/Rathaus', 'Projekte/Umzug']);
    await loadLanguage('de');
  });
});

describe('groupByProject', () => {
  const projects = ['P/Web', 'P/Web/Shop', 'P/Server'].map(place);

  it('ordnet dem innersten Projekt zu und stellt Dringendes nach oben', () => {
    const groups = groupByProject(
      [
        task('P/Server/a.md', 'Kabel'),
        task('P/Web/Protokolle/1.md', 'Texte', '2026-12-30'),
        task('P/Web/Protokolle/1.md', 'Fotos', TODAY),
        task('P/Web/Shop/b.md', 'Preise'),
        task('Angebote.md', 'Brandt', '2026-12-20'),
      ],
      projects,
      TODAY,
    );
    expect(groups.map(({ project, tasks }) => [project?.name, tasks.map((t) => t.text)])).toEqual([
      [undefined, ['Brandt']],
      ['Web', ['Fotos', 'Texte']],
      ['Server', ['Kabel']],
      ['Shop', ['Preise']],
    ]);
  });

  it('kürzt lange Projekte und holt den Rest auf Wunsch', () => {
    const tasks = Array.from({ length: 7 }, (_, index) => task('P/Web/a.md', `${index}`));
    const groups = groupByProject(tasks, projects, TODAY);
    expect(shownProjects(groups, 0).projects[0]?.tasks).toHaveLength(4);
    expect(shownProjects(groups, 0).more).toBe(3);
    expect(shownProjects(groups, 50).more).toBe(0);
  });
});
