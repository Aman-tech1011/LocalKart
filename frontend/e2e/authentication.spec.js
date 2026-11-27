const { test, expect } = require('@playwright/test');
const { TEST_EMAIL, TEST_PASSWORD } = require('./helpers.cjs');

test('a guest is redirected to login and can sign in after a rejected password', async ({ page }) => {
  await page.goto('/sell');
  await expect(page).toHaveURL(/\/login\?next=%2Fsell/);

  await page.locator('#neonEmail').fill(TEST_EMAIL);
  await page.locator('#neonPassword').fill('IncorrectPassword1@');
  await page.locator('button.submit-btn[type="submit"]').click();
  await expect(page.getByText('Invalid email or password')).toBeVisible();

  await page.locator('#neonPassword').fill(TEST_PASSWORD);
  await page.locator('button.submit-btn[type="submit"]').click();
  await expect(page).toHaveURL(/\/sell$/);
  await expect(page.getByRole('heading', { name: 'Sell your item' })).toBeVisible();
});
