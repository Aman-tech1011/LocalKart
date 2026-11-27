const { test, expect } = require('@playwright/test');
const { login } = require('./helpers.cjs');

test('a signed-in seller publishes a listing that is persisted and searchable', async ({ page }) => {
  const title = `E2E Published Book ${Date.now()}`;

  await login(page);
  await page.goto('/sell');
  await page.locator('input[name="title"]').fill(title);
  await page.locator('select[name="category"]').selectOption('Books');
  await page.locator('input[name="price"]').fill('725');
  await page.locator('textarea[name="description"]').fill('A listing created by the end-to-end test.');
  await page.locator('input[name="location"]').fill('Test Library');
  await page.getByRole('button', { name: 'Publish Listing' }).click();

  await expect(page.getByRole('status')).toContainText('Your item is live in the campus marketplace.');

  const response = await page.request.get(`/api/products?search=${encodeURIComponent(title)}`);
  expect(response.status()).toBe(200);
  const listings = await response.json();
  const persistedListing = listings.find((listing) => listing.title === title);

  expect(persistedListing).toMatchObject({
    title,
    category: 'Books',
    price: 725,
    status: 'active',
    location: 'Test Library',
  });
  expect(persistedListing.seller.name).toBe('LocalKart E2E Seller');
});
