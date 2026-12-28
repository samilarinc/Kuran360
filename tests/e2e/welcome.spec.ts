import { expect, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

test('the first launch opens the tour, and its choices shape the main menu', async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const shot = (name: string) => page.screenshot({ path: testInfo.outputPath(`${name}.png`) });
    const next = page.getByRole('button', { name: 'Devam Et' });

    await page.goto('/');
    await expect(page.getByText('Hoş Geldiniz', { exact: true })).toBeVisible();
    await shot('1-look');
    await next.click();
    await page.getByRole('checkbox', { name: /Kıble/ }).click();
    await shot('2-shortcuts');
    await next.click();
    await expect(page.getByText('Okuma ve Dinleme', { exact: true })).toBeVisible();
    await shot('3-reading');
    await next.click();
    await expect(page.getByText('Konumumu Bul', { exact: true })).toBeVisible();
    await shot('4-prayer');
    await next.click();
    await shot('5-home');
    // The first switch is the Hadith of the Day, off for a newcomer
    await page.getByRole('switch').first().click();
    await page.getByRole('button', { name: 'Başla' }).click();
    // The main menu's own tour follows
    await page.getByRole('button', { name: 'Geç', exact: true }).click();

    await expect(page.getByText('Sureler', { exact: true })).toBeVisible();
    await expect(page.getByText('Günün Hadisi', { exact: true })).toBeVisible();
    await expect(page.getByText('Siyerden Bir Kesit', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Kısayollarım', { exact: true })).toBeVisible();
    await shot('6-menu');

    // Settings are saved shortly after the last change
    await page.waitForTimeout(1000);
    await page.reload();
    await expect(page.getByText('Sureler', { exact: true })).toBeVisible();
    await expect(page.getByText('Hoş Geldiniz', { exact: true })).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('the tour can be skipped, and a link to a page opens that page', async ({ page }) => {
    await page.goto('/esmaul-husna');
    await expect(page.getByText('Hoş Geldiniz', { exact: true })).toHaveCount(0);
    await page.goto('/');
    await page.getByRole('button', { name: 'Geç', exact: true }).click();
    await expect(page.getByText('Sureler', { exact: true })).toBeVisible();
    await expect(page.getByText('Günün Hadisi', { exact: true })).toHaveCount(0);
});
