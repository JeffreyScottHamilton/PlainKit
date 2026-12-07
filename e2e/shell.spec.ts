import { NAV_ITEMS } from '../src/registry/nav';
import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

const NAMES = NAV_ITEMS.map((i) => i.label);

const tinyPng = () => PNG.sync.write(new PNG({ width: 4, height: 4 }));

function sidebarLinks(page: Page) {
  return page.getByRole('navigation', { name: 'Tools' }).getByRole('link');
}

test('sidebar lists every task by file type, in NAV order', async ({ page }) => {
  await page.goto('/');
  await expect(sidebarLinks(page)).toHaveCount(NAV_ITEMS.length);
  await expect(sidebarLinks(page)).toHaveText(NAMES);
});

test('clicking a tool updates URL and breadcrumb; back returns home', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Tools' }).getByRole('link', { name: 'Compress PDF', exact: true }).click();
  await expect(page).toHaveURL(/\/tools\/compress\?view=pdf$/);
  await expect(page.getByRole('radio', { name: 'PDF', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(sidebarLinks(page).filter({ hasText: 'Compress PDF' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Compress files');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Workspace' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'What are we working on?' })).toBeVisible();
});

test('search "shrinkray" leaves only the Compress tasks', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('searchbox', { name: 'Find a tool' }).fill('shrinkray');
  await expect(sidebarLinks(page)).toHaveCount(3);
  await expect(sidebarLinks(page)).toHaveText(['Compress PDF', 'Compress image', 'Compress video or audio']);
});

test('Ctrl+K opens command search; Enter on "pdf" navigates to /tools/pdf', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Search tools' });
  await expect(dialog).toBeVisible();
  await page.getByRole('combobox', { name: 'Search tools' }).fill('pdf');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/tools\/pdf$/);
  await expect(dialog).toBeHidden();
});

test('theme switch sets data-theme and survives reload', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Theme').selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByLabel('Theme')).toHaveValue('light');
});

test('mobile drawer: every tool link, Escape closes, focus returns to the button', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/');
  const opener = page.getByRole('button', { name: 'Open tools menu' });
  await opener.click();
  const drawer = page.getByRole('dialog', { name: 'Tools menu' });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('navigation', { name: 'Tools' }).getByRole('link')).toHaveCount(NAV_ITEMS.length);
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(opener).toBeFocused();
});

test('adding a PNG shows it in the tray; Use in... lists Compress but not PDF', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({ name: 'tiny.png', mimeType: 'image/png', buffer: tinyPng() });
  const tray = page.getByRole('region', { name: 'This session' });
  await expect(tray.getByTitle('tiny.png', { exact: true })).toBeVisible();
  await tray.getByRole('button', { name: /Use in/ }).click();
  await expect(page.getByRole('menuitem', { name: 'Compress' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'PDF', exact: true })).toHaveCount(0);
});

test('Clear session empties the tray', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({ name: 'tiny.png', mimeType: 'image/png', buffer: tinyPng() });
  const tray = page.getByRole('region', { name: 'This session' });
  await expect(tray.getByTitle('tiny.png', { exact: true })).toBeVisible();
  await tray.getByRole('button', { name: 'Clear session' }).click();
  await expect(page.getByText('No files yet.')).toBeVisible();
  await expect(tray.getByTitle('tiny.png', { exact: true })).toHaveCount(0);
});

test('no horizontal page scroll at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of ['/', '/tools/compress', '/settings']) {
    await page.goto(path);
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(fits, path).toBe(true);
  }
});

test('sidebar entries open the matching tab, and switching tabs moves the highlight', async ({ page }) => {
  await page.goto('/tools/compress?view=image');
  await expect(page.getByRole('radio', { name: 'Images', exact: true })).toHaveAttribute('aria-checked', 'true');
  await sidebarLinks(page).filter({ hasText: 'Compress video or audio' }).click();
  await expect(page.getByRole('radio', { name: 'Audio & video', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: 'PDF', exact: true }).click();
  await expect(page).toHaveURL(/view=pdf$/);
  await expect(page.locator('.shell__side .side__link[aria-current="page"]')).toHaveText('Compress PDF');
  await sidebarLinks(page).filter({ hasText: 'Scan a QR code' }).click();
  await expect(page.getByRole('radiogroup', { name: 'Mode' }).getByRole('radio', { name: 'Scan' })).toHaveAttribute('aria-checked', 'true');
});

test('dropping a file on home narrows the sidebar to its tasks; Show all restores', async ({ page }) => {
  await page.goto('/');
  await page.locator('.pk-drop input[type=file]').setInputFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
  await expect(page.locator('.shell__side .side__filter')).toContainText('report.pdf');
  await expect(sidebarLinks(page).filter({ hasText: 'Compress PDF' })).toHaveCount(1);
  await expect(sidebarLinks(page).filter({ hasText: 'Compress image' })).toHaveCount(0);
  await expect(sidebarLinks(page).filter({ hasText: 'Trim audio' })).toHaveCount(0);
  await expect(sidebarLinks(page).filter({ hasText: 'Zip & unzip' })).toHaveCount(1);
  await page.locator('.shell__side .side__filter').getByRole('button', { name: 'Show all' }).click();
  await expect(sidebarLinks(page)).toHaveCount(NAV_ITEMS.length);
});

test('sidebar search keeps the task that matches by name', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('searchbox', { name: 'Find a tool' }).fill('pdf');
  await expect(sidebarLinks(page).filter({ hasText: 'Compress PDF' })).toHaveCount(1);
  await expect(sidebarLinks(page).filter({ hasText: 'Compress image' })).toHaveCount(0);
});
