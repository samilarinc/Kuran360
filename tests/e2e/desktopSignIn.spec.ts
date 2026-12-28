import { test, expect } from '@playwright/test';
import tr from '../../src/locales/tr.json';

const { title, doneTitle, expired } = tr.desktopSignIn;
const button = tr.profileScreen.signInWithGoogle;

test.use({ locale: 'tr-TR' });

test('the desktop app opens a sign-in page that knows where to answer', async ({ page }) => {
    await page.goto(`/masaustu-giris#port=40123&state=${'ab'.repeat(32)}`);
    await expect(page.getByText(title)).toBeVisible();
    await expect(page.getByRole('button', { name: button })).toBeVisible();
    // A browser new to the site reloads it once
    await page.reload();
    await expect(page.getByRole('button', { name: button })).toBeVisible();
});

test('the page says when the sign-in is done or was not started by the app', async ({ page }) => {
    await page.goto('/masaustu-giris#tamam');
    await expect(page.getByText(doneTitle)).toBeVisible();
    await page.goto('about:blank');
    await page.goto('/masaustu-giris');
    await expect(page.getByText(expired)).toBeVisible();
    await expect(page.getByRole('button', { name: button })).toHaveCount(0);
});
