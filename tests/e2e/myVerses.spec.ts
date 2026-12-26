import { expect, test } from '@playwright/test';

test('my verses: add ready and picked passages, listen, remove with undo', async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const shown = (text: string) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

    await page.goto('/');
    await shown('Ezberlerim').click();
    await expect(page).toHaveURL(/\/my-verses$/);
    await page.getByText('Meal Verilerini İndir').click();
    // The page reloads itself once the data is stored
    await expect(shown('Listen henüz boş')).toBeVisible({ timeout: 90_000 });

    await shown('Bilinen ayetlerden ekle').click();
    await page.getByRole('checkbox', { name: /Âyetel Kürsî/ }).click();
    await page.getByRole('checkbox', { name: /Âmenerrasûlü/ }).click();
    await page.getByLabel('Kapat').last().click();
    await expect(shown('Bakara 285-286')).toBeVisible();

    // The same range as a ready passage takes its name
    await shown('Sureden ayet seç').click();
    await page.getByPlaceholder('Sure adı veya numarası').fill('ihlas');
    await page.getByText('4 ayet', { exact: true }).click();
    await shown('Bütün sure').click();
    await shown('Ekle').click();
    await expect(page.getByLabel('Kaldır: İhlâs Suresi')).toBeAttached();

    await page.reload();
    const removeKursi = page.getByLabel('Kaldır: Âyetel Kürsî');
    await removeKursi.click();
    await expect(removeKursi).toHaveCount(0);
    await shown('Geri al').click();
    await expect(removeKursi).toBeVisible();

    await page.getByLabel('Dinle: Âmenerrasûlü').click();
    await page.getByLabel('Durdur: Âmenerrasûlü').click();
    await expect(page.getByLabel('Dinle: Âmenerrasûlü')).toBeVisible();

    // One verse from its own menu while reading
    await page.goto('/surah/112');
    await page.getByLabel('Diğer işlemler').filter({ visible: true }).first().click();
    await shown('Ezberlerime ekle').click();
    await page.goto('/my-verses');
    await expect(page.getByLabel('Kaldır: İhlas 1')).toBeAttached();
    expect(errors).toEqual([]);
});
