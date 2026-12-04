import { describe, expect, it } from 'vitest';
import { EMPTY_CANVAS, type CanvasDocument } from './canvas-data';
import { CanvasHistory } from './canvas-history';

function version(value: number): CanvasDocument {
  return { ...EMPTY_CANVAS, extra: { value } };
}

describe('CanvasHistory', () => {
  it('nimmt Schritte zurück und wiederholt sie', () => {
    const history = new CanvasHistory(version(0));
    history.apply(version(1));
    history.apply(version(2));
    expect(history.undo()).toBe(true);
    expect(history.document.extra).toEqual({ value: 1 });
    expect(history.redo()).toBe(true);
    expect(history.document.extra).toEqual({ value: 2 });
    expect(history.redo()).toBe(false);
  });

  it('fasst Änderungen mit demselben Schlüssel zusammen, bis versiegelt wird', () => {
    const history = new CanvasHistory(version(0));
    history.apply(version(1), 'schieben');
    history.apply(version(2), 'schieben');
    history.seal();
    history.apply(version(3), 'schieben');
    history.undo();
    expect(history.document.extra).toEqual({ value: 2 });
    history.undo();
    expect(history.document.extra).toEqual({ value: 0 });
    expect(history.canUndo).toBe(false);
  });

  it('verwirft nach einer neuen Änderung das Wiederholen', () => {
    const history = new CanvasHistory(version(0));
    history.apply(version(1));
    history.undo();
    history.apply(version(2));
    expect(history.canRedo).toBe(false);
  });

  it('übergeht unveränderte Stände', () => {
    const start = version(0);
    const history = new CanvasHistory(start);
    expect(history.apply(start)).toBe(false);
    expect(history.canUndo).toBe(false);
  });

  it('ändert beim Umschreiben alle Stände', () => {
    const history = new CanvasHistory(version(0));
    history.apply(version(1));
    history.rewrite((canvas) => ({ ...canvas, extra: { ...canvas.extra, neu: true } }));
    history.undo();
    expect(history.document.extra).toEqual({ value: 0, neu: true });
  });
});
