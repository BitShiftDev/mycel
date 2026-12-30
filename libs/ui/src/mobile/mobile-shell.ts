import {
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import { folderOfState, Menu, TODAY_VIEW_TYPE, type Workspace } from '@mycel/api-v2';
import { deviceKind, hostIpc, MOBILE_CHANNELS } from '@mycel/core';
import { t } from '@mycel/i18n';
import { ActiveDesign } from '../appearance/active-design';
import { COMMAND_PALETTE_COMMAND } from '../command-palette/command-palette-plugin';
import { NEW_NOTE_COMMAND } from '../file-explorer/file-explorer-plugin';
import { Icon } from '../icons/icon';
import { SEARCH_FIELD_COMMAND } from '../search-field/search-field-plugin';
import { VaultSession } from '../session/vault-session';
import { SWITCHER_COMMAND } from '../switcher/switcher-plugin';
import { NEW_FROM_TEMPLATE_COMMAND } from '../templates/templates-plugin';
import { OPEN_TODAY_PAGE_COMMAND } from '../today/today-plugin';
import { addLongPress } from './long-press';
import { addMoreButton } from './more-button';
import { addPinchZoom } from './pinch-zoom';
import { ViewHistory } from './view-history';

type Side = 'left' | 'right';

/** Was langes Drücken auf „Neu“ anbietet. */
const CREATE_COMMANDS = [
  NEW_NOTE_COMMAND,
  NEW_FROM_TEMPLATE_COMMAND,
  'daily-notes',
  'file-explorer:new-folder',
];
const RENAME_COMMAND = 'file-explorer:rename-file';

/** Was über der Arbeitsfläche liegt und mit Escape zugeht, das oberste zuletzt. */
const OVERLAYS = ':scope > :is(.modal-container, .menu, .suggestion-container, .hover-popover)';
/** Wo die Bildschirmtastatur schreibt. */
const EDITABLE = 'input, textarea, [contenteditable="true"]';
/** Was in der linken Seitenleiste woandershin führt. Danach steht sie nur im Weg. */
const LEADS_AWAY =
  '.mycel-nav-button, .mycel-navigation > .mycel-nav-row, .side-dock-ribbon-action:not(.mycel-ribbon-more, .mycel-ribbon-sync)';

/**
 * Was auf Handy und Tablet anders ist als auf dem Desktop: sichern, bevor Android die App beendet,
 * die Zurück-Taste und langes Drücken statt Rechtsklick. Auf dem Handy zeichnet sie dazu die Leiste
 * am unteren Rand und macht aus den Seitenleisten Schubladen über der Notiz (mobile-shell.css).
 */
@Component({
  selector: 'my-mobile-shell',
  imports: [Icon],
  templateUrl: './mobile-shell.html',
  styleUrls: ['./mobile-shell.css', './touch.css', './dialogs.css', './views.css'],
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-mobile-shell' },
})
export class MobileShell {
  protected readonly t = t;
  protected readonly session = inject(VaultSession);
  private readonly document = inject(DOCUMENT);
  private readonly design = inject(ActiveDesign);
  private readonly ipc = hostIpc();
  private history: ViewHistory | null = null;
  /** Zuletzt wurde ein Ordner im Dateibaum angetippt. */
  private isInTree = false;

  protected readonly isPhone = deviceKind() === 'phone';
  protected readonly newNoteCommand = NEW_NOTE_COMMAND;
  /** Mit einem Community-Theme gilt die klassische Oberfläche ohne Suchfeld und „Heute“. */
  protected readonly searchCommand = computed(() =>
    this.design.isNew() ? SEARCH_FIELD_COMMAND : SWITCHER_COMMAND,
  );
  protected readonly fourth = computed(() =>
    this.design.isNew()
      ? { command: OPEN_TODAY_PAGE_COMMAND, icon: 'calendar', label: t('views.today') }
      : { command: COMMAND_PALETTE_COMMAND, icon: 'terminal', label: t('mobile.commands') },
  );
  /** Die offene Schublade; höchstens eine, dafür sorgt {@link follow}. */
  protected readonly drawer = computed<Side | null>(() => {
    const layout = this.session.layout();
    if (!this.isPhone || !layout) return null;
    if (!layout.left.collapsed) return 'left';
    return layout.right.collapsed ? null : 'right';
  });
  protected readonly isToday = computed(() => {
    this.session.layout();
    const leaf = this.session.workspace()?.getMostRecentContentLeaf();
    return leaf?.model.view.type === TODAY_VIEW_TYPE;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    for (const add of [addLongPress, addPinchZoom]) {
      const touch = add(this.document);
      destroyRef.onDestroy(() => touch.dispose());
    }

    const { ipc } = this;
    if (ipc) {
      const save = () => void this.session.saveAll();
      const back = () => void this.goBack();
      const keyboard = (_event: unknown, isOpen: unknown) => {
        this.document.body.classList.toggle('is-keyboard-open', isOpen === true);
        // Ohne Tastatur schreibt niemand: Statt der Formatierungsleiste kommt die untere wieder.
        if (isOpen !== true && deviceKind() === 'phone') this.leaveField();
      };
      ipc.on(MOBILE_CHANNELS.keyboard, keyboard);
      ipc.on(MOBILE_CHANNELS.pause, save);
      ipc.on(MOBILE_CHANNELS.back, back);
      destroyRef.onDestroy(() => {
        ipc.removeListener(MOBILE_CHANNELS.keyboard, keyboard);
        ipc.removeListener(MOBILE_CHANNELS.pause, save);
        ipc.removeListener(MOBILE_CHANNELS.back, back);
      });
    }

    effect((onCleanup) => {
      const workspace = this.session.workspace();
      if (workspace) onCleanup(this.follow(workspace));
    });
    if (!this.isPhone) return;
    const onClick = (event: MouseEvent) => this.leaveNavigation(event);
    this.document.addEventListener('click', onClick, true);
    destroyRef.onDestroy(() => this.document.removeEventListener('click', onClick, true));
  }

  protected run(command: string): void {
    // Sonst bekäme der Knopf den Fokus zurück, wenn der Dialog zugeht, und behielte seinen Rahmen.
    this.leaveFocus();
    this.closeDrawers();
    this.session.workbench()?.commands.execute(command);
  }

  protected showCreate(event: MouseEvent): void {
    event.preventDefault();
    const workbench = this.session.workbench();
    if (!workbench) return;
    const menu = new Menu(workbench.icons);
    const enabled = workbench.commands.listEnabled();
    for (const id of CREATE_COMMANDS) {
      const command = enabled.find((each) => each.id === id);
      if (command) {
        menu.addItem({
          title: command.name,
          icon: command.icon ?? 'plus',
          onClick: () => this.run(id),
        });
      }
    }
    menu.showAtMouseEvent(event);
  }

  protected toggle(side: Side): void {
    const layout = this.session.workspace()?.layout;
    // Die Bildschirmtastatur verdeckte sonst die halbe Schublade.
    this.leaveField();
    if (side === 'left') this.collapseMore();
    layout?.setDockCollapsed(side, !layout[side].collapsed);
  }

  /** „Mehr“ nimmt dem Dateibaum den halben Platz und ist deshalb bei jedem Öffnen wieder zu. */
  private collapseMore(): void {
    this.document.querySelector<HTMLElement>('.mycel-ribbon-more[aria-expanded="true"]')?.click();
  }

  protected closeDrawers(): void {
    const layout = this.isPhone ? this.session.workspace()?.layout : null;
    if (!layout) return;
    for (const side of ['left', 'right'] as const) {
      if (!layout[side].collapsed) layout.setDockCollapsed(side, true);
    }
  }

  /**
   * Ein Ordner im Baum klappt auf und zeigt dahinter schon seine Seite. Die Schublade bleibt offen,
   * bis man eine Datei wählt oder denselben Ordner noch einmal antippt.
   */
  private leaveNavigation(event: MouseEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    const row = target?.closest<HTMLElement>('.nav-folder > [data-path]');
    this.isInTree = row != null;
    if (row) {
      const leaf = this.session.workspace()?.getMostRecentContentLeaf();
      const isShown = leaf && folderOfState(leaf.getViewState()) === row.dataset['path'];
      if (!isShown || target?.closest('.collapse-icon')) return;
      event.stopPropagation();
      this.closeDrawers();
    } else if (target?.closest(LEADS_AWAY)) this.closeDrawers();
    // Die Kopfzeile nennt die Datei; wer sie antippt, will den Namen ändern.
    else if (target?.closest('.mod-root .view-header-title')) this.run(RENAME_COMMAND);
  }

  private leaveFocus(): void {
    const { activeElement } = this.document;
    if (activeElement instanceof HTMLElement) activeElement.blur();
  }

  private leaveField(): void {
    const { activeElement } = this.document;
    // Ein offenes Menü behält seinen Fokus; auch dafür schließt sich die Tastatur.
    if (activeElement instanceof HTMLElement && activeElement.matches(EDITABLE)) {
      activeElement.blur();
    }
  }

  private follow(workspace: Workspace): () => void {
    const history = new ViewHistory(
      workspace,
      (path) => this.session.vault()?.getFile(path) != null,
      () => this.isInTree || this.closeDrawers(),
    );
    this.history = history;
    const { layout } = workspace;
    let open: Side | null = null;
    let wasInDrawer = false;
    const addMore = () => {
      const workbench = this.session.workbench();
      if (!workbench || !this.isPhone) return;
      addMoreButton(
        workspace,
        workbench,
        (path) => this.session.vault()?.getFile(path) ?? null,
        (error) => this.session.error.set(String(error)),
      );
    };
    addMore();
    const stop = workspace.on((event) => {
      addMore();
      if (event.type === 'active-leaf-change') {
        // Aus der Schublade zurück zur Notiz, auch wenn es dieselbe ist wie vorher.
        const side = event.leaf && layout.sideOf(event.leaf.model);
        const isInDrawer = side === 'left' || side === 'right';
        if (wasInDrawer && !isInDrawer && !this.isInTree) this.closeDrawers();
        wasInDrawer = isInDrawer;
      }
      if (event.type !== 'layout-change' || !this.isPhone) return;
      const other = open === 'left' ? 'right' : 'left';
      const previous = open;
      open = (['left', 'right'] as const).find((side) => !layout[side].collapsed) ?? null;
      if (previous && !layout[other].collapsed && !layout[previous].collapsed) {
        layout.setDockCollapsed(previous, true);
      }
    });
    return () => {
      stop();
      history.dispose();
      this.history = null;
    };
  }

  /** Die Zurück-Taste: schließt, was offen ist, geht zur vorigen Notiz und verlässt sonst Mycel. */
  private async goBack(): Promise<void> {
    const overlay = [...this.document.body.querySelectorAll(OVERLAYS)].at(-1);
    if (overlay) {
      const focused = this.document.activeElement;
      const target = focused && overlay.contains(focused) ? focused : overlay;
      target.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          code: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      );
      return;
    }
    if (this.drawer()) return this.closeDrawers();
    if (await this.history?.back()) return;
    await this.ipc?.invoke(MOBILE_CHANNELS.leave);
  }
}
