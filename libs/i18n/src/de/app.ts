/** Rahmen der App: Meldungsleiste und das Öffnen von Vaults. */
export const app = {
  undo: 'Rückgängig',
  reportError: 'Fehler melden …',
  dismissError: 'Meldung schließen',
  vaultsDesktopOnly: 'Vaults lassen sich nur in der Desktop-App öffnen.',
  vaultOpenFailed: 'Vault konnte nicht geöffnet werden: {{reason}}',
  undone: 'Rückgängig gemacht.',
  undoSkipped: 'Nicht zurückgenommen, weil seitdem geändert: {{files}}',
  undoFailed: 'Rückgängig ist gescheitert',
} as const;
