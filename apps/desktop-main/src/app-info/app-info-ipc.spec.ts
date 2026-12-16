import { APP_CHANNELS } from '@mycel/core';
import { describe, expect, it } from 'vitest';
import { appInfoFrom, registerAppInfoIpc } from './app-info-ipc';

describe('registerAppInfoIpc', () => {
  it('answers with the versions of app, Electron and system', async () => {
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    const info = appInfoFrom({
      name: 'Mycel',
      version: '0.1.0-beta.1',
      versions: { electron: '45.5.0', chrome: '150.0', node: '24.1.0' },
      platform: 'darwin',
      arch: 'arm64',
      systemVersion: '15.2',
      homeDir: '/Users/anna',
    });
    registerAppInfoIpc({ ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) }, info });
    expect(await handlers.get(APP_CHANNELS.info)?.(null)).toEqual({
      name: 'Mycel',
      version: '0.1.0-beta.1',
      electron: '45.5.0',
      chrome: '150.0',
      node: '24.1.0',
      platform: 'darwin',
      arch: 'arm64',
      osVersion: '15.2',
      homeDir: '/Users/anna',
    });
  });
});
