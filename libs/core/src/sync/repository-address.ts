/** Eine geprüfte Adresse eines Git-Repositorys. */
export interface RepositoryAddress {
  /** So, wie Git sie bekommt. */
  readonly address: string;
  /** `owner/repo`, wenn die Adresse über HTTPS zu GitHub führt; nur dort hilft die Anmeldung. */
  readonly gitHubRepo: string | null;
}

const NAME = /^[\w.-]+$/;
const SHORT = /^[\w-]+\/[\w.-]+$/;
/** `git@server:pfad`, die Kurzform für SSH. */
const SCP = /^[\w.-]+@[\w.-]+:[^\s:][^\s]*$/;
const LOCAL = /^(?:\/|[a-z]:[\\/]|\\\\)/i;

const HINT = 'Kopiere sie auf der Seite des Repositorys, etwa https://github.com/name/notizen.';

function gitHub(owner: string, repo: string): RepositoryAddress {
  const name = repo.replace(/\.git$/i, '');
  if (!NAME.test(owner) || !NAME.test(name)) {
    throw new Error(`Das ist keine Adresse eines Repositorys auf GitHub. ${HINT}`);
  }
  return { address: `https://github.com/${owner}/${name}.git`, gitHubRepo: `${owner}/${name}` };
}

/**
 * Liest, was der Nutzer als Adresse einfügt. Erlaubt sind HTTPS, SSH und Ordner dieses Rechners.
 * Andere Formen kennt Git auch, manche davon starten aber Programme (`ext::`) oder übertragen
 * Zugangsdaten offen (`http:`).
 *
 * @throws mit einem Satz für den Nutzer
 */
export function parseRepositoryAddress(input: string): RepositoryAddress {
  const text = input.trim();
  if (text === '') throw new Error(`Die Adresse fehlt. ${HINT}`);
  const unknown = () => new Error(`Mycel versteht diese Adresse nicht. ${HINT}`);
  if ([...text].some((char) => char.charCodeAt(0) < 32)) throw unknown();
  if (LOCAL.test(text)) return { address: text, gitHubRepo: null };
  if (SHORT.test(text)) return gitHub(...(text.split('/') as [string, string]));
  if (/^github\.com\//i.test(text)) return parseRepositoryAddress(`https://${text}`);
  if (/\s/.test(text)) throw unknown();
  if (SCP.test(text) && !text.startsWith('-')) return { address: text, gitHubRepo: null };

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw unknown();
  }
  if (url.password !== '') {
    throw new Error(
      'In der Adresse steht ein Passwort oder Token. Es läge dann lesbar im Vault-Ordner; nimm die ' +
        'Adresse ohne Zugangsdaten, Mycel meldet sich eigens an.',
    );
  }
  if (url.protocol === 'http:') {
    throw new Error('Diese Adresse überträgt Zugangsdaten offen. Nimm die Adresse mit https://.');
  }
  if (url.protocol === 'file:') return { address: text, gitHubRepo: null };
  if (!['https:', 'ssh:'].includes(url.protocol) || url.hostname === '') throw unknown();
  if (url.hostname.startsWith('-') || url.pathname.length < 2) throw unknown();
  if (url.protocol === 'https:' && /^(?:www\.)?github\.com$/i.test(url.hostname)) {
    // Aus dem Browser kopiert hängt oft noch `/tree/main` oder Ähnliches daran.
    const [owner = '', repo = ''] = url.pathname.split('/').filter((part) => part !== '');
    return gitHub(owner, repo);
  }
  return { address: text, gitHubRepo: null };
}
