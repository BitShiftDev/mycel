import { offlineMessage } from '@mycel/core';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SecretStore } from '../secrets/secret-store';
import { gitHubEnvironment, GitHubLogin } from './github-login';

const cipher = {
  isAvailable: async () => true,
  encrypt: async (text: string) => Buffer.from(Buffer.from(text).map((byte) => byte ^ 0x5a)),
  decrypt: async (data: Buffer) => Buffer.from(data.map((byte) => byte ^ 0x5a)).toString(),
};
const DEVICE = {
  device_code: 'geraet',
  user_code: 'WDJB-MJHT',
  verification_uri: 'https://github.com/login/device',
  expires_in: 900,
  interval: 5,
};
const tokens = (name: string) => ({
  access_token: `ghu_${name}`,
  expires_in: 28_800,
  refresh_token: `ghr_${name}`,
});

describe('GitHubLogin', () => {
  let folder = '';
  let now = 0;
  let waits: number[] = [];
  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'mycel-github-'));
    now = 1_000_000;
    waits = [];
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  /** Antwortet der Reihe nach; `Error` steht für fehlendes Netz. */
  function create(answers: unknown[]) {
    const sent: Record<string, string>[] = [];
    const login = new GitHubLogin({
      app: { clientId: 'Iv1.test', slug: 'mycel-test' },
      store: new SecretStore(path.join(folder, 'github-login.json'), cipher),
      now: () => now,
      wait: async (ms) => {
        waits.push(ms);
        now += ms;
      },
      fetch: async (_url, init) => {
        sent.push(Object.fromEntries(new URLSearchParams(init.body as string)));
        const answer = answers.shift();
        if (answer instanceof Error) throw answer;
        return Response.json(answer);
      },
    });
    return { login, sent };
  }

  it('wartet auf die Bestätigung und merkt sich das Token verschlüsselt', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { login, sent } = create([
      DEVICE,
      { error: 'authorization_pending' },
      new Error('offline'),
      { error: 'slow_down' },
      tokens('eins'),
    ]);
    expect(await login.isSignedIn()).toBe(false);
    expect(await login.start()).toEqual({
      userCode: 'WDJB-MJHT',
      verificationUrl: 'https://github.com/login/device',
    });
    expect(await login.finish()).toBe(true);
    expect(waits).toEqual([5000, 5000, 5000, 10_000]);
    expect(sent.at(-1)).toMatchObject({ client_id: 'Iv1.test', device_code: 'geraet' });
    expect(await readFile(path.join(folder, 'github-login.json'), 'utf8')).not.toContain('ghu_');
    expect(await create([]).login.token()).toBe('ghu_eins');
  });

  it('erneuert ein ablaufendes Token nur einmal, auch bei zwei Anfragen zugleich', async () => {
    const { login, sent } = create([DEVICE, tokens('eins'), tokens('zwei')]);
    await login.start();
    await login.finish();
    now += 28_300_000;
    expect(await Promise.all([login.token(), login.token()])).toEqual(['ghu_zwei', 'ghu_zwei']);
    expect(sent).toHaveLength(3);
    expect(sent[2]).toEqual({
      client_id: 'Iv1.test',
      grant_type: 'refresh_token',
      refresh_token: 'ghr_eins',
    });
    expect(await create([]).login.token()).toBe('ghu_zwei');
  });

  it('behält die Anmeldung ohne Netz und vergisst sie erst, wenn GitHub sie ablehnt', async () => {
    const { login } = create([
      DEVICE,
      tokens('eins'),
      new Error('offline'),
      { error: 'bad_refresh_token' },
    ]);
    await login.start();
    await login.finish();
    now += 28_300_000;
    await expect(login.token()).rejects.toThrow(offlineMessage());
    expect(await login.isSignedIn()).toBe(true);
    await expect(login.token()).rejects.toThrow('Melde dich');
    expect(await login.isSignedIn()).toBe(false);
  });

  it('meldet abgelehnte und abgelaufene Codes und lässt sich abbrechen', async () => {
    const denied = create([DEVICE, { error: 'access_denied' }]).login;
    await denied.start();
    await expect(denied.finish()).rejects.toThrow('abgebrochen');

    const pending = Array.from({ length: 200 }, () => ({ error: 'authorization_pending' }));
    const expired = create([DEVICE, ...pending]).login;
    await expired.start();
    await expect(expired.finish()).rejects.toThrow('abgelaufen');

    const cancelled = create([DEVICE, tokens('eins')]).login;
    await cancelled.start();
    const finished = cancelled.finish();
    cancelled.cancel();
    expect(await finished).toBe(false);
    expect(await cancelled.isSignedIn()).toBe(false);
  });

  it('meldet ab', async () => {
    const { login } = create([DEVICE, tokens('eins')]);
    await login.start();
    await login.finish();
    await login.logout();
    await expect(login.token()).rejects.toThrow('Melde dich');
    expect(await create([]).login.isSignedIn()).toBe(false);
  });

  it('schickt niemanden auf eine fremde Seite', async () => {
    const { login } = create([{ ...DEVICE, verification_uri: 'https://github.com.example/x' }]);
    await expect(login.start()).rejects.toThrow('gescheitert');
  });
});

describe('gitHubEnvironment', () => {
  const fill = (url: string) =>
    execFileSync('git', ['credential', 'fill'], {
      input: `url=${url}\n\n`,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
      env: {
        PATH: process.env['PATH'],
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_TERMINAL_PROMPT: '0',
        // Eine andere Anmeldehilfe, die für GitHub nicht drankommen darf.
        ...gitHubEnvironment('ghu_geheim', { GIT_CONFIG_COUNT: '1' }),
        GIT_CONFIG_KEY_0: 'credential.helper',
        GIT_CONFIG_VALUE_0: '!echo username=andere; echo password=anderes; :',
      },
    });

  it('gibt Git das Token für github.com und nur dafür', () => {
    expect(fill('https://github.com/name/notizen.git')).toContain(
      'username=x-access-token\npassword=ghu_geheim\n',
    );
    expect(fill('https://example.org/notizen.git')).toContain('password=anderes');
    expect(fill('https://github.com.example.org/x.git')).toContain('password=anderes');
  });
});
