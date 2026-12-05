import { describe, expect, it } from 'vitest';
import { parseRemoteCall } from './remote-ipc';

describe('parseRemoteCall', () => {
  it('lässt Aufrufe aus der Liste durch', () => {
    const call = { target: 'window', method: 'isMaximized', args: [] };
    expect(parseRemoteCall(call)).toEqual(call);
  });

  it('weist alles andere ab', () => {
    expect(() => parseRemoteCall(null)).toThrow('Ziel');
    expect(() => parseRemoteCall({ target: '__proto__', method: 'x', args: [] })).toThrow('Ziel');
    expect(() => parseRemoteCall({ target: 'app', method: 'quit', args: [] })).toThrow('app.quit');
    expect(() => parseRemoteCall({ target: 'dialog', method: 'showOpenDialog', args: [] })).toThrow(
      'dialog.showOpenDialog',
    );
    expect(() => parseRemoteCall({ target: 'app', method: 'getName' })).toThrow('Argumente');
  });
});
