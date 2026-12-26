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
    await expect(shown('Listen Henüz Boş')).toBeVisible({ timeout: 90_000 });

    await shown('Bilinen Ayetlerden Ekle').click();
    await page.getByRole('checkbox', { name: /Âyetel Kürsî/ }).click();
    await page.getByRole('checkbox', { name: /Âmenerrasûlü/ }).click();
    await page.getByLabel('Kapat').last().click();
    await expect(shown('Bakara 285-286')).toBeVisible();

    // The same range as a ready passage takes its name
    await shown('Sureden Ayet Seç').click();
    await page.getByPlaceholder('Sure adı veya numarası').fill('ihlas');
    await page.getByText('4 ayet', { exact: true }).click();
    await shown('Bütün sure').click();
    await shown('Ekle').click();
    await expect(page.getByLabel('Kaldır: İhlâs Suresi')).toBeAttached();

    // Transliteration and translation can be hidden here, and stay hidden
    const translation = page.getByText("Kur'an Yolu (Diyanet İşleri)", { exact: true });
    const transliteration = page.getByText(/llâhu lâ ilâhe illâ huve-lhayyu/);
    await expect(translation.first()).toBeAttached();
    await expect(transliteration).toHaveCount(0);
    await page.getByText('Türkçe Okunuş', { exact: true }).click();
    await expect(transliteration.first()).toBeAttached();
    await page.getByText('Türkçe Okunuş', { exact: true }).click();
    await page.getByText('Meal', { exact: true }).click();
    await expect(translation).toHaveCount(0);
    await expect(transliteration).toHaveCount(0);
    // Settings are saved shortly after the last change
    await page.waitForTimeout(1000);

    await page.reload();
    await expect(page.getByLabel('Kaldır: Âyetel Kürsî')).toBeVisible();
    await expect(translation).toHaveCount(0);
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
    await expect(translation.first()).toBeAttached();
    await page.getByLabel('Diğer işlemler').filter({ visible: true }).first().click();
    await shown('Ezberlerime ekle').click();
    await page.goto('/my-verses');
    await expect(page.getByLabel('Kaldır: İhlas 1')).toBeAttached();
    expect(errors).toEqual([]);
});
