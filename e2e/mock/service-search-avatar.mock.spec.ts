import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_AVATAR_URL } from '../../src/app/core/constants/default-avatar';
import { installMockApi } from '../support/mock-api';
import { makeUser, registerBaselineEndpoints, seedSession } from '../support/session';

test.use({ locale: 'es-CL', serviceWorkers: 'block' });

const realAvatar = 'https://avatars.example.test/real.png';
const brokenAvatar = 'https://avatars.example.test/broken.png';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');

const providers = [null, '', realAvatar, brokenAvatar, '  ', '', undefined].map((avatar, index) => ({
  id: index + 1,
  provider_id: 501 + index,
  service_id: 42,
  business_name: `Proveedor ${index + 1}`,
  avatar,
  distance_km: index + 1,
  is_available: true,
}));

async function setup(page: Page, options: { client?: boolean; defaultFails?: boolean } = {}): Promise<void> {
  const api = await installMockApi(page);
  if (options.client) {
    const user = makeUser('CLIENT');
    registerBaselineEndpoints(api, user);
    await seedSession(page, user);
  } else {
    api.on('GET', '/users/me', { status: 401, json: { detail: 'Not authenticated' } });
    api.on('GET', /^\/categories\//, { json: [] });
  }
  api.on('GET', '/providers/text-search', { json: providers });
  await page.route(DEFAULT_AVATAR_URL, route => options.defaultFails
    ? route.abort('failed')
    : route.fulfill({ contentType: 'image/png', body: png }));
  await page.route(realAvatar, route => route.fulfill({ contentType: 'image/png', body: png }));
  await page.route(brokenAvatar, route => route.abort('failed'));

  await page.goto(options.client ? '/client/tabs/service-search?e2e=1' : '/guest/service-search');
  await page.locator('app-service-search input[type="search"]').fill('Proveedor');
  await expect(page.locator('.pro-card-floating:not(.pro-card-floating--skeleton)')).toHaveCount(providers.length);
}

function card(page: Page, number: number) {
  return page.locator('.pro-card-floating').filter({ has: page.getByRole('heading', { name: `Proveedor ${number}`, exact: true }) });
}

test.describe('@mock Avatares en resultados de búsqueda', () => {
  for (const [width, avatarSize] of [[375, 44], [768, 56], [1280, 56]]) {
    test(`null, vacío, imagen real y error conservan tamaño y navegación (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await setup(page);

      for (const [number, expectedSrc] of [[1, DEFAULT_AVATAR_URL], [2, DEFAULT_AVATAR_URL], [3, realAvatar], [4, DEFAULT_AVATAR_URL], [5, DEFAULT_AVATAR_URL], [7, DEFAULT_AVATAR_URL]] as const) {
        const current = card(page, number);
        const image = current.locator('img.card-img');
        await image.scrollIntoViewIfNeeded();
        await expect(image).toHaveAttribute('src', expectedSrc);
        await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
        await expect(current.locator('.card-img--fallback')).toBeHidden();
        if (number === 4) {
          await expect(image).toHaveAttribute('data-fallback-applied', 'true');
        } else {
          await expect(image).not.toHaveAttribute('data-fallback-applied', 'true');
        }
        const size = await image.boundingBox();
        expect(size?.width).toBe(avatarSize);
        expect(size?.height).toBe(avatarSize);
        await expect(current.locator('.online-dot')).toHaveCount(number === 3 || number === 4 ? 1 : 0);
      }

      await expect(card(page, 1)).toHaveAttribute('href', '/guest/provider-info/501');
      await card(page, 1).click();
      await expect(page).toHaveURL(/\/guest\/provider-info\/501$/);
    });
  }

  test('si falla Cloudinary se muestra el icono sin reintentos infinitos', async ({ page }) => {
    await setup(page, { defaultFails: true });
    for (const number of [1, 4]) {
      const current = card(page, number);
      const image = current.locator('img.card-img');
      await current.scrollIntoViewIfNeeded();
      await expect(image).toBeHidden();
      await expect(current.locator('.card-img--fallback')).toBeVisible();
      await expect(image).toHaveAttribute('data-fallback-applied', 'true');
    }
  });

  test('cliente sin plan conserva tarjetas desbloqueadas y bloqueo premium', async ({ page }) => {
    await setup(page, { client: true });
    await expect(card(page, 1)).toHaveAttribute('href', '/client/provider-info/501');
    await expect(card(page, 5)).not.toHaveClass(/pro-card-floating--locked/);
    await expect(card(page, 6)).toHaveClass(/pro-card-floating--locked/);
    await expect(card(page, 6)).not.toHaveAttribute('href', /provider-info/);
    await expect(card(page, 6).locator('.provider-locked-overlay')).toBeVisible();
    await card(page, 6).click({ position: { x: 10, y: 10 } });
    await expect(page).toHaveURL(/\/client\/tabs\/service-search\?e2e=1$/);
    await card(page, 1).click();
    await expect(page).toHaveURL(/\/client\/provider-info\/501$/);
  });

  test('el botón de la tarjeta bloqueada conserva la navegación al plan', async ({ page }) => {
    await setup(page, { client: true });
    await card(page, 6).locator('.provider-locked-btn').click();
    await expect(page).toHaveURL(/\/payment$/);
  });
});