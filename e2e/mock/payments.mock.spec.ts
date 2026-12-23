import { test, expect, type Page } from '@playwright/test';
import { installMockApi, type MockApi } from '../support/mock-api';
import { makeUser, registerBaselineEndpoints, seedSession, type FakeUser } from '../support/session';

/**
 * Pagos web: Transbank Webpay Plus, Mercado Pago y bridge /app-payment.
 *
 * TIPO: SIMULADO. No se contacta ni Transbank ni Mercado Pago ni el backend real:
 *  - /api/v1/** está mockeado (e2e/support/mock-api.ts).
 *  - Los destinos externos (Webpay / init_point de MP) se interceptan con dominios
 *    ficticios (.test) y solo se verifican el método, la URL y el token enviado.
 * Valida contrato y comportamiento del FRONTEND. NO valida que el backend active
 * el beneficio, firme webhooks ni evite doble cobro; esas verificaciones están pendientes.
 */

test.use({ locale: 'es-CL' });

const WEBPAY_URL = 'https://webpay.e2e.test/webpayserver/initTransaction';
const MP_URL = 'https://mp.e2e.test/checkout/v1/redirect?pref_id=PREF-1';

async function setup(page: Page, user: FakeUser = makeUser('CLIENT')): Promise<MockApi> {
  const api = await installMockApi(page);
  registerBaselineEndpoints(api, user);
  await seedSession(page, user);
  await page.route('https://webpay.e2e.test/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>webpay-simulado</body></html>' }),
  );
  await page.route('https://mp.e2e.test/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>mp-simulado</body></html>' }),
  );
  return api;
}

const payButton = (page: Page) => page.getByRole('button', { name: /^Continuar con (Transbank|Mercado Pago)/ });

test.describe('@mock Pagos: catálogo visible por rol', () => {
  test('cliente ve solo planes CLIENT con precios esperados', async ({ page }) => {
    await setup(page);
    await page.goto('/payment');
    const options = page.locator('.plan-option');
    await expect(options).toHaveCount(2);
    await expect(options.nth(0)).toContainText('Acceso Cliente 7 días');
    await expect(options.nth(0)).toContainText(/1[.,]490/);
    await expect(options.nth(1)).toContainText('Acceso Cliente 30 días');
    await expect(options.nth(1)).toContainText(/4[.,]990/);
    await expect(page.getByText('Plan Proveedor')).toHaveCount(0);
  });

  test('proveedor ve solo planes PROVIDER con precios esperados', async ({ page }) => {
    await setup(page, makeUser('PROVIDER'));
    await page.goto('/payment');
    const options = page.locator('.plan-option');
    await expect(options).toHaveCount(3);
    await expect(options.nth(0)).toContainText(/1[.,]490/);
    await expect(options.nth(1)).toContainText(/5[.,]990/);
    await expect(options.nth(2)).toContainText(/49[.,]990/);
    await expect(page.getByText('Acceso Cliente')).toHaveCount(0);
  });

  test('un cliente no puede preseleccionar un plan de proveedor por URL', async ({ page }) => {
    await setup(page);
    await page.goto('/payment?product_type=PROVIDER_PLAN_ANNUAL');
    await expect(page.locator('.plan-option--active')).toContainText('Acceso Cliente 7 días');
    await expect(page.locator('.price-amount')).toHaveText(/\$1[.,]490/);
  });

  test('product_type válido preselecciona el plan', async ({ page }) => {
    await setup(page);
    await page.goto('/payment?product_type=CLIENT_UNLOCK_30');
    await expect(page.locator('.plan-option--active')).toContainText('Acceso Cliente 30 días');
    await expect(payButton(page)).toContainText(/\$4[.,]990 CLP/);
  });

  test('cambiar de método actualiza el texto del botón y la ayuda', async ({ page }) => {
    await setup(page);
    await page.goto('/payment');
    await expect(payButton(page)).toContainText('Transbank');
    await page.getByRole('button', { name: /Mercado Pago/ }).first().click();
    await expect(payButton(page)).toContainText('Mercado Pago');
    await expect(page.getByText('checkout seguro de Mercado Pago')).toBeVisible();
  });
});

test.describe('@mock Pagos: Transbank Webpay Plus (simulado)', () => {
  const clientPlans = [
    { type: 'CLIENT_UNLOCK_7', amount: 1490 },
    { type: 'CLIENT_UNLOCK_30', amount: 4990 },
  ];

  for (const plan of clientPlans) {
    test(`crea transacción y redirige a Webpay (${plan.type})`, async ({ page }) => {
      const api = await setup(page);
      api.on('POST', '/payments/transbank/create', {
        json: { success: true, token: 'tok-123', url: WEBPAY_URL, buy_order: 'BO-1', session_id: 's', amount: plan.amount, product_type: plan.type },
      });
      await page.goto(`/payment?product_type=${plan.type}`);

      const webpayReq = page.waitForRequest((r) => r.url().startsWith('https://webpay.e2e.test/'));
      await payButton(page).click();
      const req = await webpayReq;

      expect(req.method()).toBe('POST');
      expect(req.postData()).toContain('token_ws=tok-123');
      const [call] = api.callsTo('POST', '/payments/transbank/create');
      expect(call.body).toMatchObject({ product_type: plan.type, amount: plan.amount });
      expect(call.body.return_url).toBeTruthy();
    });
  }

  test('proveedor: plan mensual envía PROVIDER_PLAN_MONTHLY por 5990', async ({ page }) => {
    const api = await setup(page, makeUser('PROVIDER'));
    api.on('POST', '/payments/transbank/create', {
      json: { success: true, token: 't', url: WEBPAY_URL, buy_order: 'BO-P', session_id: 's', amount: 5990, product_type: 'PROVIDER_PLAN_MONTHLY' },
    });
    await page.goto('/payment?product_type=PROVIDER_PLAN_MONTHLY');
    const webpayReq = page.waitForRequest((r) => r.url().startsWith('https://webpay.e2e.test/'));
    await payButton(page).click();
    await webpayReq;
    expect(api.callsTo('POST', '/payments/transbank/create')[0].body).toMatchObject({
      product_type: 'PROVIDER_PLAN_MONTHLY',
      amount: 5990,
    });
  });

  test('error al crear la transacción muestra el detalle y no redirige', async ({ page }) => {
    const api = await setup(page);
    api.on('POST', '/payments/transbank/create', { status: 400, json: { detail: 'Producto no disponible' } });
    await page.goto('/payment');
    await payButton(page).click();
    await expect(page.locator('.pay-error')).toContainText('Producto no disponible');
    await expect(page).toHaveURL(/\/payment/);
    await expect(payButton(page)).toBeEnabled();
  });

  test('fallo de red al crear la transacción muestra mensaje genérico', async ({ page }) => {
    const api = await setup(page);
    api.on('POST', '/payments/transbank/create', { abort: true });
    await page.goto('/payment');
    await payButton(page).click();
    await expect(page.locator('.pay-error')).toContainText('No se pudo iniciar el pago con Webpay');
  });

  test('mientras se procesa, el botón queda deshabilitado y solo se crea una transacción', async ({ page }) => {
    const api = await setup(page);
    api.on('POST', '/payments/transbank/create', {
      delayMs: 500,
      json: { success: true, token: 't', url: WEBPAY_URL, buy_order: 'BO-D', session_id: 's', amount: 1490, product_type: 'CLIENT_UNLOCK_7' },
    });
    await page.goto('/payment');
    const webpayReq = page.waitForRequest((r) => r.url().startsWith('https://webpay.e2e.test/'));
    await payButton(page).click();
    await expect(page.getByRole('button', { name: /Procesando/ })).toBeDisabled();
    await webpayReq;
    expect(api.callsTo('POST', '/payments/transbank/create')).toHaveLength(1);
  });

  test('retorno exitoso: commit por buy_order, refresca estado y vuelve al perfil', async ({ page }) => {
    const api = await setup(page);
    let premium = false;
    api.on('POST', '/payments/transbank/commit', () => {
      premium = true;
      return { json: { success: true, status: 'AUTHORIZED', buy_order: 'BO-OK', amount: 1490, expires_at: '2099-01-01T00:00:00Z' } };
    });
    api.on('GET', '/users/me', () => ({
      json: { id: 101, email: 'cliente.e2e@example.test', role: 'CLIENT', status: 'ACTIVE', has_premium: premium, profile: { id: 101, user_id: 101, full_name: 'Cliente E2E', phone: '+56912345678', has_premium: premium } },
    }));
    api.on('GET', '/transactions/me', () => ({ json: premium ? [{ buy_order: 'BO-OK', status: 'completed' }] : [] }));

    await page.goto('/payment/callback?status=success&buy_order=BO-OK');

    await expect(page).toHaveURL(/\/client\/tabs\/profile/);
    expect(api.callsTo('POST', '/payments/transbank/commit')[0].body).toEqual({ buy_order: 'BO-OK' });
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('bapp_user') ?? '{}'));
    expect(stored.has_premium).toBe(true);
  });

  test('retorno exitoso con proveedor vuelve a su perfil', async ({ page }) => {
    const user = makeUser('PROVIDER');
    const api = await setup(page, user);
    api.on('POST', '/payments/transbank/commit', { json: { success: true, status: 'AUTHORIZED', buy_order: 'BO-PR' } });
    api.on('GET', '/transactions/me', { json: [{ buy_order: 'BO-PR', status: 'completed' }] });
    await page.goto('/payment/callback?status=success&buy_order=BO-PR');
    await expect(page).toHaveURL(/\/provider\/tabs\/profile/);
  });

  test('retorno con commit rechazado (success=false) no muestra éxito', async ({ page }) => {
    const api = await setup(page);
    api.on('POST', '/payments/transbank/commit', { json: { success: false, status: 'FAILED', error: 'Transacción rechazada por el emisor' } });
    await page.goto('/payment/callback?status=success&buy_order=BO-REJ');
    await expect(page.locator('.pay-error')).toContainText('Transacción rechazada por el emisor');
    await expect(page.getByText('¡Pago procesado!')).toHaveCount(0);
    await expect(page).not.toHaveURL(/\/client\/tabs\/profile/);
  });

  test('callback falsificado: el backend rechaza el commit y no se activa nada', async ({ page }) => {
    const api = await setup(page);
    api.on('POST', '/payments/transbank/commit', { status: 403, json: { detail: 'La transacción no pertenece al usuario' } });
    await page.goto('/payment/callback?status=success&buy_order=BO-AJENA');
    await expect(page.locator('.pay-error')).toContainText('no pertenece al usuario');
    await expect(page.getByText('¡Pago procesado!')).toHaveCount(0);
  });

  test('callback repetido (duplicado): el segundo commit informado por backend se muestra como error', async ({ page }) => {
    const api = await setup(page);
    let n = 0;
    api.on('POST', '/payments/transbank/commit', () => {
      n += 1;
      return n === 1
        ? { json: { success: true, status: 'AUTHORIZED', buy_order: 'BO-DUP' } }
        : { json: { success: false, error: 'Transacción ya procesada' } };
    });
    api.on('GET', '/transactions/me', { json: [{ buy_order: 'BO-DUP', status: 'completed' }] });
    await page.goto('/payment/callback?status=success&buy_order=BO-DUP');
    await expect(page).toHaveURL(/\/client\/tabs\/profile/);
    // Reintento manual de la misma URL (F5 / enlace guardado)
    await page.goto('/payment/callback?status=success&buy_order=BO-DUP');
    await expect(page.locator('.pay-error')).toContainText('ya procesada');
  });

  test('commit con error HTTP 500 muestra detalle y permite reintentar', async ({ page }) => {
    const api = await setup(page);
    api.on('POST', '/payments/transbank/commit', { status: 500, json: { detail: 'Error confirmando con Transbank' } });
    await page.goto('/payment/callback?status=success&buy_order=BO-500');
    await expect(page.locator('.pay-error')).toContainText('Error confirmando con Transbank');
    await expect(payButton(page)).toBeEnabled();
  });

  test('pago anulado (cancelled) muestra mensaje y no hace commit', async ({ page }) => {
    const api = await setup(page);
    await page.goto('/payment/callback?status=cancelled&buy_order=BO-C');
    await expect(page.locator('.pay-error')).toContainText('cancelado o expiró en Webpay');
    expect(api.callsTo('POST', '/payments/transbank/commit')).toHaveLength(0);
  });

  test('pago fallido (failed) informa que no hubo cobro', async ({ page }) => {
    const api = await setup(page);
    await page.goto('/payment/callback?status=failed&buy_order=BO-F');
    await expect(page.locator('.pay-error')).toContainText('No se realizó ningún cobro');
    expect(api.callsTo('POST', '/payments/transbank/commit')).toHaveLength(0);
  });

  test('retorno interrumpido por el usuario (TBK_TOKEN sin token_ws) se trata como cancelado', async ({ page }) => {
    const api = await setup(page);
    await page.goto('/payment/callback?TBK_TOKEN=abc&TBK_ORDEN_COMPRA=BO-X');
    await expect(page.locator('.pay-error')).toContainText('cancelado o expiró');
    expect(api.callsTo('POST', '/payments/transbank/commit')).toHaveLength(0);
  });

  test('sin sesión, el callback exige login y no llama a commit', async ({ page }) => {
    const api = await installMockApi(page);
    api.on('GET', '/users/me', { status: 401, json: { detail: 'Not authenticated' } });
    await page.goto('/payment/callback?status=success&buy_order=BO-NOLOGIN');
    await expect(page).toHaveURL(/\/auth\/login/);
    expect(api.callsTo('POST', '/payments/transbank/commit')).toHaveLength(0);
  });
});

test.describe('@mock Pagos: Mercado Pago (simulado)', () => {
  test('cliente 7 días: crea preferencia con SKU premium_access_7days y redirige al checkout', async ({ page }) => {
    const api = await setup(page);
    api.on('POST', '/payments/mercadopago/create', {
      json: { success: true, preference_id: 'PREF-1', init_point: MP_URL, transaction_id: 9, product_sku: 'premium_access_7days' },
    });
    await page.goto('/payment?product_type=CLIENT_UNLOCK_7');
    await page.getByRole('button', { name: /Mercado Pago/ }).first().click();
    const mpReq = page.waitForRequest((r) => r.url().startsWith('https://mp.e2e.test/'));
    await payButton(page).click();
    await mpReq;
    expect(api.callsTo('POST', '/payments/mercadopago/create')[0].query).toEqual({ product_sku: 'premium_access_7days' });
  });

  test('cliente 30 días usa SKU client_unlock_30days', async ({ page }) => {
    const api = await setup(page);
    api.on('POST', '/payments/mercadopago/create', {
      json: { success: true, preference_id: 'P', init_point: MP_URL, transaction_id: 1, product_sku: 'client_unlock_30days' },
    });
    await page.goto('/payment?product_type=CLIENT_UNLOCK_30');
    await page.getByRole('button', { name: /Mercado Pago/ }).first().click();
    const mpReq = page.waitForRequest((r) => r.url().startsWith('https://mp.e2e.test/'));
    await payButton(page).click();
    await mpReq;
    expect(api.callsTo('POST', '/payments/mercadopago/create')[0].query.product_sku).toBe('client_unlock_30days');
  });

  test('proveedor plan anual usa SKU provider_plan_annual', async ({ page }) => {
    const api = await setup(page, makeUser('PROVIDER'));
    api.on('POST', '/payments/mercadopago/create', {
      json: { success: true, preference_id: 'P', init_point: MP_URL, transaction_id: 1, product_sku: 'provider_plan_annual' },
    });
    await page.goto('/payment?product_type=PROVIDER_PLAN_ANNUAL');
    await page.getByRole('button', { name: /Mercado Pago/ }).first().click();
    const mpReq = page.waitForRequest((r) => r.url().startsWith('https://mp.e2e.test/'));
    await payButton(page).click();
    await mpReq;
    expect(api.callsTo('POST', '/payments/mercadopago/create')[0].query.product_sku).toBe('provider_plan_annual');
  });

  test('error al crear preferencia muestra el detalle del backend', async ({ page }) => {
    const api = await setup(page);
    api.on('POST', '/payments/mercadopago/create', { status: 503, json: { detail: 'Mercado Pago no disponible' } });
    await page.goto('/payment');
    await page.getByRole('button', { name: /Mercado Pago/ }).first().click();
    await payButton(page).click();
    await expect(page.locator('.pay-error')).toContainText('Mercado Pago no disponible');
  });

  test('retorno approved con beneficio ya activo muestra éxito', async ({ page }) => {
    const api = await setup(page);
    api.on('GET', '/users/me', {
      json: { id: 101, email: 'c@e2e.test', role: 'CLIENT', status: 'ACTIVE', has_premium: true, profile: { id: 101, user_id: 101, full_name: 'Cliente E2E', phone: '+56912345678', has_premium: true } },
    });
    await page.goto('/payment/callback?provider=mercadopago&status=approved');
    await expect(page.getByText('¡Pago procesado!')).toBeVisible();
    expect(api.callsTo('POST', '/payments/transbank/commit')).toHaveLength(0);
  });

  test('retorno approved SIN beneficio activo (webhook pendiente) no declara éxito y permite reverificar', async ({ page }) => {
    const api = await setup(page);
    let activated = false;
    api.on('GET', '/users/me', () => ({
      json: { id: 101, email: 'c@e2e.test', role: 'CLIENT', status: 'ACTIVE', has_premium: activated, profile: { id: 101, user_id: 101, full_name: 'Cliente E2E', phone: '+56912345678', has_premium: activated } },
    }));
    api.on('POST', '/payments/mercadopago/sync', () => {
      activated = true; // el backend reconcilia con MP
      return { json: { status: 'ok', updated: [9] } };
    });

    await page.goto('/payment/callback?provider=mercadopago&status=approved');
    await expect(page.locator('.pay-error')).toContainText('Estamos confirmando la activación');
    await expect(page.getByText('¡Pago procesado!')).toHaveCount(0);

    await page.getByRole('button', { name: 'Verificar de nuevo' }).click();
    await expect(page.getByText('¡Pago procesado!')).toBeVisible();
    expect(api.callsTo('POST', '/payments/mercadopago/sync')).toHaveLength(1);
  });

  test('retorno pending informa espera y no activa', async ({ page }) => {
    await setup(page);
    await page.goto('/payment/callback?provider=mercadopago&status=pending');
    await expect(page.locator('.pay-error')).toContainText('esperando la confirmación de Mercado Pago');
    await expect(page.getByRole('button', { name: 'Verificar de nuevo' })).toBeVisible();
    await expect(page.getByText('¡Pago procesado!')).toHaveCount(0);
  });

  test('retorno failure/cancelado muestra rechazo y permite reintentar', async ({ page }) => {
    await setup(page);
    await page.goto('/payment/callback?provider=mercadopago&status=failure');
    await expect(page.locator('.pay-error')).toContainText('rechazado o cancelado');
    await expect(payButton(page)).toBeEnabled();
  });

  test('una URL de retorno "approved" falsificada no activa premium si el backend no lo confirma', async ({ page }) => {
    await setup(page);
    await page.goto('/payment/callback?provider=mercadopago&status=approved');
    await expect(page.getByText('¡Pago procesado!')).toHaveCount(0);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('bapp_user') ?? '{}'));
    expect(stored.has_premium).toBeFalsy();
  });
});

test.describe('@mock Pagos: bridge /app-payment (app móvil -> web)', () => {
  test('intercambia el código del fragmento por sesión web y redirige a /payment sin exponer el código', async ({ page }) => {
    const api = await installMockApi(page);
    registerBaselineEndpoints(api, makeUser('CLIENT'));
    api.on('POST', '/auth/web-session', {
      json: { user: { id: 101, email: 'cliente.e2e@example.test', role: 'CLIENT', status: 'ACTIVE', client_id: 101, has_premium: false } },
    });
    await page.goto('/app-payment?product_type=CLIENT_UNLOCK_30&returnTo=bapp%3A%2F%2Fpayment#code=ONE-TIME-CODE');

    await expect(page).toHaveURL(/\/payment\?.*product_type=CLIENT_UNLOCK_30/);
    expect(page.url()).not.toContain('ONE-TIME-CODE');
    expect(api.callsTo('POST', '/auth/web-session')[0].body).toEqual({ code: 'ONE-TIME-CODE' });
    await expect(page.locator('.plan-option--active')).toContainText('Acceso Cliente 30 días');
  });

  test('token legado en query se elimina de la URL', async ({ page }) => {
    const api = await installMockApi(page);
    registerBaselineEndpoints(api, makeUser('CLIENT'));
    api.on('POST', '/auth/web-session', { status: 401, json: { detail: 'expired' } });
    await page.goto('/app-payment?token=LEGACY.JWT.VALUE&product_type=CLIENT_UNLOCK_7');
    await expect(page.getByText(/expiró o ya fue utilizada/)).toBeVisible();
    expect(page.url()).not.toContain('LEGACY.JWT.VALUE');
  });

  test('enlace sin código/token muestra error y no llama al backend', async ({ page }) => {
    const api = await installMockApi(page);
    await page.goto('/app-payment?product_type=CLIENT_UNLOCK_7');
    await expect(page.getByText('Enlace de pago inválido')).toBeVisible();
    expect(api.callsTo('POST', '/auth/web-session')).toHaveLength(0);
  });

  for (const c of [
    { status: 400, text: 'Enlace de pago inválido' },
    { status: 429, text: 'Demasiados intentos' },
    { status: 500, text: 'No fue posible preparar tu pago' },
  ]) {
    test(`web-session HTTP ${c.status} muestra mensaje claro`, async ({ page }) => {
      const api = await installMockApi(page);
      api.on('POST', '/auth/web-session', { status: c.status, json: { detail: 'x' } });
      await page.goto('/app-payment#code=ABC');
      await expect(page.getByText(c.text)).toBeVisible();
    });
  }

  test('sin conexión muestra mensaje de red', async ({ page }) => {
    const api = await installMockApi(page);
    api.on('POST', '/auth/web-session', { abort: true });
    await page.goto('/app-payment#code=ABC');
    await expect(page.getByText('No hay conexión con el servidor')).toBeVisible();
  });
});
