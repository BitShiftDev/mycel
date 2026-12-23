import { inject, Service } from '@angular/core';
import {
  completeTaskInText,
  createDailyNote,
  dailyNoteSettingsFromJson,
  getDailyNote,
  readCurrent,
  VaultChanges,
  type Workbench,
  type Workspace,
} from '@mycel/api-v2';
import type { Vault, VaultFile } from '@mycel/core';
import { t } from '@mycel/i18n';
import moment from 'moment';
import { DAILY_NOTES_ID } from '../daily-notes/daily-notes-plugin';
import { taskText, type OpenTask } from '../folder-page/open-tasks';
import { LinkNavigation } from '../links/link-navigation';
import { VaultSession } from '../session/vault-session';
import { offerUndo, showError } from '../workspace/offer-undo';
import { withThought } from './today-content';

interface Context {
  readonly vault: Vault;
  readonly workspace: Workspace;
  readonly workbench: Workbench;
}

/** Was man auf der Seite „Heute“ ändern kann. Änderungen an Notizen lassen sich zurücknehmen. */
@Service()
export class TodayActions {
  private readonly session = inject(VaultSession);
  private readonly navigation = inject(LinkNavigation);
  private busy = false;

  /** Die Tagesnotiz von heute, wenn es sie schon gibt. */
  dailyNote(): VaultFile | null {
    const vault = this.session.vault();
    const workbench = this.session.workbench();
    return vault && workbench ? getDailyNote(vault, settingsOf(workbench), moment()) : null;
  }

  /** Öffnet die Tagesnotiz und legt sie vorher aus der Vorlage an, wenn sie fehlt. */
  openDailyNote(event: MouseEvent): Promise<boolean> {
    return this.run(t('today.dailyNoteFailed'), async (context) => {
      this.navigation.followFile((await ensureDailyNote(context)).path, event);
    });
  }

  /** Hängt einen Gedanken an die Tagesnotiz an; `false`, wenn es nicht gelang. */
  keepThought(thought: string): Promise<boolean> {
    return this.run(t('today.thoughtFailed'), async (context) => {
      const { vault, workspace, workbench } = context;
      const note = await ensureDailyNote(context);
      const changes = new VaultChanges(vault, workspace);
      await changes.modify(note, withThought(await readCurrent(vault, workspace, note), thought));
      offerUndo(workbench.document, t('today.thoughtKept', { name: note.basename }), changes);
    });
  }

  completeTask(task: Pick<OpenTask, 'file' | 'text' | 'from' | 'to'>): Promise<boolean> {
    return this.run(t('today.taskFailed'), async (context) => {
      const { vault, workspace, workbench } = context;
      const text = await readCurrent(vault, workspace, task.file);
      // Der Index hinkt dem Editor kurz hinterher; abgehakt wird nur, was auch dasteht.
      if (taskText(text.slice(task.from, task.to)) !== task.text) {
        throw new Error(t('today.noteChanged'));
      }
      const line = text.slice(0, task.from).split('\n').length - 1;
      const changes = new VaultChanges(vault, workspace);
      await changes.modify(task.file, completeTaskInText(text, line));
      offerUndo(workbench.document, t('today.taskDone', { task: task.text }), changes);
    });
  }

  /** Eins nach dem anderen: Zwei schnelle Klicks sollen nicht zweimal schreiben. */
  private async run(
    failure: string,
    action: (context: Context) => Promise<void>,
  ): Promise<boolean> {
    const vault = this.session.vault();
    const workspace = this.session.workspace();
    const workbench = this.session.workbench();
    if (this.busy || !vault || !workspace || !workbench) return false;
    this.busy = true;
    try {
      await action({ vault, workspace, workbench });
      return true;
    } catch (error) {
      showError(workbench.document, failure, error);
      return false;
    } finally {
      this.busy = false;
    }
  }
}

function settingsOf(workbench: Workbench) {
  return dailyNoteSettingsFromJson(workbench.config.pluginOptions(DAILY_NOTES_ID));
}

async function ensureDailyNote({ vault, workbench }: Context): Promise<VaultFile> {
  const settings = settingsOf(workbench);
  return getDailyNote(vault, settings, moment()) ?? createDailyNote(vault, settings, moment());
}
