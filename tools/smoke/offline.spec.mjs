/**
 * `npm run smoke -- --offline`: wie der abgeschottete Lauf startet. Dass er wirklich weder Netz noch
 * Umgebung hat, prüft `apps/desktop-e2e/src/smoke.e2e.ts` in der App.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { XVFB_SCREEN } from '../e2e.mjs';
import { ISOLATED_ENV, isIsolated, planOfflineRun, unshareArgs } from './offline.mjs';

const base = {
  platform: /** @type {const} */ ('linux'),
  uid: 1000,
  headless: false,
  hasXvfbRun: true,
  searchPath: '/usr/bin',
  dir: '/tmp/lauf',
  command: ['/usr/bin/node', 'run.mjs', '--offline'],
};

/** @param {Partial<Parameters<typeof planOfflineRun>[0]>} [overrides] */
function plan(overrides) {
  const result = planOfflineRun({ ...base, ...overrides });
  if ('error' in result) throw new Error(result.error);
  return result;
}

describe('planOfflineRun', () => {
  it('startet den Befehl unter Xvfb in eigenen Namensräumen', () => {
    const { command, args } = plan();
    expect(command).toBe('unshare');
    expect(args.slice(0, args.indexOf('--'))).toEqual(unshareArgs(1000));
    expect(args).toEqual(expect.arrayContaining(['--net', '--pid', '--mount-proc']));
    expect(args.slice(args.indexOf('xvfb-run'))).toEqual([
      'xvfb-run',
      '--auto-servernum',
      `--server-args=-screen 0 ${XVFB_SCREEN}`,
      '--',
      ...base.command,
    ]);
  });

  it('gibt nur Suchpfad, eigene Ordner und die Markierung weiter', () => {
    expect(plan().env).toEqual({
      PATH: '/usr/bin',
      HOME: '/tmp/lauf/home',
      TMPDIR: '/tmp/lauf/tmp',
      XDG_SESSION_TYPE: 'x11',
      [ISOLATED_ENV]: '1',
    });
  });

  it('braucht mit --headless kein Xvfb', () => {
    const { args, env } = plan({ headless: true, hasXvfbRun: false });
    expect(args).not.toContain('xvfb-run');
    expect(args.slice(-3)).toEqual(base.command);
    expect(env).not.toHaveProperty('XDG_SESSION_TYPE');
  });

  it('legt nur ohne root einen eigenen Nutzerraum an', () => {
    expect(unshareArgs(1000)).toContain('--map-current-user');
    expect(unshareArgs(0)).not.toContain('--user');
  });

  it('sagt, was fehlt', () => {
    expect(planOfflineRun({ ...base, platform: 'darwin' })).toEqual({
      error: '--offline gibt es nur unter Linux.',
    });
    expect(planOfflineRun({ ...base, hasXvfbRun: false })).toEqual({
      error: expect.stringContaining('xvfb-run fehlt'),
    });
  });
});

describe('isIsolated', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('hält einen gewöhnlichen Aufruf nicht für abgeschottet', () => {
    vi.stubEnv(ISOLATED_ENV, undefined);
    expect(isIsolated()).toBe(false);
  });
});
