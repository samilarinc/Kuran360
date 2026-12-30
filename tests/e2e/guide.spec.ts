import { expect, test } from '@playwright/test';

const storage = (baseURL: string | undefined, guide: string) => ({
    cookies: [],
    origins: [{ origin: new URL(baseURL!).origin, localStorage: [{ name: 'welcome.v1', value: 'done' }, { name: 'guide.v1', value: guide }] }],
});

test('the main menu tour walks through the controls once', async ({ browser, baseURL }, testInfo) => {
    const context = await browser.newContext({ ...testInfo.project.use, baseURL, storageState: storage(baseURL, '[]') });
    const page = await context.newPage();
    const next = page.getByRole('button', { name: 'Devam Et' });
    await page.goto('/');
    for (let stop = 1; stop <= 4; stop++) {
        await expect(page.getByText(`${stop} / 4`, { exact: true })).toBeVisible();
        await page.screenshot({ path: testInfo.outputPath(`menu-${stop}.png`) });
        if (stop < 4) await next.click();
    }
    await page.getByRole('button', { name: 'Tamam' }).click();
    await expect(page.getByText('4 / 4', { exact: true })).toHaveCount(0);
    await page.reload();
    await expect(page.getByText('Sureler', { exact: true })).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(page.getByText('1 / 4', { exact: true })).toHaveCount(0);
    await context.close();
});

test('the surah tour starts once the verses are there', async ({ browser, baseURL }, testInfo) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ ...testInfo.project.use, baseURL, storageState: storage(baseURL, '["menu"]') });
    const page = await context.newPage();
    await page.goto('/surah/112');
    // A first visitor downloads the verses, then the page reloads
    await page.getByText('Meal Verilerini İndir').click();
    for (let stop = 1; stop <= 4; stop++) {
        await expect(page.getByText(`${stop} / 4`, { exact: true })).toBeVisible({ timeout: 150_000 });
        await page.screenshot({ path: testInfo.outputPath(`surah-${stop}.png`) });
        if (stop < 4) await page.getByRole('button', { name: 'Devam Et' }).click();
    }
    await page.getByRole('button', { name: 'Tamam' }).click();
    await expect(page.getByText('4 / 4', { exact: true })).toHaveCount(0);
    await context.close();
});

test('the info button opens a page\'s tour, which never starts by itself', async ({ browser, baseURL }, testInfo) => {
    const context = await browser.newContext({ ...testInfo.project.use, baseURL, storageState: storage(baseURL, '["menu","reading"]') });
    const page = await context.newPage();
    await page.goto('/zekat');
    const info = page.getByRole('button', { name: 'Bu Sayfayı Tanı' });
    await expect(info).toBeVisible();
    const count = page.getByText(/^\d+ \/ \d+$/);
    await expect(count).toHaveCount(0);
    await info.click();
    await expect(count).toHaveText(/^1 \/ /);
    await page.screenshot({ path: testInfo.outputPath('zakat-intro.png') });
    await page.getByRole('button', { name: 'Devam Et' }).click();
    await expect(count).toHaveText(/^2 \/ /);
    await page.screenshot({ path: testInfo.outputPath('zakat-2.png') });
    await page.getByRole('button', { name: 'Geç', exact: true }).click();
    await expect(count).toHaveCount(0);
    await context.close();
});
