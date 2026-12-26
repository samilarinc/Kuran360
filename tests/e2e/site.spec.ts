import { expect, Page, test } from '@playwright/test';

/** Fails the test on uncaught errors in the page. */
const watchErrors = (page: Page) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    return errors;
};

test('main menu loads', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/');
    for (const item of ['Sureler', 'Namaz Vakitleri', 'Hicri Takvim', 'Meal ve Tefsir']) {
        await expect(page.getByText(item, { exact: true }).first()).toBeVisible();
    }
    expect(errors).toEqual([]);
});

test('submenus open from the main menu and by their link', async ({ page }, testInfo) => {
    const errors = watchErrors(page);
    const menus = {
        'Meal ve Tefsir': ['reading', 'Tefsir'],
        'Ezber ve Hatim': ['memorizing', 'Kaydedilenler'],
        Camiler: ['mosques', 'Şadırvan Bul'],
        'Kaza ve Zekât': ['dues', 'Kaza Takibi'],
        'Siyer, Videolar ve Hutbe': ['learn', 'Cuma Hutbesi'],
    };
    await page.goto('/');
    await expect(page.getByText('Sureler', { exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('menu.png'), fullPage: true });
    for (const [title, [id, tool]] of Object.entries(menus)) {
        await page.getByText(title, { exact: true }).filter({ visible: true }).first().click();
        await expect(page).toHaveURL(new RegExp(`/menu/${id}$`));
        await expect(page.getByText(tool, { exact: true }).filter({ visible: true }).first()).toBeVisible();
        await page.screenshot({ path: testInfo.outputPath(`${id}.png`) });
        await page.goBack();
        await expect(page).toHaveURL(/\/$/);
    }
    await page.goto('/menu/mosques');
    await expect(page).toHaveTitle('Camiler | Kuran360');
    await page.goto('/menu/nothing');
    await expect(page.getByText('Sureler', { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
});

test('right click offers the element\'s own action and still copies the link', async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'There is no right click on a phone');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const errors = watchErrors(page);
    const shown = (text: string) => page.getByText(text, { exact: true }).filter({ visible: true });
    await page.goto('/');

    await shown('Zikirmatik').click({ button: 'right' });
    await page.screenshot({ path: testInfo.outputPath('tile.png') });
    await shown('Bağlantıyı kopyala').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/zikirmatik$/);
    await shown('Zikirmatik').click({ button: 'right' });
    await shown('Kısayollara ekle').click();
    await expect(shown('Kısayollarım')).toBeVisible();
    await expect(shown('Zikirmatik')).toHaveCount(2);
    await shown('Zikirmatik').first().click({ button: 'right' });
    await shown('Kısayollardan çıkar').click();
    await expect(shown('Zikirmatik')).toHaveCount(1);

    // A submenu is no tool of its own, only a link; the sermon asks first, so it has no link
    await shown('Camiler').click({ button: 'right' });
    await expect(shown('Yeni sekmede aç')).toBeVisible();
    await expect(shown('Kısayollara ekle')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.goto('/menu/learn');
    await shown('Cuma Hutbesi').click({ button: 'right' });
    await expect(shown('Kısayollara ekle')).toBeVisible();
    await expect(shown('Bağlantıyı kopyala')).toHaveCount(0);
    await page.keyboard.press('Escape');

    await page.goto('/');
    await shown('Siyerden Bir Kesit').click({ button: 'right' });
    await page.screenshot({ path: testInfo.outputPath('card.png') });
    await expect(shown('Bağlantıyı kopyala')).toBeVisible();
    await shown('Ana menüden gizle').click();
    await expect(shown('Siyerden Bir Kesit')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('the daily Seerah card can be hidden and brought back', async ({ page }, testInfo) => {
    const errors = watchErrors(page);
    const card = page.getByText('Siyerden Bir Kesit', { exact: true });
    const openSheet = async () => {
        const button = page.getByLabel('Ana Menüyü Düzenle');
        // On a phone the header buttons are folded into one menu
        if (testInfo.project.name === 'mobile') await page.getByLabel('Görünüm ayarları', { exact: true }).click();
        await button.click();
    };
    await page.goto('/');
    await page.getByLabel('Ana menüden gizle').click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByText('Gizle', { exact: true }).click();
    await expect(card).toHaveCount(0);
    // Settings are saved shortly after the last change
    await page.waitForTimeout(1000);
    await page.reload();
    await expect(page.getByText('Sureler', { exact: true })).toBeVisible();
    await expect(card).toHaveCount(0);

    await openSheet();
    await page.waitForTimeout(500);
    await page.screenshot({ path: testInfo.outputPath('home-sheet.png') });
    await page.getByRole('switch').first().click();
    await page.getByLabel('Kapat', { exact: true }).last().click();
    await expect(card).toHaveCount(1);
    await expect(card).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('home.png') });
    expect(errors).toEqual([]);
});

test('static pages for the stores are served', async ({ page }) => {
    await page.goto('/privacy.html');
    await expect(page).toHaveTitle('Gizlilik Politikası — Kuran360');
    await expect(page.getByText('Profil → Hesabı Sil')).toBeVisible();
    await page.goto('/support.html');
    await expect(page).toHaveTitle('Destek — Kuran360');
    await expect(page.getByRole('link', { name: 'gizlilik politikasına' })).toHaveAttribute('href', '/privacy.html');
});

test('prayer times load from the Diyanet data', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/prayer-times');
    await expect(page.getByText('Ezan Vakitleri')).toBeVisible();
    for (const name of ['İmsak', 'Güneş', 'Öğle', 'İkindi', 'Akşam', 'Yatsı']) {
        await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
    }
    // A time like 06:24 shows once the data has loaded
    await expect(page.getByText(/^\d{2}:\d{2}$/).first()).toBeVisible();
    expect(errors).toEqual([]);
});

test('hijri calendar opens by its link', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/hijri-calendar');
    await expect(page.getByText('Hicri Takvim').first()).toBeVisible();
    await expect(page.getByText(/[0-9٠-٩]{4} هـ/).first()).toBeVisible();
    expect(errors).toEqual([]);
});

test('download the verses, then read and search them', async ({ page }) => {
    test.setTimeout(180_000);
    const errors = watchErrors(page);

    await page.goto('/surahs');
    await page.getByText('Meal Verilerini İndir').click();
    // The page reloads itself once the data is stored
    await expect(page.getByText('İhlas', { exact: false }).first()).toBeVisible({ timeout: 150_000 });

    await page.goto('/surah/112');
    await expect(page).toHaveURL(/\/surah\/112\/verse\/1$/);
    await expect(page.getByText('De ki: “O, Allah’tır, tektir.')).toBeVisible();
    await expect(page.getByText('Doğurmamış ve doğmamıştır.')).toBeVisible();

    await page.goto('/search');
    await page.getByPlaceholder('Aranacak kelime veya cümle...').fill('samed');
    // Search reads all 114 surahs from IndexedDB, which can take a while on a busy machine
    await expect(page.getByText('İhlas - Ayet 2')).toBeVisible({ timeout: 60_000 });

    // The screens that listen offer to download the speech model, also where the browser refuses storage for it
    const listenScreens = async () => {
        await page.goto('/verse-finder');
        await expect(page.getByText(/ilk seferde ses modeli indirilir/)).toBeVisible();
        await expect(page.getByLabel('Dinlemeye başla')).toBeEnabled();
        await page.goto('/memorization');
        await expect(page.getByText('Ezber Kontrolü').first()).toBeVisible();
    };
    await listenScreens();
    await page.addInitScript(() => {
        CacheStorage.prototype.open = () => Promise.reject(new DOMException('refused', 'SecurityError'));
    });
    await listenScreens();

    expect(errors).toEqual([]);
});
