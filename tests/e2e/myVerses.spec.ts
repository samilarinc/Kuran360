import { expect, test } from '@playwright/test';

test('my verses: read a ready passage, add, name and remove one of my own', async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const shown = (text: string) => page.getByText(text, { exact: true }).filter({ visible: true }).first();

    await page.goto('/');
    await shown('Ezber ve Hatim').click();
    await expect(page).toHaveURL(/\/menu\/memorizing$/);
    await shown('Ezberlerim').click();
    await expect(page).toHaveURL(/\/my-verses$/);
    await expect(shown('Aşr-ı Şerifler')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('list.png') });
    await shown('İlk Bölümünü Ekle').scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath('empty.png') });

    await shown('Âmenerrasûlü').click();
    await expect(page).toHaveURL(/\/my-verses\/2\/285-286$/);
    await page.getByText('Meal Verilerini İndir').click();
    // The page reloads itself once the data is stored
    const translation = page.getByText("Kur'an Yolu (Diyanet İşleri)", { exact: true });
    const transliteration = page.getByText(/Âmene-rrasûlu/i);
    await expect(translation.first()).toBeVisible({ timeout: 90_000 });
    await page.screenshot({ path: test.info().outputPath('passage.png') });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.screenshot({ path: test.info().outputPath('passage-dark.png') });
    await page.emulateMedia({ colorScheme: 'light' });

    // Transliteration and translation can be hidden here, and stay hidden
    await page.getByText('Okunuş', { exact: true }).click();
    await expect(transliteration.first()).toBeAttached();
    await page.getByText('Okunuş', { exact: true }).click();
    await page.getByText('Meal', { exact: true }).click();
    await expect(translation).toHaveCount(0);
    await expect(transliteration).toHaveCount(0);

    await shown('Tümünü Dinle').click();
    await shown('Durdur').click();
    await expect(shown('Tümünü Dinle')).toBeVisible();

    // Repeating: one verse five times, then both of them
    await page.getByRole('switch', { name: 'Tekrar', exact: true }).click();
    await expect(shown('Baştan Sona')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('repeat.png') });
    await page.getByRole('button', { name: '286. ayet', exact: true }).click();
    await page.getByRole('radio', { name: '5', exact: true }).click();
    await expect(shown('Baştan Sona')).toHaveCount(0);
    await shown('Tekrarla').click();
    await expect(page.getByText(/Tekrar · 2:286 · 1\/5/)).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('repeat-one.png') });
    await page.getByRole('button', { name: '285. ayet', exact: true }).click();
    await expect(page.getByText(/Tekrar · 2:286 · 1\/5/)).toBeVisible();
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.screenshot({ path: test.info().outputPath('repeat-dark.png') });
    await page.emulateMedia({ colorScheme: 'light' });
    await shown('Durdur').click();
    await expect(shown('Tekrarla')).toBeVisible();
    // Settings are saved shortly after the last change
    await page.waitForTimeout(1000);
    await page.goto('/my-verses');

    await shown('İlk Bölümünü Ekle').click();
    await shown('Ayetleri Seç').click();
    await page.getByPlaceholder('Sure adı veya numarası').fill('kevser');
    await shown('Kevser').click();
    await shown('Bütün Sure').click();
    await shown('Seç').click();
    await expect(shown('Kevser 1-3')).toBeVisible();
    await page.getByLabel('İsim', { exact: true }).fill('Sabah Namazı');
    await page.screenshot({ path: test.info().outputPath('sheet.png') });
    await shown('Kaydet').click();
    await expect(shown('Bölüm Ekle')).toBeVisible();
    await shown('Sabah Namazı').scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath('own.png') });

    await page.reload();
    await shown('Sabah Namazı').click();
    await expect(page).toHaveURL(/\/my-verses\/108\/1-3$/);
    await shown('İsmi Düzenle').click();
    await page.getByLabel('İsim', { exact: true }).fill('Akşam Namazı');
    await shown('Kaydet').click();
    await expect(shown('Akşam Namazı')).toBeVisible();
    await expect(translation).toHaveCount(0);
    // Pinned, it opens from the main menu under its own name
    await shown('Kısayollara Ekle').click();
    await expect(shown('Kısayollardan Çıkar')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('own-passage.png') });
    await page.waitForTimeout(1000);
    await page.goto('/');
    await expect(shown('Kısayollarım')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('shortcut.png') });

    // The sheet lists the tools in groups that open one at a time
    const add = page.getByLabel('Âmenerrasûlü: Kısayollara Ekle');
    await shown('Düzenle').click();
    await expect(page.getByRole('button', { name: /^Öğren/ })).toBeVisible();
    await expect(add).toHaveCount(0);
    await page.waitForTimeout(500);
    await page.screenshot({ path: test.info().outputPath('sheet-closed.png') });
    await page.getByRole('button', { name: /^Ezberlerim ?\d+/ }).click();
    await add.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath('sheet-open.png') });
    await add.click();
    await page.getByLabel('Âmenerrasûlü yukarı').click();
    await page.getByLabel('Âmenerrasûlü: Kısayollardan Çıkar').click();
    await expect(add).toHaveCount(1);
    await page.getByRole('button', { name: /^Öğren/ }).click();
    await expect(page.getByLabel(/^Siyer.*: Kısayollara Ekle$/)).toBeVisible();
    await expect(add).toHaveCount(0);
    await page.getByLabel('Kapat', { exact: true }).last().click();
    await shown('Akşam Namazı').click();
    await expect(page).toHaveURL(/\/my-verses\/108\/1-3$/);
    await shown('Kısayollardan Çıkar').click();
    await expect(shown('Kısayollara Ekle')).toBeVisible();
    await page.goBack();
    await page.goto('/my-verses');
    await shown('Akşam Namazı').click();
    await shown('Kaldır').click();
    await expect(shown('Listeden Kaldırılsın Mı?')).toBeVisible();
    await page.getByText('Kaldır', { exact: true }).filter({ visible: true }).last().click();
    await expect(page).toHaveURL(/\/my-verses$/);
    await expect(shown('İlk Bölümünü Ekle')).toBeVisible();

    // A ready passage saved by an older version stays out of the own ones
    await page.evaluate(() => {
        const entry = { surah: 2, from: 285, to: 286, addedAt: 1, changedAt: 1 };
        (globalThis as any).localStorage.setItem('myVerses.v1', JSON.stringify({ '2_285_286': entry }));
    });
    await page.reload();
    await expect(shown('Aşr-ı Şerifler')).toBeVisible();
    await expect(shown('İlk Bölümünü Ekle')).toBeVisible();
    await expect(page.getByText('Âmenerrasûlü', { exact: true }).filter({ visible: true })).toHaveCount(1);

    // A few verses from a verse's own menu while reading
    await page.goto('/surah/112');
    await expect(translation.first()).toBeAttached();
    await page.getByLabel('Diğer İşlemler').filter({ visible: true }).first().click();
    await shown('Ezberlerime Ekle').click();
    await page.getByLabel('Bitiş', { exact: true }).fill('3');
    await expect(shown('İhlas 1-3')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('from-verse.png') });
    await shown('Kaydet').click();
    await page.goto('/my-verses');
    await expect(shown('İhlas 1-3')).toBeAttached();
    expect(errors).toEqual([]);
});
