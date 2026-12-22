import { HTTP_CHANNELS, type HttpResponse, type IpcInvoke } from '@mycel/core';

const TIMEOUT_MS = 30_000;

/**
 * Ruft einen Kalender über den Main-Prozess ab. Fehler nennen nur den Server, nie den ganzen Link:
 * Er enthält oft einen persönlichen Schlüssel, und Fehler landen im Fehlerbericht.
 */
export async function fetchFeed(invoke: IpcInvoke, url: string): Promise<string> {
  const { host } = new URL(url);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), TIMEOUT_MS);
  });
  let response: HttpResponse | null;
  try {
    const request = invoke(HTTP_CHANNELS.request, {
      url,
      method: 'GET',
      headers: { accept: 'text/calendar, */*;q=0.5', 'cache-control': 'no-cache' },
    });
    response = (await Promise.race([request, timeout])) as HttpResponse | null;
  } catch (error) {
    // Ohne `cause`: Die ursprüngliche Meldung könnte den Link enthalten.
    const isCertificate = error instanceof Error && error.message.includes('ERR_CERT_');
    throw new Error(
      isCertificate
        ? `Die Verbindung zu ${host} ist nicht sicher, das Zertifikat ist ungültig.`
        : `Keine Verbindung zu ${host}.`,
    );
  } finally {
    clearTimeout(timer);
  }
  if (!response) throw new Error(`${host} antwortet nicht.`);
  const { status, body } = response;
  if (status === 401 || status === 403) {
    throw new Error(`${host} verweigert den Zugriff. Vielleicht gilt der Link nicht mehr.`);
  }
  if (status === 404 || status === 410) {
    throw new Error(`${host} kennt diesen Kalender nicht. Vielleicht gilt der Link nicht mehr.`);
  }
  if (status >= 400) throw new Error(`${host} meldet einen Fehler (${status}).`);
  return new TextDecoder().decode(body);
}
