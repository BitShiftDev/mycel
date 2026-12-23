import { Directive, effect, ElementRef, inject, input } from '@angular/core';
import type { RenderChild } from '@mycel/api-v2';
import { VaultSession } from '../session/vault-session';

/**
 * Zeigt eine Seite einer Karteikarte als gerendertes Markdown, mit Formeln, Bildern und Links wie
 * in der Leseansicht. Der Inhalt ist reines DOM; Angular rendert nicht hinein.
 */
@Directive({ selector: '[myCardContent]', host: { class: 'markdown-rendered' } })
export class CardContent {
  private readonly session = inject(VaultSession);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly myCardContent = input.required<string>();
  /** Notiz, von der aus Links und Bilder aufgelöst werden. */
  readonly sourcePath = input.required<string>();

  constructor() {
    effect((onCleanup) => {
      const renderer = this.session.workbench()?.markdownRenderer;
      const el = this.host.nativeElement;
      const markdown = this.myCardContent();
      const children: RenderChild[] = [];
      let isCurrent = true;
      onCleanup(() => {
        isCurrent = false;
        for (const child of children) child.unload();
      });
      const target = el.ownerDocument.createElement('div');
      el.replaceChildren(target);
      if (!renderer) {
        target.textContent = markdown;
        return;
      }
      const owner = {
        addChild(child: RenderChild) {
          // Die nächste Karte ist schon da: Was jetzt noch fertig wird, braucht niemand mehr.
          if (!isCurrent) return;
          children.push(child);
          child.load();
        },
      };
      renderer.render(markdown, target, this.sourcePath(), owner).catch((error: unknown) => {
        console.error('Karteikarte ließ sich nicht darstellen:', error);
        if (isCurrent) target.textContent = markdown;
      });
    });
  }
}
