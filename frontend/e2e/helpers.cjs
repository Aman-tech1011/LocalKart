const { expect } = require('@playwright/test');

const TEST_EMAIL = 'e2e-seller@localkart.invalid';
const TEST_PASSWORD = 'TestPass123@';

async function login(page) {
  await page.goto('/login');
  await page.locator('#neonEmail').fill(TEST_EMAIL);
  await page.locator('#neonPassword').fill(TEST_PASSWORD);
  await page.locator('button.submit-btn[type="submit"]').click();
  await expect(page).toHaveURL('/');
}

module.exports = { login, TEST_EMAIL, TEST_PASSWORD };
