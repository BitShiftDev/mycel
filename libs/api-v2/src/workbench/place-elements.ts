/**
 * Bringt die eigenen Kinder eines Elements in die gewünschte Reihenfolge und entfernt die übrigen
 * eigenen. Fremde Kinder, etwa von Plugins, bleiben stehen. Verschoben wird nur, was nicht schon
 * an der richtigen Stelle steht, weil jedes Umhängen Fokus und Auswahl zurücksetzt.
 */
export function placeElements(
  container: Element,
  wanted: readonly Element[],
  isOwn: (el: Element) => boolean,
): void {
  const ownFrom = (el: Element | null): Element | null => {
    while (el && !isOwn(el)) el = el.nextElementSibling;
    return el;
  };
  let expected = ownFrom(container.firstElementChild);
  for (const el of wanted) {
    if (el === expected) expected = ownFrom(el.nextElementSibling);
    else container.insertBefore(el, expected);
  }
  while (expected) {
    const next = ownFrom(expected.nextElementSibling);
    expected.remove();
    expected = next;
  }
}
