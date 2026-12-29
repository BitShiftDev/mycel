import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from './phone';

/** Ein Repository, in dem ein Rechner schon Notizen abgelegt hat. */
async function laptopWithServer(folder: string) {
  const server = path.join(folder, 'Server.git');
  const laptop = path.join(folder, 'Laptop');
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', laptop, '-c', 'user.name=L', '-c', 'user.email=l@l', ...args], {
      encoding: 'utf8',
      env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
    });
  await mkdir(laptop, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', server]);
  git('init', '-q', '-b', 'main');
  git('remote', 'add', 'origin', server);
  const push = async (name: string, text: string) => {
    await writeFile(path.join(laptop, name), text);
    git('add', '-A');
    git('commit', '-qm', name);
    git('push', '-q', '-u', 'origin', 'main');
  };
  return { server, laptop, git, push };
}

test.describe('Sync', () => {
  test.use({ files: { '.mycel/appearance.json': '{}' } });

  test('holt den Vault, lädt beim Verlassen hoch und sieht beim Zurückkehren nach', async ({
    phone,
    vault,
    folder,
  }) => {
    test.setTimeout(45_000);
    const { page } = phone;
    const { server, laptop, git, push } = await laptopWithServer(folder);
    await push('Vom Rechner.md', 'Vom Rechner\n');

    await page.locator('.notice-action', { hasText: 'Verbinden' }).tap();
    await page.locator('.mycel-sync-setup-address').fill(server);
    await page.getByRole('button', { name: 'Weiter' }).tap();
    await page.getByRole('button', { name: 'Verbinden und synchronisieren' }).tap();
    await expect
      .poll(() => readFile(path.join(vault, 'Vom Rechner.md'), 'utf8').catch(() => ''))
      .toBe('Vom Rechner\n');
    await page.locator('.notice-action', { hasText: 'Einschalten' }).tap();

    // Der Stand steht in der Seitenleiste, denn eine Statusleiste gibt es hier nicht.
    await phone.openDrawer('left');
    const state = page.locator('.mycel-ribbon-sync');
    await expect(state).toHaveAttribute('aria-label', /^Synchronisiert um/);

    await phone.openNote('Vom Rechner.md');
    await page.locator('.mod-root .cm-line').first().tap();
    await page.keyboard.press('End');
    await page.keyboard.type(' und vom Handy');
    phone.host.tell('pause');
    const pulled = () => {
      git('pull', '-q');
      return readFile(path.join(laptop, 'Vom Rechner.md'), 'utf8');
    };
    await expect.poll(pulled, { timeout: 15_000 }).toBe('Vom Rechner und vom Handy\n');

    await push('Später.md', 'Später\n');
    // So lange war die App nicht vorn.
    await page.evaluate(() => {
      const now = Date.now;
      Date.now = () => now() + 120_000;
    });
    phone.host.tell('resume');
    await expect
      .poll(() => readFile(path.join(vault, 'Später.md'), 'utf8').catch(() => ''))
      .toBe('Später\n');
    expect(git('log', '--format=%s').split('\n')[1]).toMatch(/^Sync von/);
    expect(phone.errors).toEqual([]);
  });
});
