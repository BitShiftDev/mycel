/** Die GitHub App, über die sich Nutzer im Browser anmelden. */
export interface GitHubApp {
  /** Öffentliche Kennung, kein Geheimnis. Der Device Flow braucht kein Client Secret. */
  readonly clientId: string;
  /** Name in der Adresse `github.com/apps/<slug>`. */
  readonly slug: string;
}

/**
 * Rechte der App: „Contents“ und „Workflows“, beide lesen und schreiben. Ohne „Workflows“ lehnt
 * GitHub jeden Push ab, der etwas unter `.github/workflows` ändert.
 *
 * `null`, solange die App nicht registriert ist. Dann bietet Mycel die eigene Anmeldung nicht an
 * und nutzt nur die von Git; unter Windows öffnet dafür der Git Credential Manager den Browser.
 */
export const GITHUB_APP: GitHubApp | null = null;
