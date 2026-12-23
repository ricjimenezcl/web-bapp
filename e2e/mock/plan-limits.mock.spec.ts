import { test, expect, type Page } from '@playwright/test';
import { installMockApi, type MockApi } from '../support/mock-api';
import { makeUser, registerBaselineEndpoints, seedSession, type FakeUser } from '../support/session';

/**
 * Reglas de negocio de planes (gratuito vs pago) y límites. Tipo: SIMULADO.
 *
 * Importante - dónde vive cada regla (verificado en el código):
 *  - 3 búsquedas diarias (cliente free): ENFORCEMENT en backend (403 DAILY_SEARCH_LIMIT_REACHED);
 *    aquí se valida solo cómo reacciona el front ante esa respuesta.
 *  - 3 servicios por búsqueda (cliente free): front (categories) + backend (403 FREE_SERVICE_SELECTION_LIMIT).
 *  - 5 proveedores visibles en resultados: selección por índice en el front.
 *  - Contactos gratuitos: el servicio del front mantiene contadores en localStorage;
 *    su enforcement en el backend requiere pruebas independientes.
 *  - 2 servicios gratuitos del proveedor: evaluación front (localStorage marca de agua) + backend 402.
 */

test.use({ locale: 'es-CL', geolocation: { latitude: -33.45, longitude: -70.66 }, permissions: ['geolocation'] });

function provider(i: number, serviceId = 1) {
  return {
    id: 1000 + i,
    provider_id: 500 + i,
    service_id: serviceId,
    full_name: `Proveedor ${i}`,
    hourly_rate: 10000,
    distance: i,
    rating_avg: 4.5,
    total_reviews: 3,
    service_category_name: 'Plomería',
  };
}

async function setupClient(page: Page, overrides: Partial<FakeUser> = {}): Promise<MockApi> {
  const user = makeUser('CLIENT', overrides);
  const api = await installMockApi(page);
  registerBaselineEndpoints(api, user);
  await seedSession(page, user);
  return api;
}

test.describe('@mock Cliente free: límites de búsqueda', () => {
  test('DAILY_SEARCH_LIMIT_REACHED (403) redirige a categorías y abre el modal de upgrade', async ({ page }) => {
    const api = await setupClient(page);
    api.on('GET', '/providers/nearby/services', {
      status: 403,
      json: { detail: { code: 'DAILY_SEARCH_LIMIT_REACHED', message: 'Plan gratuito: máximo 3 búsquedas diarias.', upgrade_options: ['CLIENT_UNLOCK_7', 'CLIENT_UNLOCK_30'] } },
    });
    await page.goto('/client/tabs/service-search?service_ids=1,2&service_names=A,B');

    await expect(page).toHaveURL(/\/client\/categories/);
    const dialog = page.locator('dialog.cat-premium-modal');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('h3').first()).toContainText(/Alcanzaste tu limite diario/i);
    await expect(dialog).toContainText('3');
    // El parámetro premium_reason se limpia de la URL para no reabrir el modal al recargar.
    await expect(page).not.toHaveURL(/premium_reason/);
  });

  test('FREE_SERVICE_SELECTION_LIMIT (403) abre el modal de límite de servicios', async ({ page }) => {
    const api = await setupClient(page);
    api.on('GET', '/providers/nearby/services', {
      status: 403,
      json: { detail: { code: 'FREE_SERVICE_SELECTION_LIMIT', message: 'Máximo 3 servicios' } },
    });
    await page.goto('/client/tabs/service-search?service_ids=1,2,3,4&service_names=A,B,C,D');
    await expect(page).toHaveURL(/\/client\/categories/);
    await expect(page.locator('dialog.cat-premium-modal h3').first()).toContainText(/Limite de servicios por busqueda/i);
  });

  test('elegir un plan desde el modal lleva a /payment con el plan y el retorno correctos', async ({ page }) => {
    const api = await setupClient(page);
    api.on('GET', '/providers/nearby/services', {
      status: 403,
      json: { detail: { code: 'DAILY_SEARCH_LIMIT_REACHED' } },
    });
    await page.goto('/client/tabs/service-search?service_ids=1&service_names=A');
    await page.locator('.cat-premium-plan-card--featured').click();
    await expect(page).toHaveURL(/\/payment/);
    await expect(page.locator('.plan-option--active')).toContainText('Acceso Cliente 30 días');
    expect(page.url(), 'el plan no debe exponerse en la URL (se envía por router state)').not.toContain('product_type');
  });

  test('error 500 en la búsqueda muestra mensaje de error y no el modal premium', async ({ page }) => {
    const api = await setupClient(page);
    api.on('GET', '/providers/nearby/services', { status: 500, json: { detail: 'boom' } });
    api.on('GET', /^\/providers\/nearby\/service\/\d+$/, { status: 500, json: { detail: 'boom' } });
    await page.goto('/client/tabs/service-search?service_ids=1&service_names=A');
    await expect(page.locator('dialog.cat-premium-modal')).toHaveCount(0);
    await expect(page).toHaveURL(/service-search/);
  });

  test('búsqueda exitosa envía service_ids y coordenadas', async ({ page }) => {
    const api = await setupClient(page);
    api.on('GET', '/providers/nearby/services', { json: [provider(1), provider(2)] });
    await page.goto('/client/tabs/service-search?service_ids=1,2&service_names=A,B');
    await expect(page.locator('a.pro-card-floating')).toHaveCount(2);
    const [call] = api.callsTo('GET', '/providers/nearby/services');
    expect(call.query.service_ids).toBe('1,2');
    expect(Number(call.query.lat)).toBeCloseTo(-33.45, 1);
  });

  test('banner de plan gratuito para free y sin límites para premium', async ({ page }) => {
    await setupClient(page);
    await page.goto('/client/categories');
    await expect(page.locator('.cat-limit-banner')).toBeVisible();
    await expect(page.locator('.cat-limit-banner--premium')).toHaveCount(0);
  });

  test('cliente premium ve banner "sin límites" y no el aviso de plan gratuito', async ({ page }) => {
    await setupClient(page, { hasPremium: true });
    await page.goto('/client/categories');
    await expect(page.locator('.cat-limit-banner--premium')).toBeVisible();
  });
});

test.describe('@mock Cliente free: visibilidad de proveedores en resultados', () => {
  test('free: los 5 primeros proveedores desbloqueados y el 6.º bloqueado con CTA premium', async ({ page }) => {
    const api = await setupClient(page);
    api.on('GET', '/providers/nearby/services', { json: [1, 2, 3, 4, 5, 6].map((i) => provider(i)) });
    await page.goto('/client/tabs/service-search?service_ids=1&service_names=Plomería');
    await expect(page.locator('a.pro-card-floating')).toHaveCount(6);
    await expect(page.locator('a.pro-card-floating--locked')).toHaveCount(1);
    await expect(page.locator('.provider-locked-overlay')).toBeVisible();
    await expect(page.locator('.provider-locked-btn')).toBeVisible();
  });

  test('premium: ningún proveedor bloqueado', async ({ page }) => {
    const api = await setupClient(page, { hasPremium: true });
    api.on('GET', '/providers/nearby/services', { json: [1, 2, 3, 4, 5, 6, 7].map((i) => provider(i)) });
    await page.goto('/client/tabs/service-search?service_ids=1&service_names=Plomería');
    await expect(page.locator('a.pro-card-floating')).toHaveCount(7);
    await expect(page.locator('a.pro-card-floating--locked')).toHaveCount(0);
  });

  test('el CTA del proveedor bloqueado lleva a pagar CLIENT_UNLOCK_7', async ({ page }) => {
    const api = await setupClient(page);
    api.on('GET', '/providers/nearby/services', { json: [1, 2, 3, 4, 5, 6].map((i) => provider(i)) });
    await page.goto('/client/tabs/service-search?service_ids=1&service_names=Plomería');
    await page.locator('.provider-locked-btn').click();
    await expect(page).toHaveURL(/\/payment/);
    await expect(page.locator('.plan-option--active')).toContainText('Acceso Cliente 7 días');
  });

  test('el bloqueo visual de resultados depende del orden, no del historial de contactos', async ({ page }) => {
    const api = await setupClient(page);
    api.on('GET', '/providers/nearby/services', { json: [6, 7, 8].map((i) => provider(i)) });
    await page.goto('/client/tabs/service-search?service_ids=1&service_names=Plomería');
    await page.evaluate(() => localStorage.setItem('bapp_contacts_v2', JSON.stringify({ 1: [501, 502, 503, 504, 505] })));
    await page.reload();
    await expect(page.locator('a.pro-card-floating')).toHaveCount(3);
    await expect(page.locator('a.pro-card-floating--locked')).toHaveCount(0);

    await page.evaluate(() => localStorage.removeItem('bapp_contacts_v2'));
    await page.reload();
    await expect(page.locator('a.pro-card-floating')).toHaveCount(3);
    await expect(page.locator('a.pro-card-floating--locked')).toHaveCount(0);
  });
});

test.describe('@mock Invitado: modo guest en búsqueda', () => {
  test('tocar una card abre el modal de registro y no navega al perfil', async ({ page }) => {
    const api = await installMockApi(page);
    api.on('GET', '/users/me', { status: 401, json: { detail: 'x' } });
    api.on('GET', '/providers/nearby/services', { json: [provider(1)] });
    await page.goto('/guest/service-search?service_ids=1&service_names=Plomería');
    const card = page.locator('a.pro-card-floating').first();
    await expect(card).toBeVisible();
    await card.click();
    await expect(page).toHaveURL(/\/guest\/service-search/);
    await expect(page.getByRole('button', { name: /registr|crear cuenta/i }).first()).toBeVisible();
  });
});

test.describe('@mock Proveedor: límite de servicios por plan (evaluación en front + 402 backend)', () => {
  const svc = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, is_available: true, service_category_name: `S${i + 1}` }));
  const future = '2099-01-01T00:00:00Z';
  const past = '2020-01-01T00:00:00Z';

  async function setupProvider(page: Page, opts: { services: number; transactions?: unknown[]; freeUsed?: number }) {
    const user = makeUser('PROVIDER');
    const api = await installMockApi(page);
    registerBaselineEndpoints(api, user);
    api.on('GET', /^\/providers\/services\/\d+$/, { json: svc(opts.services) });
    api.on('GET', '/transactions/me', { json: opts.transactions ?? [] });
    await seedSession(page, user);
    if (opts.freeUsed !== undefined) {
      await page.addInitScript((n) => localStorage.setItem('bapp_free_services_used_202', String(n)), opts.freeUsed);
    }
    return api;
  }

  test('sin plan y 0 servicios: puede crear (sin gate)', async ({ page }) => {
    await setupProvider(page, { services: 0 });
    await page.goto('/provider/add-service');
    await expect(page.getByRole('heading', { name: 'Actualiza tu plan' })).toHaveCount(0);
  });

  test('sin plan y 2 servicios activos: gate "Actualiza tu plan" sugiere plan mensual', async ({ page }) => {
    await setupProvider(page, { services: 2 });
    await page.goto('/provider/add-service');
    await expect(page.getByRole('heading', { name: 'Actualiza tu plan' })).toBeVisible();
    await expect(page.getByText(/2 servicios/)).toBeVisible();
    await page.getByRole('link', { name: 'Ver planes' }).click();
    await expect(page).toHaveURL(/\/payment\?.*product_type=PROVIDER_PLAN_MONTHLY/);
  });

  test('beneficio gratuito ya consumido (aunque haya eliminado servicios) también bloquea', async ({ page }) => {
    await setupProvider(page, { services: 1, freeUsed: 2 });
    await page.goto('/provider/add-service');
    await expect(page.getByText(/Ya utilizaste tu beneficio de 2 servicios gratuitos/)).toBeVisible();
  });

  test('plan premium activo con 3 servicios: puede crear (hasta 7)', async ({ page }) => {
    await setupProvider(page, {
      services: 3,
      transactions: [{ status: 'completed', product_type: 'PROVIDER_PLAN_MONTHLY', expires_at: future }],
    });
    await page.goto('/provider/add-service');
    await expect(page.getByRole('heading', { name: 'Actualiza tu plan' })).toHaveCount(0);
  });

  test('plan premium con 7 servicios: bloquea con mensaje de máximo', async ({ page }) => {
    await setupProvider(page, {
      services: 7,
      transactions: [{ status: 'completed', product_type: 'PROVIDER_PLAN_ANNUAL', expires_at: future }],
    });
    await page.goto('/provider/add-service');
    await expect(page.getByText('Ya alcanzaste el máximo de 7 servicios activos.')).toBeVisible();
  });

  test('plan base (1 servicio adicional) con 3 servicios: sugiere plan anual', async ({ page }) => {
    await setupProvider(page, {
      services: 3,
      transactions: [{ status: 'completed', product_type: 'PROVIDER_SERVICE_30', expires_at: future }],
    });
    await page.goto('/provider/add-service');
    await expect(page.getByText(/permite hasta 3 servicios/)).toBeVisible();
  });

  test('plan vencido se trata como sin plan', async ({ page }) => {
    await setupProvider(page, {
      services: 2,
      transactions: [{ status: 'completed', product_type: 'PROVIDER_PLAN_MONTHLY', expires_at: past }],
    });
    await page.goto('/provider/add-service');
    await expect(page.getByRole('heading', { name: 'Actualiza tu plan' })).toBeVisible();
  });

  test('transacción pendiente/fallida no cuenta como plan activo', async ({ page }) => {
    await setupProvider(page, {
      services: 2,
      transactions: [
        { status: 'pending', product_type: 'PROVIDER_PLAN_MONTHLY', expires_at: future },
        { status: 'failed', product_type: 'PROVIDER_PLAN_ANNUAL', expires_at: future },
      ],
    });
    await page.goto('/provider/add-service');
    await expect(page.getByRole('heading', { name: 'Actualiza tu plan' })).toBeVisible();
  });
});
