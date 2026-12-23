import { Component, computed, inject, ViewEncapsulation } from '@angular/core';
import { t } from '@mycel/i18n';
import { TaskList } from './task-list';
import { parseFilter, storeFilter } from './task-people';

/** Auswahl, wessen Aufgaben zu sehen sind; ohne Zuständige in den Notizen erscheint sie nicht. */
@Component({
  selector: 'my-people-filter',
  template: `
    @if (options().length > 0) {
      <select
        #select
        class="mycel-people-filter"
        [attr.aria-label]="t('openTasks.showTasksOf')"
        (change)="choose(select.value)"
      >
        @for (option of options(); track option.value) {
          <option [value]="option.value" [selected]="option.value === value()">
            {{ option.label }}
          </option>
        }
      </select>
    }
  `,
  styles: `
    .mycel-people-filter {
      max-width: 100%;
      height: 30px;
      padding: 0 8px;
      border: 1px solid var(--background-modifier-border);
      border-radius: var(--radius-m);
      background: var(--background-modifier-form-field);
      color: var(--text-normal);
      font: inherit;
      font-size: 0.8125rem;
      cursor: pointer;
    }

    .mycel-people-filter:focus-visible {
      outline: var(--mycel-focus-ring-width) solid var(--mycel-focus-ring-color);
    }

    .mycel-people-filter option {
      background: var(--background-primary);
      color: var(--text-normal);
    }
  `,
  encapsulation: ViewEncapsulation.None,
})
export class PeopleFilterSelect {
  protected readonly t = t;
  private readonly tasks = inject(TaskList);

  protected readonly value = computed(() => storeFilter(this.tasks.filter()));

  protected readonly options = computed(() => {
    const people = this.tasks.people();
    const filter = this.tasks.filter();
    if (!this.tasks.offersPeople() || (people.length === 0 && filter === null)) return [];
    // Die gewählte Person bleibt zur Wahl, auch wenn sie gerade nichts zu tun hat.
    const chosen =
      typeof filter === 'object' &&
      filter &&
      !people.some(({ person }) => person.key === filter.key)
        ? [{ person: filter, count: 0 }]
        : [];
    return [
      { value: '', label: t('openTasks.everyone') },
      ...[...people, ...chosen].map(({ person, count }) => ({
        value:
          typeof filter === 'object' && filter?.key === person.key
            ? storeFilter(filter)
            : storeFilter(person),
        label: t('openTasks.personCount', { name: person.name, count }),
      })),
      { value: 'nobody', label: t('openTasks.nobody') },
    ];
  });

  protected choose(value: string): void {
    this.tasks.choosePeople(parseFilter(value));
  }
}
