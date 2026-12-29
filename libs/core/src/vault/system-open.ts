/**
 * Endungen, die das System beim Öffnen ausführen statt anzeigen würde: Programme, Skripte,
 * Installer, Verknüpfungen. Ein Vault kann aus fremder Hand kommen (geteilter Ordner, Download);
 * ein Klick im Dateibaum darf darin nie ein Programm starten. Wer eine solche Datei bewusst
 * starten will, geht über „Im Dateimanager zeigen“.
 *
 * Klein geschrieben, ohne Punkt. Die Liste ist mit Absicht großzügig: Ein fälschlich gesperrtes
 * Format kostet einen Umweg, ein fehlendes kann Schaden anrichten.
 */
const EXECUTABLE_EXTENSIONS: ReadonlySet<string> = new Set([
  // Android
  'apk',
  'apks',
  'xapk',
  // Windows
  'exe',
  'com',
  'bat',
  'cmd',
  'msi',
  'msix',
  'msp',
  'appx',
  'appxbundle',
  'scr',
  'pif',
  'cpl',
  'lnk',
  'url',
  'hta',
  'reg',
  'inf',
  'ps1',
  'psm1',
  'vbs',
  'vbe',
  'js',
  'jse',
  'wsf',
  'wsh',
  'msc',
  'application',
  'gadget',
  'scf',
  'library-ms',
  'settingcontent-ms',
  // Java und plattformübergreifend
  'jar',
  'jnlp',
  // macOS
  'app',
  'command',
  'tool',
  'pkg',
  'mpkg',
  'terminal',
  'workflow',
  'scpt',
  'applescript',
  'action',
  'webloc',
  'inetloc',
  'fileloc',
  // Linux und Unix
  'desktop',
  'sh',
  'bash',
  'zsh',
  'fish',
  'csh',
  'ksh',
  'run',
  'bin',
  'appimage',
  'flatpakref',
  'snap',
  'deb',
  'rpm',
  // Skriptsprachen, die das System oft direkt ausführt
  'py',
  'pyw',
  'pl',
  'rb',
  'php',
]);

/**
 * `true`, wenn das Standardprogramm des Systems diese Datei ausführen würde (siehe
 * {@link EXECUTABLE_EXTENSIONS}). Maßgeblich ist der Name nach dem letzten `/`; eine Datei ohne
 * Endung gilt nicht als ausführbar, weil die Systeme sie nach Inhalt einem Betrachter zuordnen.
 */
export function isExecutableFile(path: string): boolean {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return false;
  return EXECUTABLE_EXTENSIONS.has(name.slice(dot + 1).toLowerCase());
}
