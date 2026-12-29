/** Die GitHub App, über die sich Nutzer im Browser anmelden. */
export interface GitHubApp {
  /** Öffentliche Kennung, kein Geheimnis. Der Device Flow braucht kein Client Secret. */
  readonly clientId: string;
  /** Name in der Adresse `github.com/apps/<slug>`. */
  readonly slug: string;
}

/**
 * Rechte der App: „Contents“ und „Workflows“, beide lesen und schreiben. Ohne „Workflows“ lehnt
 * GitHub jeden Push ab, der etwas unter `.github/workflows` ändert. „Enable Device Flow“ muss an
 * sein, sonst gibt GitHub keinen Code für die Anmeldung aus.
 */
export const GITHUB_APP: GitHubApp = { clientId: 'Iv23licKWEpbWTyJF5Hy', slug: 'mycel-sync' };
