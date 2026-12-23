import { test, expect } from '@playwright/test';

const product = {
  _id: '64b64c2f4f1a2b3c4d5e6f70',
  title: 'Engineering Mathematics Notes',
  description: 'Complete handwritten notes for semester exams.',
  category: 'Books',
  condition: 'Good',
  price: 150,
  location: 'Hostel',
  images: [],
  seller: { _id: '64b64c2f4f1a2b3c4d5e6f71', name: 'Aman Kumar', college: 'GLA' },
  status: 'active',
  createdAt: new Date().toISOString(),
};

async function mockApi(page, { user = null } = {}) {
  await page.route('**/api/**', async (route) => {
    const url = route.request().url();
    const json = (body, status = 200) => route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
    if (url.includes('/api/auth/me')) {
      return user ? json({ user }) : json({ message: 'Please sign in.' }, 401);
    }
    if (url.includes('/similar')) return json([]);
    if (url.includes('/api/products/')) return json(product);
    if (url.includes('/api/products')) return json([product]);
    if (url.includes('/api/notifications')) return json({ notifications: [], unreadCount: 0 });
    if (url.includes('/api/users/me/saved')) return json({ savedIds: [] });
    return json({});
  });
}

test('home page shows listings and the navbar', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Buy' }).first()).toBeVisible();
  await expect(page.getByText('Engineering Mathematics Notes').first()).toBeVisible();
});

test('product page opens from a card', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await page.getByRole('link', { name: /Engineering Mathematics Notes/ }).first().click();
  await expect(page).toHaveURL(/\/product\//);
  await expect(page.getByText('₹150').first()).toBeVisible();
});

test('sign-in page: email starts empty and the eye toggles the password', async ({ page }) => {
  await mockApi(page);
  await page.goto('/login');
  const email = page.getByPlaceholder('Email');
  await expect(email).toHaveValue('');
  const password = page.getByPlaceholder('Password');
  await password.fill('secret-pass-1');
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Hide password' }).click();
  await expect(password).toHaveAttribute('type', 'password');
});

test('buy page search sends the query to the API', async ({ page }) => {
  await mockApi(page, {
    user: { id: '64b64c2f4f1a2b3c4d5e6f71', name: 'Aman Kumar', email: 'aman@localkart.test', college: 'GLA', role: 'student' },
  });
  const searches = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/products?')) searches.push(request.url());
  });
  await page.goto('/buy');
  await page.getByPlaceholder(/search/i).first().fill('mathematics');
  await page.keyboard.press('Enter');
  await expect.poll(() => searches.some((url) => url.includes('search=mathematics'))).toBe(true);
});
