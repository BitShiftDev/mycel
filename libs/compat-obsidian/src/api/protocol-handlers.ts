import type { App } from './app';
import { AppMap } from './app-context';

/** Daten eines Protokoll-Aufrufs, wie `ObsidianProtocolData` in `obsidian.d.ts`. */
export interface ObsidianProtocolData {
  action: string;
  [key: string]: string;
}

export type ObsidianProtocolHandler = (params: ObsidianProtocolData) => unknown;

/** Protokoll-Handler je App und Aktion. */
const registries = new AppMap<Map<string, ObsidianProtocolHandler>>();

/**
 * Alle angemeldeten Handler einer App; Plugins sehen sie inoffiziell als
 * `workspace.protocolHandlers`.
 */
export function protocolHandlersOf(app: App): Map<string, ObsidianProtocolHandler> {
  let handlers = registries.get(app);
  if (!handlers) {
    handlers = new Map();
    registries.set(app, handlers);
  }
  return handlers;
}

/**
 * Der Handler, den ein Plugin für `action` angemeldet hat. Noch ruft ihn nichts auf: Mycel hat
 * kein eigenes URL-Schema, und `obsidian://` bleibt Obsidian vorbehalten (CONTRIBUTING.md).
 */
export function protocolHandler(app: App, action: string): ObsidianProtocolHandler | undefined {
  return protocolHandlersOf(app).get(action);
}
