import { expect, test } from './fixtures';

test('App startet und zeigt das Hauptfenster', async ({ app, window, consoleErrors }) => {
  await expect(window).toHaveTitle(/Mycel/);
  await expect(window.locator('my-root')).toBeAttached();

  const windowCount = await app.evaluate(
    ({ BrowserWindow }) => BrowserWindow.getAllWindows().length,
  );
  expect(windowCount).toBe(1);
  expect(consoleErrors).toEqual([]);
});
