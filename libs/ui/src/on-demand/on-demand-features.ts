import { deviceKind, type Workspace } from '@mycel/api-v2';
import { registerDrawio } from '../drawio/register-drawio';
import { registerPrinting } from '../print/register-printing';
import type { CorePluginContext } from '../session/core-plugin';
import { registerFlashcards } from '../study/register-flashcards';

/** Dateiname des Bündels `on-demand` aus `angular.json`. */
const STYLES = 'on-demand.css';

/** Hinter den Stylesheets der App, aber vor dem Theme, damit Themes weiter gewinnen. */
function addStyles(document: Document): void {
  if (document.head.querySelector(`link[href="${STYLES}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = STYLES;
  const last = [...document.head.querySelectorAll('link[rel="stylesheet"]')].at(-1);
  if (last) last.after(link);
  else document.head.append(link);
}

/** Meldet alles an; das Ergebnis bekommt den Workspace, sobald das Layout steht. */
export function registerFeatures(context: CorePluginContext): (workspace: Workspace) => void {
  addStyles(context.workbench.document);
  let workspace: Workspace | null = null;
  context.disposables.add(() => (workspace = null));
  const current = () => workspace;
  registerDrawio(context);
  // Drucken und PDF macht am Rechner Electron.
  if (deviceKind() === 'desktop') registerPrinting(context, current);
  registerFlashcards(context, current);
  return (ready) => (workspace = ready);
}
