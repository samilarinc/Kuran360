import { expect, test } from '@playwright/test';
import tr from '../../src/locales/tr.json';

test('the Linux install command is copied from the Desktop Version window', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/about');
    await page.getByText(tr.about.desktop.title, { exact: true }).click();
    await page.getByRole('button', { name: tr.about.desktop.command }).click();
    await expect(page.getByRole('button', { name: tr.common.copied, exact: true })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('curl -fsSL https://kuran360.com/install.sh | bash');
});
