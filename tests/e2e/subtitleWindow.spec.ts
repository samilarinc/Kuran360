import { expect, test } from '@playwright/test';

test('subtitle window: the whole verse shows at any size', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'Only desktop browsers have the window');
    test.setTimeout(90_000);
    // Headless Chromium has no picture-in-picture window: a popup stands in for it
    await page.addInitScript(() => {
        (globalThis as any).documentPictureInPicture = {
            requestWindow: ({ width, height }: { width: number; height: number }) =>
                Promise.resolve(globalThis.open('', '', `popup,width=${width},height=${height}`)),
        };
    });
    await page.goto('/my-verses/2/286');
    await page.getByText('Meal Verilerini İndir').click();
    await expect(page.getByText("Kur'an Yolu (Diyanet İşleri)", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    await page.getByLabel('Oynat', { exact: true }).filter({ visible: true }).first().click();

    const popup = page.waitForEvent('popup', { timeout: 20_000 });
    await page.getByLabel('Meal altyazı penceresi').click({ timeout: 20_000 });
    const pip = await popup;
    const text = pip.locator('.text');
    await expect(text).not.toBeEmpty();
    const fits = () => text.evaluate(el => el.scrollHeight <= el.clientHeight);

    for (const [width, height] of [[440, 170], [800, 170], [440, 400], [900, 500]]) {
        await pip.setViewportSize({ width, height });
        await expect.poll(fits).toBe(true);
        await pip.screenshot({ path: testInfo.outputPath(`${width}x${height}.png`) });
    }

    // Where the title row made room for the text, the pointer brings it back
    await pip.setViewportSize({ width: 440, height: 170 });
    await expect(pip.locator('body')).toHaveClass('compact');
    await pip.mouse.move(200, 100);
    await expect(pip.locator('.head')).toHaveCSS('opacity', '1');
    await pip.screenshot({ path: testInfo.outputPath('hover.png') });

    // A verse no size can hold scrolls
    await text.evaluate(el => { el.textContent = (el.textContent ?? '').repeat(6); });
    await pip.setViewportSize({ width: 441, height: 170 });
    await expect(text).toHaveCSS('overflow-y', 'auto');
    await pip.mouse.move(-1, -1);
    await pip.screenshot({ path: testInfo.outputPath('scroll.png') });
});
