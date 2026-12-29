import { describe, expect, it } from 'vitest';
import { deviceKind, hostIpc, mobileHost, type HostIpc } from './host';

const ipc = { invoke: async () => null } as unknown as HostIpc;

describe('hostIpc', () => {
  it('nimmt auf dem Desktop ipcRenderer aus Electron', () => {
    const scope = { require: (id: string) => (id === 'electron' ? { ipcRenderer: ipc } : null) };
    expect(hostIpc(scope)).toBe(ipc);
    expect(mobileHost(scope)).toBeNull();
  });

  it('nimmt auf dem Handy den Unterbau der Seite', () => {
    const scope = { mycelHost: { ipcRenderer: ipc, start: async () => 'de' } };
    expect(hostIpc(scope)).toBe(ipc);
    expect(mobileHost(scope)).toBe(scope.mycelHost);
  });

  it('unterscheidet Handy und Tablet an der kurzen Seite', () => {
    const mycelHost = { ipcRenderer: ipc };
    expect(deviceKind({ screen: { width: 360, height: 800 } })).toBe('desktop');
    expect(deviceKind({ mycelHost, screen: { width: 915, height: 412 } })).toBe('phone');
    expect(deviceKind({ mycelHost, screen: { width: 800, height: 1280 } })).toBe('tablet');
  });

  it('ist im Browser null', () => {
    expect(hostIpc({})).toBeNull();
    expect(mobileHost({ mycelHost: 'x' })).toBeNull();
  });
});
