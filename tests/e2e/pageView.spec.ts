import { expect, test } from '@playwright/test';

test('a tap on a verse opens its actions, a tap on a blank spot closes them', async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));

    // The last page: three short surahs
    await page.goto('/page/604');
    await page.getByText('Meal Verilerini İndir').click();
    // The page reloads itself once the data is stored
    const band = page.getByText('4 ayet', { exact: true }).first();
    await expect(band).toBeVisible({ timeout: 90_000 });

    const action = page.getByText('Tefsiri Aç', { exact: true });
    await expect(action).toHaveCount(0);
    await page.getByText(/﴿[1١]﴾/).first().click();
    await expect(action).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('actions.png') });
    await band.click();
    await expect(action).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('the listening options are the same before and during a recitation', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/page/604');
    await page.getByText('Meal Verilerini İndir').click();
    await expect(page.getByText('4 ayet', { exact: true }).first()).toBeVisible({ timeout: 90_000 });

    const options = page.getByLabel('Dinleme Ayarları', { exact: true });
    const names = ['Okuyucu', 'Okuma Hızı', 'Durma ve Tekrar', 'Ayet Tekrarı', 'Durdur'];
    const modes = page.getByRole('radiogroup').last().getByRole('radio');
    const check = async (shot: string) => {
        await options.click();
        for (const name of names) await expect(page.getByText(name, { exact: true }).filter({ visible: true })).toHaveCount(1);
        await page.waitForTimeout(500);
        await page.screenshot({ path: test.info().outputPath(shot) });
        return modes.allInnerTexts();
    };
    const idle = await check('idle.png');
    await page.getByLabel('Kapat', { exact: true }).last().click();
    await expect(page.getByText('Durma ve Tekrar', { exact: true })).toHaveCount(0);
    await page.getByLabel('Sayfayı Dinle', { exact: true }).click();
    expect(await check('playing.png')).toEqual(idle);
    await expect(page.getByText('Çalmıyor', { exact: true })).toHaveCount(0);
});
