import { expect, test } from '@playwright/test';

test('right click copies the address of verses, pages and other sites', async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'There is no right click on a phone');
    test.setTimeout(120_000);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const shown = (text: string | RegExp) => page.getByText(text, typeof text === 'string' ? { exact: true } : {}).filter({ visible: true }).first();
    /** Right clicks, copies the address and checks that the page stayed where it was */
    const expectLink = async (target: ReturnType<typeof shown>, address: RegExp) => {
        const before = page.url();
        await target.click({ button: 'right' });
        await shown('Bağlantıyı kopyala').click();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(address);
        expect(page.url()).toBe(before);
    };

    await page.goto('/');
    await expectLink(page.getByLabel('Ayarlar', { exact: true }).first(), /\/settings$/);

    await page.goto('/uc-aylar');
    await shown('Kandiller').click();
    await expectLink(shown('Miraç Kandili'), /\/kandil\/\w+/);
    await expectLink(shown('Fitre ve Zekât'), /\/zekat$/);

    await page.goto('/esmaul-husna');
    await shown('Sıfatlar').click();
    await shown('Vücûd').click();
    const openVerse = shown(/^Ayeti aç/i);
    await expectLink(openVerse, /\/surah\/\d+\/verse\/\d+$/);
    await expect(openVerse).toBeVisible();

    await page.goto('/roadmap');
    await expectLink(page.getByRole('link').filter({ visible: true }).last(), /^https:\/\/github\.com\//);

    await page.goto('/umrah-checklist');
    await expectLink(page.getByRole('link').filter({ visible: true }).first(), /^https:\/\//);

    // A middle click opens the other site in a new tab
    await context.route(/^https:\/\/(?!localhost)/, route => route.fulfill({ body: 'elsewhere' }));
    const opened = context.waitForEvent('page');
    await page.getByRole('link').filter({ visible: true }).first().click({ button: 'middle' });
    expect((await opened).url()).toMatch(/^https:\/\/|^about:blank$/);
    expect(errors).toEqual([]);
});
