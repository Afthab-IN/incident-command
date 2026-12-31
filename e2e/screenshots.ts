import { expect, test, type Page } from '@playwright/test';

const OUT = 'docs/screenshots';

async function idOf(page: Page, title: string): Promise<string> {
  await page.goto(`/incidents?q=${encodeURIComponent(title)}`);
  const href = await page.locator('a.rowlink').filter({ hasText: title }).first().getAttribute('href');
  return href!.split('/').pop()!;
}

async function shoot(page: Page, name: string) {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

test('capture README screenshots', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const ransomware = await idOf(page, 'Ransomware on the Roanoke file server');

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Command deck.' })).toBeVisible();
  await shoot(page, 'board');

  await page.goto(`/incidents/${ransomware}`);
  await expect(page.getByTestId('timeline')).toBeVisible();
  await shoot(page, 'incident-room');

  await page.goto(`/incidents/${ransomware}?tab=breach`);
  await expect(page.getByTestId('verdict')).toBeVisible();
  await page.getByRole('heading', { name: 'Notification clock' }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, 330));
  await shoot(page, 'breach-assessment');

  await page.goto('/breach');
  await expect(page.getByRole('heading', { name: 'Clocks running' })).toBeVisible();
  await shoot(page, 'breach-clock');
});
