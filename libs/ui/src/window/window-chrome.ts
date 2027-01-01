import { DOCUMENT, effect, inject, Service, signal } from '@angular/core';
import { dropRememberedLook } from '@mycel/api-v2';
import { WINDOW_CHANNELS, type TitleBarColors } from '@mycel/core';
import { VAULT_BRIDGE } from '../session/vault-bridge';
import { VaultSession } from '../session/vault-session';
import {
  MACOS_TRAFFIC_LIGHTS_INSET,
  NO_INSETS,
  platformFromUserAgent,
  rgbToHex,
  type ControlsInsets,
} from './controls-padding';

/** Window Controls Overlay von Chromium; der Teil, den wir lesen. */
interface WindowControlsOverlay extends EventTarget {
  readonly visible: boolean;
  getTitlebarAreaRect(): { x: number; width: number };
}

/** Rollen, aus denen die Fensterknöpfe ihre Farben bekommen (Bauplan 9.1, Punkt 4). */
const BACKGROUND_ROLE = '--background-secondary';
const SYMBOL_ROLE = '--text-muted';

/**
 * Fensterrahmen von Mycel (Bauplan 9.1, Punkt 4): Der Main-Prozess lässt die Systemleiste weg, die
 * Tab-Leiste ist Ziehfläche, und die Fensterknöpfe sitzen als Überlagerung in ihr. Dieser Dienst
 * - setzt am `body` die Klassen `mod-windows|mod-macos|mod-linux` und, ohne Systemleiste,
 *   `mod-frameless` (Themes und Plugins kennen die Plattformklassen),
 * - sagt den Tab-Leisten, wie viel Platz die Fensterknöpfe brauchen (`insets`),
 * - meldet dem Main-Prozess die Farben des Themes für die Fensterknöpfe.
 *
 * Im Browser und in Unit-Tests gibt es keinen Main-Prozess; dort bleibt alles beim Alten.
 */
@Service()
export class WindowChrome {
  private readonly document = inject(DOCUMENT);
  private readonly bridge = inject(VAULT_BRIDGE);
  private readonly session = inject(VaultSession);

  /** Platz der Fensterknöpfe am linken und rechten Fensterrand. */
  readonly insets = signal<ControlsInsets>(NO_INSETS);

  constructor() {
    const window = this.document.defaultView;
    if (!window) return;
    const platform = platformFromUserAgent(window.navigator.userAgent);
    this.document.body.classList.add(`mod-${platform}`);
    if (!this.bridge) return;

    if (platform === 'macos') {
      this.document.body.classList.add('mod-frameless');
      this.insets.set({ start: MACOS_TRAFFIC_LIGHTS_INSET, end: 0 });
    } else {
      this.followOverlay(window);
    }
    this.reportColorsOnThemeChange();
  }

  /** Beim Start ging kein Vault auf: Fenster und Startseite zeigen das Aussehen ohne Vault. */
  useDefaultLook(): void {
    dropRememberedLook(this.document);
    this.reportColors();
  }

  /** Unter Windows und Linux nennt Chromium die Lage der Fensterknöpfe selbst. */
  private followOverlay(window: Window): void {
    const overlay = (window.navigator as { windowControlsOverlay?: WindowControlsOverlay })
      .windowControlsOverlay;
    if (!overlay) return;
    const update = () => {
      this.document.body.classList.toggle('mod-frameless', overlay.visible);
      if (!overlay.visible) return this.insets.set(NO_INSETS);
      const { x, width } = overlay.getTitlebarAreaRect();
      this.insets.set({
        start: Math.round(x),
        end: Math.max(0, Math.round(window.innerWidth - x - width)),
      });
    };
    update();
    overlay.addEventListener('geometrychange', update);
  }

  /** Meldet die Farben jetzt und nach jeder Änderung des Themes (`css-change`). */
  private reportColorsOnThemeChange(): void {
    this.reportColors();
    effect((onCleanup) => {
      const workbench = this.session.workbench();
      if (!workbench) return;
      this.reportColors();
      const subscription = workbench.appearance.onCssChange(() => this.reportColors());
      onCleanup(() => subscription.dispose());
    });
  }

  private reportColors(): void {
    const colors = this.readColors();
    if (!colors) return;
    // Scheitert die Meldung, bleiben die Knöpfe in den Farben von vorher; mehr ist nicht verloren.
    void this.bridge?.invoke(WINDOW_CHANNELS.titleBarColors, colors).catch(() => undefined);
  }

  private readColors(): TitleBarColors | null {
    const color = this.resolve(BACKGROUND_ROLE, 'backgroundColor');
    const symbolColor = this.resolve(SYMBOL_ROLE, 'color');
    return color && symbolColor ? { color, symbolColor } : null;
  }

  /**
   * Löst eine Farbrolle zu `#rrggbb` auf. Themes dürfen jede CSS-Farbe verwenden, auch
   * `color-mix()`; deshalb liest ein Probeelement den berechneten Wert, und eine Zeichenfläche
   * rechnet ihn in Kanäle um. Ohne Zeichenfläche (Unit-Tests) gibt es `null`.
   */
  private resolve(role: string, property: 'backgroundColor' | 'color'): string | null {
    const window = this.document.defaultView;
    const probe = this.document.createElement('div');
    probe.style[property] = `var(${role})`;
    this.document.body.append(probe);
    const css = window?.getComputedStyle(probe)[property] ?? '';
    probe.remove();
    if (!css) return null;
    const context = this.document.createElement('canvas').getContext?.('2d', {
      willReadFrequently: true,
    });
    if (!context) return null;
    context.fillStyle = css;
    context.fillRect(0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
    return rgbToHex(red, green, blue);
  }
}
