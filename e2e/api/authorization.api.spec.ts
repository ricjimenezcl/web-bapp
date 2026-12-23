import { test, expect } from '@playwright/test';

/**
 * Contratos de lectura contra un backend local y aislado, no mocks.
 * Solo se ejecutan con TEST_API_READONLY=1 y TEST_API_BASE_URL local explícita.
 * No hacen login ni crean, modifican o eliminan recursos.
 */
const configuredUrl = process.env.TEST_API_BASE_URL;
let apiBase: URL | undefined;
try {
  if (configuredUrl) apiBase = new URL(configuredUrl);
} catch {
  // La configuración inválida deja los tests bloqueados, sin enviar requests.
}
const allowed = process.env.TEST_API_READONLY === '1' && !!apiBase &&
  ['localhost', '127.0.0.1', '[::1]'].includes(apiBase.hostname) &&
  ['http:', 'https:'].includes(apiBase.protocol) &&
  !apiBase.username && !apiBase.password && !apiBase.search && !apiBase.hash &&
  apiBase.pathname.replace(/\/$/, '') === '/api/v1';
const base = apiBase?.href.replace(/\/$/, '') ?? '';

test.describe('API local aislada: permisos de solo lectura', () => {
  test.skip(!allowed, 'Requiere TEST_API_READONLY=1 y TEST_API_BASE_URL=http://localhost:<puerto>/api/v1 de un backend aislado.');

  for (const path of ['/users/me', '/bookings/provider']) {
    test(`sin sesión no accede a ${path}`, async ({ request }) => {
      const response = await request.get(`${base}${path}`, { maxRedirects: 0 });
      expect([401, 403]).toContain(response.status());
    });
  }

  test('el catálogo público responde correctamente', async ({ request }) => {
    const response = await request.get(`${base}/products/catalog`, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
  });

  test('un cliente no consulta reservas de proveedor', async ({ request }) => {
    const token = process.env.TEST_API_CLIENT_TOKEN;
    test.skip(!token, 'Requiere TEST_API_CLIENT_TOKEN de una cuenta cliente de pruebas local.');
    const response = await request.get(`${base}/bookings/provider`, {
      headers: { Authorization: `Bearer ${token}` },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(403);
  });
});
