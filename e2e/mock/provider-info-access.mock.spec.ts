import { expect, test, type Page } from '@playwright/test';
import { installMockApi, type MockApi } from '../support/mock-api';
import { makeUser, registerBaselineEndpoints, seedSession } from '../support/session';

// Los datos y las sesiones son simulados; no se realizan peticiones al backend real.
test.use({ locale: 'es-CL', serviceWorkers: 'block' });

const providerId = 501;
const serviceId = 701;
const guestPath = `/guest/provider-info/${providerId}`;
const clientPath = `/client/provider-info/${providerId}`;
const phone = '+56987654321';
const email = 'contacto.proveedor@example.test';
const address = 'Calle Privada 123';
const serviceAddress = 'Avenida Privada 456';

function registerProvider(api: MockApi): void {
  api.on('GET', `/providers/${providerId}/detailed`, {
    json: {
      id: providerId, full_name: 'Proveedor de prueba', bio: 'Experiencia comprobada',
      phone, email, address, rating_avg: 5, total_reviews: 1, is_available: true,
      services: [{
        id: serviceId, service_id: 42, business_name: 'Servicio de prueba',
        description: 'Descripción del servicio', address: serviceAddress, hourly_rate: 15000,
        service_category: { id: 42, name: 'Reparaciones' }, portfolio_images: [],
      }],
    },
  });
  api.on('GET', `/reviews/providers/${providerId}/reviews`, {
    json: [{ id: 1, rating: 5, comment: 'Excelente trabajo', client: { full_name: 'Cliente de prueba' } }],
  });
  api.on('GET', `/working-hours/provider/${providerId}`, {
    json: Array.from({ length: 7 }, (_, day_of_week) => ({
      id: day_of_week + 1, provider_id: providerId, day_of_week,
      start_time: '09:00', end_time: '18:00', is_active: true,
    })),
  });
  api.on('GET', `/providers/${providerId}/services/${serviceId}/schedules`, { json: [] });
  api.on('GET', `/providers/${providerId}/services/${serviceId}/available-slots`, {
    json: { slots: [{ time: '09:00', available: true }] },
  });
}

async function setupGuest(page: Page): Promise<MockApi> {
  const api = await installMockApi(page);
  api.on('GET', '/users/me', { status: 401, json: { detail: 'Not authenticated' } });
  registerProvider(api);
  const ready = Promise.all([
    page.waitForResponse((response) => response.url().includes(`/reviews/providers/${providerId}/reviews`) && response.request().method() === 'GET'),
    page.waitForResponse((response) => response.url().includes(`/working-hours/provider/${providerId}`) && response.request().method() === 'GET'),
    page.waitForResponse((response) => response.url().includes(`/providers/${providerId}/services/${serviceId}/schedules`) && response.request().method() === 'GET'),
  ]);
  await page.goto(guestPath);
  await expect(page.getByRole('heading', { name: 'Proveedor de prueba' })).toBeVisible();
  await ready;
  return api;
}

async function setupClient(page: Page, premium = false): Promise<MockApi> {
  const api = await installMockApi(page);
  const user = makeUser('CLIENT', { hasPremium: premium });
  registerBaselineEndpoints(api, user);
  registerProvider(api);
  await seedSession(page, user);
  await page.goto(clientPath);
  await expect(page.getByRole('heading', { name: 'Proveedor de prueba' })).toBeVisible();
  return api;
}

async function expectNoGuestContact(page: Page): Promise<void> {
  const profile = page.locator('app-provider-info');
  for (const value of [phone, email, address, serviceAddress]) {
    await expect(profile.getByText(value, { exact: true })).toHaveCount(0);
  }
  await expect(profile.locator('a[href^="tel:"], a[href^="mailto:"], a[href*="wa.me"]')).toHaveCount(0);
  await expect(profile.locator('.pi-contact-list')).toHaveCount(0);
}

test.describe('@mock Perfil público del proveedor', () => {
  for (const width of [375, 1280]) {
    for (const action of ['Contacto', 'Enviar Mensaje', 'Reservar Ahora']) {
      test(`invitado: ${action} abre registro sin navegar ni consultar API (${width}px)`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        const api = await setupGuest(page);
        const profile = page.locator('app-provider-info');
        await expect(profile.getByText('Experiencia comprobada')).toBeVisible();
        await expect(profile.getByText('Servicio de prueba')).toBeVisible();
        await expectNoGuestContact(page);

        await profile.getByRole('button', { name: 'Reseñas', exact: true }).click();
        await expect(profile.getByText('Excelente trabajo')).toBeVisible();
        await expectNoGuestContact(page);

        const callsBefore = api.calls.length;
        const contactsBefore = await page.evaluate(() => [localStorage.getItem('bapp_contacts_v2'), localStorage.getItem('bapp_daily_contacts_v2')]);
        const button = profile.getByRole('button', { name: action, exact: true });
        await expect(button).toBeVisible();
        await button.click();
        const dialog = profile.locator('app-guest-register-modal').getByRole('dialog');
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole('button', { name: /crear cuenta gratis/i })).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`${guestPath}$`));
        await expect(profile.getByText('Excelente trabajo')).toBeVisible();
        await expectNoGuestContact(page);
        await expect(profile.locator('#booking-modal-title')).toHaveCount(0);
        await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
        await expect(dialog).toHaveCount(0);
        expect(api.calls.slice(callsBefore)).toEqual([]);
        expect(await page.evaluate(() => [localStorage.getItem('bapp_contacts_v2'), localStorage.getItem('bapp_daily_contacts_v2')])).toEqual(contactsBefore);
        await expect(page).toHaveURL(new RegExp(`${guestPath}$`));
        await expect(profile.getByText('Excelente trabajo')).toBeVisible();
        await profile.getByRole('button', { name: 'Perfil y Servicios' }).click();
        await expect(profile.getByText('Servicio de prueba')).toBeVisible();
        await expectNoGuestContact(page);
      });
    }
  }

  for (const destination of ['register', 'login'] as const) {
    test(`el modal del perfil conduce a ${destination}`, async ({ page }) => {
      await setupGuest(page);
      await page.locator('app-provider-info').getByRole('button', { name: 'Contacto', exact: true }).click();
      const dialog = page.locator('app-provider-info').getByRole('dialog');
      await dialog.getByRole('button', {
        name: destination === 'register' ? /crear cuenta gratis/i : /ya tengo cuenta/i,
      }).click();
      await expect(page).toHaveURL(new RegExp(`/auth/login\\?tab=${destination}$`));
    });
  }
});

test.describe('@mock Perfil del proveedor: cliente autenticado', () => {
  test('cliente premium conserva contacto, enlace de WhatsApp y reserva', async ({ page }) => {
    const api = await setupClient(page, true);
    await expect(page.getByText(address, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Contacto', exact: true }).click();
    await expect(page.locator('.pi-contact-list').getByText(email)).toBeVisible();
    await expect(page.getByRole('link', { name: phone })).toHaveAttribute('href', 'https://wa.me/56987654321');
    await page.getByRole('button', { name: 'Reservar Ahora' }).click();
    await expect(page.getByRole('dialog', { name: 'Reservar Servicio' })).toBeVisible();
    await expect.poll(() => api.callsTo('GET', `/providers/${providerId}/services/${serviceId}/available-slots`).length).toBe(1);
    expect(api.callsTo('POST', '/bookings')).toHaveLength(0);
    await expect(page.locator('app-guest-register-modal')).toHaveCount(0);
  });

  test('cliente sin plan conserva el bloqueo de contacto', async ({ page }) => {
    await setupClient(page);
    await page.getByRole('button', { name: 'Contacto', exact: true }).click();
    await expect(page.getByText('Si quieres obtener teléfono, correo y dirección debes contratar un plan.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Contratar plan' })).toBeVisible();
    await expect(page.locator('app-guest-register-modal')).toHaveCount(0);
  });

  test('cliente autenticado crea conversación y navega al chat', async ({ page }) => {
    const api = await setupClient(page);
    const conversation = { id: 901, client_id: 101, provider_id: providerId, provider: { id: providerId, full_name: 'Proveedor de prueba' } };
    api.on('POST', `/chat/conversations/${providerId}`, { json: conversation });
    api.on('GET', '/chat/conversations/901', { json: conversation });
    api.on('GET', '/chat/conversations/901/messages', { json: [] });
    api.on('POST', '/chat/conversations/901/read-all', { json: {} });
    await page.getByRole('button', { name: 'Enviar Mensaje' }).click();
    await expect(page).toHaveURL(/\/client\/chat\/901$/);
    expect(api.callsTo('POST', `/chat/conversations/${providerId}`)).toHaveLength(1);
    await expect(page.locator('app-guest-register-modal')).toHaveCount(0);
  });
});