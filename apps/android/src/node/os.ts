/** Name des Geräts und Ordner der App; `main.ts` trägt sie beim Start ein. */
export const device = { name: 'Android', home: '/' };

export const hostname = (): string => device.name;
export const homedir = (): string => device.home;
