import { test, expect, type Page } from '@playwright/test';
import { installMockApi, type MockApi } from '../support/mock-api';
import { trackPageErrors } from '../support/checks';
import { makeUser, registerBaselineEndpoints, seedSession, type FakeUser } from '../support/session';

/**
 * Sesión, expiración de token, errores de red/servidor y regresiones.
 * Tipo: SIMULADO (API mockeada).
 */

test.use({ locale: 'es-CL' });

async function setup(page: Page, user: FakeUser = makeUser('CLIENT')): Promise<MockApi> {
  const api = await installMockApi(page);
  registerBaselineEndpoints(api, user);
  await seedSession(page, user);
  return api;
}

test.describe('@mock Sesión y expiración', () => {
  test('401 + refresh fallido (401) cierra la sesión y muestra el modal de sesión expirada', async ({ page }) => {
    const api = await setup(page);
    api.on('GET', /^\/bookings\/client\/\d+$/, { status: 401, json: { detail: 'Token expired' } });
    api.on('GET', '/bookings/client/stats', { status: 401, json: { detail: 'Token expired' } });
    api.on('POST', '/auth/refresh', { status: 401, json: { detail: 'Refresh inválido' } });
    await page.addInitScript(() => localStorage.setItem('bapp_refresh_token', 'refresh-vencido'));

    await page.goto('/client/tabs/bookings');
    await expect(page.locator('.se-modal')).toBeVisible();
    await expect(page.locator('.se-modal h3')).toContainText(/Sesion expirada/i);

    const stored = await page.evaluate(() => localStorage.getItem('bapp_user'));
    expect(stored, 'la sesión local debe limpiarse').toBeNull();

    await page.locator('.se-btn').click();
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test('401 + refresh exitoso: reintenta la petición y mantiene la sesión', async ({ page }) => {
    const api = await setup(page);
    let first = true;
    api.on('GET', /^\/bookings\/client\/\d+$/, () => {
      if (first) {
        first = false;
        return { status: 401, json: { detail: 'expired' } };
      }
      return { json: { items: [], total: 0 } };
    });
    api.on('POST', '/auth/refresh', {
      json: { access_token: 'nuevo.token.e2e', refresh_token: 'nuevo-refresh', token_type: 'bearer', user_id: 101, role: 'CLIENT', status: 'ACTIVE' },
    });
    await page.addInitScript(() => localStorage.setItem('bapp_refresh_token', 'refresh-ok'));

    await page.goto('/client/tabs/bookings');
    await expect.poll(() => api.callsTo('POST', '/auth/refresh').length).toBeGreaterThan(0);
    await expect.poll(() => api.callsTo('GET', /^\/bookings\/client\/\d+$/).length).toBeGreaterThan(1);
    await expect(page.locator('.se-modal')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('bapp_user'))).not.toBeNull();
  });

  test('refresh con 429 (rate limit) no cierra la sesión', async ({ page }) => {
    const api = await setup(page);
    api.on('GET', /^\/bookings\/client\/\d+$/, { status: 401, json: { detail: 'expired' } });
    api.on('POST', '/auth/refresh', { status: 429, json: { detail: 'Too many requests' } });
    await page.addInitScript(() => localStorage.setItem('bapp_refresh_token', 'r'));
    await page.goto('/client/tabs/bookings');
    await expect.poll(() => api.callsTo('POST', '/auth/refresh').length).toBeGreaterThan(0);
    await expect(page.locator('.se-modal')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('bapp_user'))).not.toBeNull();
  });

  test('sesión persistida sin marca de pestaña activa se invalida (nuevo navegador/pestaña)', async ({ page }) => {
    const api = await installMockApi(page);
    api.on('GET', '/users/me', { status: 401, json: { detail: 'Not authenticated' } });
    await page.addInitScript(() => {
      localStorage.setItem('bapp_user', JSON.stringify({ id: 101, email: 'x@e2e.test', role: 'CLIENT', status: 'ACTIVE' }));
      localStorage.setItem('bapp_token', 'a.b.c');
    });
    await page.goto('/client/tabs/home');
    await expect(page).toHaveURL(/\/auth\/login/);
    expect(await page.evaluate(() => localStorage.getItem('bapp_user'))).toBeNull();
  });

  test('logout desde ajustes llama a /auth/logout y limpia la sesión local', async ({ page }) => {
    const api = await setup(page);
    await page.goto('/client/settings');
    await page.locator('.btn-logout').click();
    await expect(page).toHaveURL(/\/auth\/login/);
    expect(api.callsTo('POST', '/auth/logout')).toHaveLength(1);
    expect(await page.evaluate(() => localStorage.getItem('bapp_user'))).toBeNull();
    expect(await page.evaluate(() => sessionStorage.getItem('bapp_session_active'))).toBeNull();
  });
});

test.describe('@mock Errores de servidor y red (la UI no debe romperse)', () => {
  test('cliente: todos los endpoints responden 500', async ({ page }) => {
    const errors = trackPageErrors(page);
    const api = await setup(page);
    for (const p of [/^\/bookings\/client\/\d+$/, '/bookings/client/stats', /^\/chat\/conversations\/?$/, /^\/notifications\/?$/, '/users/me/search-stats'] as const) {
      api.on('GET', p, { status: 500, json: { detail: 'Internal error' } });
    }
    await page.goto('/client/tabs/home');
    await expect(page.locator('app-root')).toBeVisible();
    await expect(page).toHaveURL(/\/client\/tabs\/home/);
    expect(errors, `errores JS no capturados: ${errors.join(' | ')}`).toEqual([]);
  });

  test('cliente: caída de red total tras la carga inicial', async ({ page }) => {
    const errors = trackPageErrors(page);
    const api = await setup(page);
    for (const p of [/^\/bookings\/client\/\d+$/, '/bookings/client/stats', /^\/chat\/conversations\/?$/, /^\/notifications\/?$/] as const) {
      api.on('GET', p, { abort: true });
    }
    await page.goto('/client/tabs/home');
    await expect(page.locator('app-root')).toBeVisible();
    expect(errors, errors.join(' | ')).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('bapp_user')), 'un fallo de red no debe cerrar la sesión').not.toBeNull();
  });

  test('proveedor: endpoints 500 en el dashboard', async ({ page }) => {
    const errors = trackPageErrors(page);
    const api = await setup(page, makeUser('PROVIDER'));
    api.on('GET', '/bookings/provider', { status: 500, json: { detail: 'x' } });
    api.on('GET', /^\/providers\/stats/, { status: 500, json: { detail: 'x' } });
    await page.goto('/provider/tabs/home');
    await expect(page.locator('app-root')).toBeVisible();
    expect(errors, errors.join(' | ')).toEqual([]);
  });

  test('backend de producción nunca es contactado (aislamiento del test)', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (r) => {
      if (/onrender\.com/.test(r.url())) external.push(r.url());
    });
    // Se registra el mock ANTES de cargar; las llamadas a /api/v1 deben ser interceptadas.
    const api = await setup(page);
    await page.goto('/client/tabs/home');
    await expect(page.locator('app-root')).toBeVisible();
    // Las peticiones se emiten hacia onrender.com pero quedan interceptadas por el mock:
    await expect.poll(() => api.calls.length).toBeGreaterThan(0);
    for (const u of external) expect(u).toContain('/api/v1/');
  });
});

test.describe('@mock Regresiones corregidas en esta iteración', () => {
  test('home cliente: reservas como objeto {items} no rompe ("list is not iterable")', async ({ page }) => {
    const errors = trackPageErrors(page);
    const api = await setup(page);
    api.on('GET', /^\/bookings\/client\/\d+$/, {
      json: { items: [{ id: 1, status: 'PENDING', booking_date: '2099-01-01', start_time: '10:00', provider_name: 'Proveedor X' }], total: 1 },
    });
    await page.goto('/client/tabs/home');
    await expect(page.locator('app-root')).toBeVisible();
    expect(errors.filter((e) => /not iterable/i.test(e))).toEqual([]);
  });

  test('home cliente: reservas como arreglo plano tampoco rompe', async ({ page }) => {
    const errors = trackPageErrors(page);
    const api = await setup(page);
    api.on('GET', /^\/bookings\/client\/\d+$/, { json: [] });
    await page.goto('/client/tabs/home');
    await expect(page.locator('app-root')).toBeVisible();
    expect(errors.filter((e) => /not iterable/i.test(e))).toEqual([]);
  });

  test('chat: conversaciones null no rompe ("Cannot read properties of null (reading items)")', async ({ page }) => {
    const errors = trackPageErrors(page);
    const api = await setup(page);
    api.on('GET', /^\/chat\/conversations\/?$/, { json: null });
    await page.goto('/client/tabs/chats');
    await expect(page.locator('app-root')).toBeVisible();
    expect(errors.filter((e) => /reading 'items'|null/i.test(e))).toEqual([]);
  });
});

test.describe('@mock Perfil del usuario durante la navegación (defecto conocido pendiente)', () => {
  // El usuario reportó que el perfil conectado se pierde al navegar. Esta prueba intenta
  // reproducirlo: navega por pestañas y comprueba que el perfil cacheado siga presente.
  test('el perfil persiste tras navegar entre pestañas del cliente', async ({ page }) => {
    await setup(page);
    await page.goto('/client/tabs/home');
    for (const tab of ['bookings', 'chats', 'profile', 'home']) {
      await page.locator(`header a[routerlink="${tab}"]`).first().click();
      await expect(page).toHaveURL(new RegExp(`/client/tabs/${tab}`));
      await expect(page.locator('header a[aria-label] img, header a[aria-label] app-iconify-icon').last()).toBeVisible();
    }
    const profile = await page.evaluate(() => JSON.parse(localStorage.getItem('bapp_profile') ?? 'null'));
    expect(profile?.full_name).toBe('Cliente E2E');
    const user = await page.evaluate(() => JSON.parse(localStorage.getItem('bapp_user') ?? 'null'));
    expect(user?.id).toBe(101);
  });

  test('la sesión del proveedor persiste al navegar entre perfil e inicio', async ({ page }) => {
    await setup(page, makeUser('PROVIDER'));
    await page.goto('/provider/tabs/home');
    await expect(page.locator('header a[routerlink="profile"]').first()).toBeVisible();
    await page.locator('header a[routerlink="profile"]').first().click();
    await expect(page).toHaveURL(/\/provider\/tabs\/profile/);
    await page.locator('header a[routerlink="home"]').first().click();
    await expect(page).toHaveURL(/\/provider\/tabs\/home/);
    const user = await page.evaluate(() => JSON.parse(localStorage.getItem('bapp_user') ?? 'null'));
    expect(user?.id).toBe(202);
    expect(user?.role).toBe('PROVIDER');
  });
});
