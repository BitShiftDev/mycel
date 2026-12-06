/** Der Teil von `ipcMain`, an dem sich ablesen lässt, ob ein Kanal beantwortet wird. */
export interface ChannelRegistry {
  listenerCount(channel: string): number;
}

export interface SyncMessageEvent {
  returnValue: unknown;
}

/** Der Teil von `webContents`, der synchrone Nachrichten meldet. */
export interface SyncMessageSource {
  on(
    name: 'ipc-message-sync',
    listener: (event: SyncMessageEvent, channel: string) => void,
  ): unknown;
}

/**
 * Antwortet mit `null` auf `ipcRenderer.sendSync` über Kanäle, die Mycel nicht kennt. Plugins
 * fragen so Interna von Obsidian ab (Copilot etwa den Kanal `cli`); ohne Antwort steht der ganze
 * Renderer, je Aufruf rund eine halbe Minute (Bauplan 6.2, Stufe 3). `onUnknown` erfährt jeden
 * solchen Kanal einmal.
 */
export function answerUnknownSyncMessages(
  contents: SyncMessageSource,
  channels: ChannelRegistry,
  onUnknown: (channel: string) => void,
): void {
  const reported = new Set<string>();
  contents.on('ipc-message-sync', (event, channel) => {
    if (channels.listenerCount(channel) > 0) return;
    event.returnValue = null;
    if (reported.has(channel)) return;
    reported.add(channel);
    onUnknown(channel);
  });
}
