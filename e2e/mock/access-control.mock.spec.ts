import { test, expect } from '@playwright/test';
import { installMockApi } from '../support/mock-api';
import { makeUser, registerBaselineEndpoints, seedSession } from '../support/session';

/**
 * Control de acceso por rol (guards del router). Tipo: SIMULADO (API mockeada).
 * No valida que el backend real rechace peticiones; esa cobertura está pendiente.
 */

test.use({ locale: 'es-CL' });

const PRIVATE_ROUTES = [
  '/client/tabs/home',
  '/client/categories',
  '/client/settings',
  '/provider/tabs/home',
  '/provider/tabs/my-services',
  '/payment',
  '/notifications',
];

const PUBLIC_ROUTES = ['/auth/login', '/auth/register-client', '/auth/register-provider', '/terms', '/privacy', '/faq', '/registro-proveedores', '/guest/categories'];

test.describe('@mock Invitado (sin sesión)', () => {
  for (const route of PRIVATE_ROUTES) {
    test(`redirige a login: ${route}`, async ({ page }) => {
      const api = await installMockApi(page);
      // La SPA sondea /users/me al arrancar para restaurar sesión por cookie HttpOnly;
      // sin cookie válida el backend responde 401 y el invitado debe quedar en login.
      api.on('GET', '/users/me', { status: 401, json: { detail: 'Not authenticated' } });
      await page.goto(route);
      await expect(page).toHaveURL(/\/auth\/login/);
      await expect(page.getByText('Cliente E2E')).toHaveCount(0);
    });
  }

  test('cookie de sesión válida restaura la sesión (bootstrap por /users/me)', async ({ page }) => {
    const user = makeUser('CLIENT');
    const api = await installMockApi(page);
    registerBaselineEndpoints(api, user);
    await page.goto('/client/tabs/home');
    await expect.poll(() => api.callsTo('GET', '/users/me').length).toBeGreaterThan(0);
    await expect(page).toHaveURL(/\/client\//);
  });

  for (const route of PUBLIC_ROUTES) {
    test(`ruta pública accesible: ${route}`, async ({ page }) => {
      await installMockApi(page);
      await page.goto(route);
      await expect(page).toHaveURL(new RegExp(route.replace(/\//g, '\\/')));
      await expect(page.locator('app-root')).toBeVisible();
    });
  }

  test('ruta inexistente redirige a login', async ({ page }) => {
    await installMockApi(page);
    await page.goto('/ruta-que-no-existe');
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test('raíz redirige a login', async ({ page }) => {
    await installMockApi(page);
    await page.goto('/');
    await expect(page).toHaveURL(/\/auth\/login/);
  });
});

test.describe('@mock Cliente: aislamiento de rol', () => {
  test('puede ver su home', async ({ page }) => {
    const user = makeUser('CLIENT');
    const api = await installMockApi(page);
    registerBaselineEndpoints(api, user);
    await seedSession(page, user);
    await page.goto('/client/tabs/home');
    await expect(page).toHaveURL(/\/client\/tabs\/home/);
  });

  for (const route of ['/provider/tabs/home', '/provider/tabs/my-services', '/provider/add-service']) {
    test(`no accede a rutas de proveedor: ${route}`, async ({ page }) => {
      const user = makeUser('CLIENT');
      const api = await installMockApi(page);
      registerBaselineEndpoints(api, user);
      await seedSession(page, user);
      await page.goto(route);
      await expect(page).not.toHaveURL(/\/provider\//);
    });
  }

  test('usuario autenticado es redirigido fuera de /auth/login', async ({ page }) => {
    const user = makeUser('CLIENT');
    const api = await installMockApi(page);
    registerBaselineEndpoints(api, user);
    await seedSession(page, user);
    await page.goto('/auth/login');
    await expect(page).toHaveURL(/\/client\/tabs/);
  });
});

test.describe('@mock Proveedor: aislamiento y verificación de identidad', () => {
  test('no accede a rutas de cliente', async ({ page }) => {
    const user = makeUser('PROVIDER');
    const api = await installMockApi(page);
    registerBaselineEndpoints(api, user);
    await seedSession(page, user);
    await page.goto('/client/tabs/home');
    await expect(page).not.toHaveURL(/\/client\//);
  });

  test('usuario autenticado es redirigido a /provider/tabs desde /auth/login', async ({ page }) => {
    const user = makeUser('PROVIDER');
    const api = await installMockApi(page);
    registerBaselineEndpoints(api, user);
    await seedSession(page, user);
    await page.goto('/auth/login');
    await expect(page).toHaveURL(/\/provider\/tabs/);
  });

  for (const status of ['pending', 'rejected'] as const) {
    test(`identidad ${status}: my-services redirige a verify-identity`, async ({ page }) => {
      const user = makeUser('PROVIDER', { validation: status });
      const api = await installMockApi(page);
      registerBaselineEndpoints(api, user);
      await seedSession(page, user);
      await page.goto('/provider/tabs/my-services');
      await expect(page).toHaveURL(/\/auth\/verify-identity/);
    });
  }

  test('identidad approved: my-services accesible', async ({ page }) => {
    const user = makeUser('PROVIDER', { validation: 'approved' });
    const api = await installMockApi(page);
    registerBaselineEndpoints(api, user);
    api.on('GET', /^\/providers\/me\/services/, { json: [] });
    await seedSession(page, user);
    await page.goto('/provider/tabs/my-services');
    await expect(page).toHaveURL(/\/provider\/tabs\/my-services/);
  });

  test('add-service exige identidad validada', async ({ page }) => {
    const user = makeUser('PROVIDER', { validation: 'pending' });
    const api = await installMockApi(page);
    registerBaselineEndpoints(api, user);
    await seedSession(page, user);
    await page.goto('/provider/add-service');
    await expect(page).toHaveURL(/\/auth\/verify-identity/);
  });
});
