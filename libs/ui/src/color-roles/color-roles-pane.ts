import { Component, computed, DestroyRef, inject, signal, ViewEncapsulation } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { t } from '@mycel/i18n';
import { VaultSession } from '../session/vault-session';
import {
  groupColorRoles,
  isColorValue,
  roleNamesFromSheets,
  type ColorRoleGroup,
} from './color-role-list';

/** Eine Farbrolle mit dem Wert, den sie gerade hat (Theme und Snippets eingerechnet). */
interface ColorRole {
  readonly name: string;
  readonly value: string;
}

interface ColorRoleSection {
  readonly id: string;
  readonly title: string;
  readonly roles: readonly ColorRole[];
}

/** Texte, die auf den beiden Hauptflächen gelesen werden; zeigt Lesbarkeit auf einen Blick. */
const SAMPLE_TEXT_ROLES = [
  '--text-normal',
  '--text-muted',
  '--text-faint',
  '--text-accent',
  '--text-error',
] as const;
const SAMPLE_SURFACES = ['--background-primary', '--background-secondary'] as const;

/**
 * Vorschauseite der Farbrollen (Bauplan 7 und 9.1, Punkt 3): zeigt jede Rolle, die die
 * Stylesheets an `body` setzen, als Farbfläche mit ihrem aktuellen Wert, dazu Beispieltexte auf
 * den Hauptflächen. Weil sie die Werte vom Dokument liest, zeigt sie Themes, Snippets und den
 * Wechsel zwischen hell und dunkel sofort, und Theme-Autoren finden ihre Rollen darin wieder.
 */
@Component({
  selector: 'my-color-roles-pane',
  templateUrl: './color-roles-pane.html',
  styleUrl: './color-roles-pane.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-color-roles' },
})
export class ColorRolesPane {
  protected readonly t = t;
  private readonly document = inject(DOCUMENT);
  private readonly session = inject(VaultSession);

  protected readonly textRoles = SAMPLE_TEXT_ROLES;
  protected readonly surfaces = SAMPLE_SURFACES;
  protected readonly filter = signal('');
  /** Zählt bei jeder Änderung der Darstellung hoch, damit die Werte neu gelesen werden. */
  private readonly version = signal(0);

  private readonly sections = computed<ColorRoleSection[]>(() => {
    this.version();
    return this.readSections();
  });

  protected readonly visible = computed<ColorRoleSection[]>(() => {
    const needle = this.filter().trim().toLowerCase();
    if (needle === '') return this.sections();
    return this.sections()
      .map((section) => ({
        ...section,
        roles: section.roles.filter(
          (role) =>
            role.name.toLowerCase().includes(needle) || role.value.toLowerCase().includes(needle),
        ),
      }))
      .filter((section) => section.roles.length > 0);
  });

  protected readonly total = computed(() =>
    this.sections().reduce((sum, section) => sum + section.roles.length, 0),
  );

  constructor() {
    const appearance = this.session.workbench()?.appearance;
    if (appearance) {
      const subscription = appearance.onCssChange(() => this.version.update((n) => n + 1));
      inject(DestroyRef).onDestroy(() => subscription.dispose());
    }
  }

  protected setFilter(event: Event): void {
    this.filter.set((event.target as HTMLInputElement).value);
  }

  protected swatch(name: string): string {
    return `var(${name})`;
  }

  private readSections(): ColorRoleSection[] {
    const view = this.document.defaultView;
    const body = this.document.body;
    if (!view || !body) return [];
    const supports = (value: string) => view.CSS.supports('color', value);
    const style = view.getComputedStyle(body);
    const names = roleNamesFromSheets(Array.from(this.document.styleSheets));
    const colors = names.flatMap((name): ColorRole[] => {
      const value = style.getPropertyValue(name).trim();
      return isColorValue(value, supports) ? [{ name, value }] : [];
    });
    const byName = new Map(colors.map((role) => [role.name, role]));
    return groupColorRoles(colors.map((role) => role.name)).map(
      (group: ColorRoleGroup): ColorRoleSection => ({
        id: group.id,
        title: group.title,
        roles: group.roles.flatMap((name) => byName.get(name) ?? []),
      }),
    );
  }
}
