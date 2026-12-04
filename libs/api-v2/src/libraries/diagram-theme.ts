/** Mermaid-Farbvariable → Rolle der App (Bauplan 7, „Farbrollen“). */
const DIAGRAM_ROLES: Readonly<Record<string, string>> = {
  background: '--background-primary',
  primaryColor: '--background-secondary',
  primaryTextColor: '--text-normal',
  primaryBorderColor: '--interactive-accent',
  secondaryColor: '--background-primary-alt',
  tertiaryColor: '--background-primary-alt',
  lineColor: '--text-muted',
  textColor: '--text-normal',
  noteBkgColor: '--background-primary-alt',
  noteTextColor: '--text-normal',
  noteBorderColor: '--background-modifier-border',
};

/** Wandelt eine berechnete CSS-Farbe in eine Schreibweise, die Mermaid versteht. */
export type CssColorConverter = (cssColor: string) => string | null;

/**
 * Über ein 1×1-Canvas: Mermaid rechnet mit den Farben und versteht `color-mix()` oder `oklab`
 * nicht.
 */
function canvasConverter(document: Document): CssColorConverter {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext?.('2d', { willReadFrequently: true });
  return (cssColor) => {
    if (!context) return null;
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = cssColor;
    context.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
  };
}

/** Farben und Schrift eines Diagramms aus den Rollen, wie sie in `host` gelten. */
export function diagramThemeVariables(
  host: HTMLElement,
  convert: CssColorConverter = canvasConverter(host.ownerDocument),
): Record<string, string> {
  const view = host.ownerDocument.defaultView;
  if (!view) return {};
  const probe = host.ownerDocument.createElement('div');
  probe.hidden = true;
  host.append(probe);
  try {
    const variables: Record<string, string> = {};
    for (const [name, role] of Object.entries(DIAGRAM_ROLES)) {
      probe.style.color = `var(${role})`;
      const css = view.getComputedStyle(probe).color;
      const color = css ? convert(css) : null;
      if (color) variables[name] = color;
    }
    const font = view.getComputedStyle(host).fontFamily;
    if (font) variables['fontFamily'] = font;
    return variables;
  } finally {
    probe.remove();
  }
}
