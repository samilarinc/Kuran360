import { expect, test } from '@playwright/test';

test('three months: today first, the rest behind the headings', async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const shown = (text: string | RegExp) => page.getByText(text, typeof text === 'string' ? { exact: true } : {}).filter({ visible: true }).first();
    const day = (name: string) => page.getByRole('button', { name });
    const log = () => page.evaluate(() => JSON.parse(localStorage.getItem('threeMonths.v1') ?? '{}'));

    // 17 Recep 1448
    await page.clock.install({ time: new Date('2026-12-26T14:00:00+03:00') });
    await page.goto('/uc-aylar');
    await expect(shown('Recep ayının 17. günü')).toBeVisible();

    // Closed: this week's days and the next kandil only
    await expect(day('Recep 12: işaretsiz')).toBeVisible();
    await expect(day('Recep 1: işaretsiz')).toHaveCount(0);
    await expect(shown('Miraç Kandili')).toBeVisible();
    await expect(page.getByText('Regaib Kandili')).toHaveCount(0);
    await day('Recep 17: işaretsiz').click();
    await expect(day('Recep 17: tutuldu')).toBeVisible();

    // Opened: the whole month, the other months, the evening question and sharing
    await shown('Oruçlar').click();
    await day('Recep 1: işaretsiz').click();
    await expect(shown('Bu ay 2 gün oruç')).toBeVisible();
    await page.getByRole('switch', { name: 'Her Akşam Oruç Sorusu' }).click();
    await expect.poll(async () => (await log()).askFasts).toBe(true);
    expect((await log()).fasts).toEqual({ '2026-12-10': 'fasted', '2026-12-26': 'fasted' });
    await expect(shown('Paylaş')).toBeVisible();
    await page.getByRole('radio', { name: 'Şaban' }).click();
    await expect(day('Şaban 15: işaretsiz')).toBeVisible();
    await shown('Oruçlar').click();
    await expect(day('Recep 17: tutuldu')).toBeVisible();

    await shown('Kandiller').click();
    await expect(shown('Regaib Kandili')).toBeVisible();

    // A plan started here puts its reading in the hero; ending it is behind the heading
    await shown('Hatim').click();
    await page.getByRole('radio', { name: 'Ramazan Sonu' }).click();
    await shown('Başla').click();
    await expect(shown('Okumaya Devam Et')).toBeVisible();
    await expect(shown(/^Ramazan Sonu, /)).toBeVisible();
    await shown('Planı Bitir').click();
    await page.clock.runFor(500);
    await page.waitForTimeout(400);
    await page.screenshot({ path: test.info().outputPath('ask.png') });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.screenshot({ path: test.info().outputPath('ask-dark.png') });
    await page.emulateMedia({ colorScheme: 'light' });
    await shown('Vazgeç').click();
    await expect(shown('Okumaya Devam Et')).toBeVisible();
    await shown('Planı Bitir').click();
    await shown('Bitir').click();
    await expect(page.getByText('Okumaya Devam Et')).toHaveCount(0);

    // A page opened from here comes back to the same open sections
    await shown('Regaib Kandili').click();
    await expect(page).toHaveURL(/\/kandil\/regaib$/);
    await page.goBack();
    await expect(shown('Regaib Kandili')).toBeVisible();
    expect(errors).toEqual([]);
});
