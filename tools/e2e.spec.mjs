import { describe, expect, it } from 'vitest';
import { planE2eRun, XVFB_SCREEN } from './e2e.mjs';

const base = {
  node: '/usr/bin/node',
  playwrightCli: '/p/cli.js',
  env: { PATH: '/usr/bin', WAYLAND_DISPLAY: 'wayland-0', XDG_SESSION_TYPE: 'wayland' },
};

describe('planE2eRun', () => {
  it('runs under Xvfb on Linux by default, without Wayland', () => {
    const plan = planE2eRun({ ...base, platform: 'linux', args: ['welcome'], hasXvfbRun: true });
    expect(plan).toEqual({
      command: 'xvfb-run',
      args: [
        '--auto-servernum',
        `--server-args=-screen 0 ${XVFB_SCREEN}`,
        '--',
        '/usr/bin/node',
        '/p/cli.js',
        'test',
        'welcome',
      ],
      env: { PATH: '/usr/bin', XDG_SESSION_TYPE: 'x11' },
    });
  });

  it('shows windows with --headed and does not pass the flag on', () => {
    const plan = planE2eRun({
      ...base,
      platform: 'linux',
      args: ['--headed', '-g', 'Karte'],
      hasXvfbRun: true,
    });
    expect(plan).toEqual({
      command: '/usr/bin/node',
      args: ['/p/cli.js', 'test', '-g', 'Karte'],
      env: base.env,
    });
  });

  it('explains how to go on when xvfb-run is missing', () => {
    const plan = planE2eRun({ ...base, platform: 'linux', args: [], hasXvfbRun: false });
    expect(plan).toEqual({ error: expect.stringMatching(/xvfb.*test:e2e:headed/s) });
  });

  it('runs visibly on other systems and says so', () => {
    const plan = planE2eRun({ ...base, platform: 'darwin', args: [], hasXvfbRun: false });
    expect(plan).toMatchObject({
      command: '/usr/bin/node',
      args: ['/p/cli.js', 'test'],
      note: expect.stringMatching(/Linux/),
    });
  });
});
