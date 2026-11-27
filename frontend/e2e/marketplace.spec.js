const { test, expect } = require('@playwright/test');

test('searching and opening a campus listing shows its details', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Campus marketplace' })).toBeVisible();

  await page.getByRole('searchbox', { name: 'Search items' }).fill('E2E Marketplace Book');
  await page.getByRole('button', { name: 'Find items' }).click();

  await expect(page).toHaveURL(/search=E2E\+Marketplace\+Book/);
  await page.getByRole('link', { name: 'View E2E Marketplace Book' }).click();

  await expect(page.getByRole('heading', { name: 'E2E Marketplace Book', level: 1 })).toBeVisible();
  await expect(page.getByText('A seeded book listing for browser validation.')).toBeVisible();
  await expect(page.getByText('LocalKart E2E Campus')).toBeVisible();
});
