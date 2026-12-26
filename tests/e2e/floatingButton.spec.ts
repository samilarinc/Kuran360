import { expect, test } from '@playwright/test';

const times = Array.from({ length: 365 }, (_, i) => ({
    date_index: i + 1, miladi: `${new Date(2026, 0, i + 1).getDate()} Ocak 2026`, hicri: '1 Recep 1400',
    imsak: '06:00', gunes: '08:00', ogle: '13:00', ikindi: '15:00', aksam: '17:00', yatsi: '19:00',
}));

test('floating button: back to the last-read verse, or the prayer running out until it is prayed', async ({ page }) => {
    const shown = (text: string | RegExp) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
    await page.route(/\/20\d\d_ezan\//, route => route.fulfill({ json: times }));
    await page.addInitScript(() => localStorage.setItem('quran_app_last_read', JSON.stringify([
        { surahNumber: 2, verseNumber: 255, surahName: 'Bakara', verseText: '', timestamp: 2, url: '' },
        { surahNumber: 18, verseNumber: 10, surahName: 'Kehf', verseText: '', timestamp: 1, url: '' },
    ])));
    await page.clock.install({ time: new Date(2026, 11, 26, 16, 20) });

    await page.goto('/');
    const resume = page.getByRole('button', { name: /^Kaldığın yerden devam et: Bakara 255$/ });
    await expect(resume).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('resume.png') });

    await page.clock.fastForward('15:30');
    const prayer = page.getByRole('button', { name: /^İkindi: Vaktin çıkmasına \d+ dakika$/ });
    await expect(prayer).toBeVisible();
    await expect(resume).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath('prayer.png') });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.screenshot({ path: test.info().outputPath('prayer-dark.png') });
    await page.emulateMedia({ colorScheme: 'light' });

    // Closing the question leaves the reminder
    await prayer.click();
    await expect(shown('15:00')).toBeVisible();
    await expect(shown('17:00')).toBeVisible();
    await page.clock.runFor(500);
    await page.screenshot({ path: test.info().outputPath('ask.png') });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.screenshot({ path: test.info().outputPath('ask-dark.png') });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.getByRole('button', { name: 'Kapat', exact: true }).click();
    await expect(prayer).toBeVisible();
    await prayer.click();
    await shown('Kıldım').click();
    await expect(resume).toBeVisible();
    await page.reload();
    await expect(resume).toBeVisible();
    await page.clock.fastForward('01:00');
    await expect(prayer).toHaveCount(0);

    // The last-read places as shortcuts
    await shown('Kısayol ekle').click();
    await shown('Son Okunanlar').click();
    await page.getByLabel('Kehf 10: Kısayollara ekle').first().click();
    await page.getByLabel('Kaldığım Yer: Kısayollara ekle').first().click();
    await page.screenshot({ path: test.info().outputPath('sheet.png') });
    await page.getByLabel('Kapat', { exact: true }).last().click();
    await expect(shown('Kehf 10')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('shortcuts.png') });

    // Both can be turned off from the main menu; on a phone the header's buttons sit behind one
    const customize = page.getByLabel('Ana Menüyü Düzenle').filter({ visible: true }).first();
    const headerMenu = page.getByLabel('Görünüm ayarları').filter({ visible: true }).first();
    await customize.or(headerMenu).first().click();
    if (test.info().project.name === 'mobile') await customize.click();
    await page.getByLabel('Kaldığım Yer Tuşu').click();
    await page.screenshot({ path: test.info().outputPath('settings.png') });
    await page.getByLabel('Kapat', { exact: true }).last().click();
    await expect(resume).toHaveCount(0);

    await shown('Kehf 10').click();
    await expect(page).toHaveURL(/\/surah\/18\/verse\/10$/);
});
