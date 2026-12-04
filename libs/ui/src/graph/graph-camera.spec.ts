import {
  fitCamera,
  INITIAL_CAMERA,
  MAX_SCALE,
  panBy,
  screenToWorld,
  worldToScreen,
  zoomAt,
} from './graph-camera';

const viewport = { width: 400, height: 200 };

describe('Graph-Kamera', () => {
  it('rechnet zwischen Welt und Bildschirm hin und zurück', () => {
    const camera = { x: 10, y: -5, scale: 2 };
    const screen = worldToScreen(camera, viewport, 20, 5);
    expect(screen).toEqual({ x: 220, y: 120 });
    expect(screenToWorld(camera, viewport, screen.x, screen.y)).toEqual({ x: 20, y: 5 });
  });

  it('verschiebt mit der Hand und zoomt um den Punkt unter dem Zeiger', () => {
    expect(panBy({ x: 0, y: 0, scale: 2 }, 20, -10)).toEqual({ x: -10, y: 5, scale: 2 });
    const before = { x: 0, y: 0, scale: 1 };
    const after = zoomAt(before, viewport, 2, 300, 50);
    expect(after.scale).toBe(2);
    expect(screenToWorld(after, viewport, 300, 50)).toEqual(
      screenToWorld(before, viewport, 300, 50),
    );
    expect(zoomAt(before, viewport, 1000).scale).toBe(MAX_SCALE);
  });

  it('passt alle Knoten mit Rand ein und zoomt bei einem Knoten nicht zu nah', () => {
    const positions = new Float32Array([-100, -50, 100, 50]);
    const camera = fitCamera(positions, viewport, 0);
    expect(camera).toEqual({ x: 0, y: 0, scale: 2 });
    expect(fitCamera(positions, { width: 220, height: 200 }, 10).scale).toBe(1);
    expect(fitCamera(new Float32Array([5, 5]), viewport).scale).toBe(2);
    expect(fitCamera(new Float32Array(), viewport)).toBe(INITIAL_CAMERA);
  });
});
