import { test, expect } from '@playwright/test';
import { installMockApi } from '../support/mock-api';
import { expectNoHorizontalOverflow, trackPageErrors } from '../support/checks';

/** Invitado: tabs, modal de registro y orden de la grilla de categorías. Tipo: SIMULADO. */

test.use({ locale: 'es-CL' });

const categories = Array.from({ length: 9 }, (_, i) => ({
  id: i + 1,
  name: `Categoría ${i + 1}`,
  icon: 'construct-outline',
  description: '',
}));

async function setup(page: import('@playwright/test').Page) {
  const api = await installMockApi(page);
  api.on('GET', '/users/me', { status: 401, json: { detail: 'Not authenticated' } });
  api.on('GET', '/categories/main-categories', { json: categories });
  api.on('GET', '/categories/services', { json: [] });
  return api;
}

test.describe('@mock Invitado: tabs y navegación', () => {
  test('el acceso de invitado desde el login abre las categorías dentro del shell con tabs', async ({ page }) => {
    await setup(page);
    await page.goto('/auth/login');
    await page.getByRole('button', { name: /iniciar búsqueda de servicios/i }).first().click();
    await expect(page).toHaveURL(/\/guest\/categories/);
    await expect(page.getByRole('navigation', { name: 'Navegación invitado' })).toBeVisible();
  });

  test('/guest redirige a categorías dentro del shell', async ({ page }) => {
    await setup(page);
    await page.goto('/guest');
    await expect(page).toHaveURL(/\/guest\/categories/);
  });

  for (const nombre of ['Reservas', 'Mensajes', 'Perfil']) {
    test(`navegar a "${nombre}" abre el modal para crear cuenta`, async ({ page }) => {
      await setup(page);
      await page.goto('/guest/categories');
      await page.getByRole('navigation', { name: 'Navegación invitado' }).getByRole('button', { name: nombre }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('button', { name: /crear cuenta gratis/i })).toBeVisible();
      await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL(/\/guest\/categories/);
    });
  }

  test('el modal envía a registro o login', async ({ page }) => {
    await setup(page);
    await page.goto('/guest/categories');
    await page.getByRole('navigation', { name: 'Navegación invitado' }).getByRole('button', { name: 'Reservas' }).click();
    await page.getByRole('dialog').getByRole('button', { name: /crear cuenta gratis/i }).click();
    await expect(page).toHaveURL(/\/auth\/login\?tab=register/);
  });

  test('sin errores JS ni overflow en 320px y 1280px', async ({ page }) => {
    const errors = trackPageErrors(page);
    await setup(page);
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/guest/categories');
      if (width < 768) {
        await expect(page.locator('.guest-mobile-menu')).toBeVisible();
      } else {
        await expect(page.getByRole('navigation', { name: 'Navegación invitado' })).toBeVisible();
      }
      await expectNoHorizontalOverflow(page, `guest/categories ${width}px`);
    }
    expect(errors).toEqual([]);
  });

  test('el modo proveedor invitado conserva tabs y restringe Reservas/Mensajes/Perfil', async ({ page }) => {
    await setup(page);
    await page.goto('/guest/provider');
    const nav = page.getByRole('navigation', { name: 'Navegación invitado' });
    await expect(nav).toBeVisible();
    for (const nombre of ['Reservas', 'Mensajes', 'Perfil']) {
      await nav.getByRole('button', { name: nombre }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
    }
  });

  test('el panel de proveedor invitado se abre desde la navegación y mantiene restringidas las áreas de cuenta', async ({ page }) => {
    await setup(page);
    await page.goto('/guest/provider');
    const nav = page.getByRole('navigation', { name: 'Navegación invitado' });
    await nav.getByRole('button', { name: 'Panel' }).click();
    await expect(page).toHaveURL(/\/guest\/provider-dashboard/);
    await expect(page.getByRole('heading', { name: 'Panel de proveedor' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Agregar servicio' })).toBeVisible();

    await nav.getByRole('button', { name: 'Servicios' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page).toHaveURL(/\/guest\/provider-dashboard/);
  });

  test('el alta de servicio invitada deja completar el formulario pero solicita cuenta antes de guardar', async ({ page }) => {
    const api = await setup(page);
    api.on('GET', '/categories/main-categories', { json: [{ id: 1, name: 'Hogar', is_active: true }] });
    api.on('GET', '/categories/main-categories/1/subcategories', { json: [{ id: 2, name: 'Reparaciones', main_category_id: 1 }] });
    api.on('GET', '/categories/subcategories/2/services', { json: [{ id: 3, service_category_id: 3, name: 'Gasfitería' }] });
    api.on('GET', '/providers/geocoding/search', { json: { results: [{ text: 'Av. Providencia', address: '123', place_name: 'Av. Providencia 123, Providencia, Santiago', center: [-70.61, -33.42], place_type: ['address'] }] } });
    api.on('POST', '/content-filter/validate', { json: { blocked: false, flagged: false } });

    await page.goto('/auth/login');
    await page.getByRole('button', { name: 'Comenzar gratis ahora' }).click();
    await expect(page).toHaveURL(/\/guest\/provider-dashboard/);
    await expect(page.getByRole('heading', { name: 'Panel de proveedor' })).toBeVisible();

    await page.getByRole('button', { name: 'Agregar servicio' }).click();
    await expect(page).toHaveURL(/\/guest\/provider-add-service/);
    await expect(page.getByRole('heading', { name: 'Agregar servicio' })).toBeVisible();

    await page.locator('select[formControlName="main_category_id"]').selectOption('1');
    await page.locator('select[formControlName="subcategory_id"]').selectOption('2');
    await page.locator('select[formControlName="service_id"]').selectOption('3');
    await page.locator('input[formControlName="business_name"]').fill('Gasfitería de prueba');
    await page.locator('input[formControlName="phone"]').fill('+56 9 1234 5678');
    const address = page.locator('input[formControlName="address"]');
    await address.fill('Providencia 123');
    await page.locator('.as-suggestion-item').first().click();
    await page.getByRole('button', { name: 'Crear servicio' }).click();

    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('button', { name: /crear cuenta gratis/i })).toBeVisible();
    expect(api.callsTo('POST', '/providers/services')).toHaveLength(0);

    await page.getByRole('dialog').getByRole('button', { name: /crear cuenta gratis/i }).click();
    await expect(page).toHaveURL(/\/auth\/login\?tab=register&role=provider/);
    await expect(page.getByText('Creando perfil de Proveedor')).toBeVisible();
    await expect(page.locator('#register-rut')).toBeVisible();
    expect(api.callsTo('POST', '/providers/services')).toHaveLength(0);
  });

  test('el CTA de cliente invitado conserva el rol al pasar del modal a registro', async ({ page }) => {
    await setup(page);
    await page.goto('/auth/login');
    await page.getByRole('button', { name: 'Encontrar profesionales hoy' }).click();
    await expect(page).toHaveURL(/\/guest\/categories/);

    await page.getByRole('navigation', { name: 'Navegación invitado' }).getByRole('button', { name: 'Reservas' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /crear cuenta gratis/i }).click();

    await expect(page).toHaveURL(/\/auth\/login\?tab=register&role=client/);
    await expect(page.getByText('Creando perfil de Cliente')).toBeVisible();
    await expect(page.locator('#register-rut')).toHaveCount(0);
  });

  test('el buscador de zona web muestra y selecciona sus sugerencias', async ({ page }) => {
    const api = await setup(page);
    api.on('GET', '/providers/geocoding/search', { json: { results: [{ text: 'Providencia', place_name: 'Providencia, Santiago, Chile', center: [-70.61, -33.42] }] } });
    await page.goto('/guest/categories');
    await page.getByRole('button', { name: 'Elegir zona de búsqueda' }).click();
    await page.locator('#cat-location-input').fill('Providencia');
    await expect(page.locator('.cat-location-item').first()).toContainText('Providencia');
    await page.locator('.cat-location-item').first().click();
    await expect(page.locator('.cat-location-dropdown')).toHaveCount(0);
    const selected = await page.locator('app-categories').evaluate(element => {
      const component = (window as any).ng.getComponent(element);
      return component.locationSvc.getSelectedLocation();
    });
    expect(selected).toMatchObject({ name: 'Providencia, Santiago, Chile', lat: -33.42, lon: -70.61 });
    expect(api.callsTo('GET', '/providers/geocoding/search')).toHaveLength(1);
  });

  test('direcciones web: mínimo cuatro caracteres y alternativas aproximadas si el proxy no encuentra coincidencias', async ({ page }) => {
    const api = await setup(page);
    api.on('GET', '/providers/geocoding/search', { json: { results: [] } });
    await page.route('https://photon.komoot.io/api/**', route => route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { features: [{ properties: { name: 'Providencia', city: 'Santiago', country: 'Chile' }, geometry: { coordinates: [-70.61, -33.42] } }] },
    }));
    await page.goto('/guest/categories');
    await page.locator('.cat-btn-location--search').click();
    const input = page.locator('#cat-location-input');
    await input.fill('Pro');
    await page.waitForTimeout(600);
    expect(api.callsTo('GET', '/providers/geocoding/search')).toHaveLength(0);
    const fallbackRequest = page.waitForRequest(request => request.url().includes('photon.komoot.io/api/'));
    await input.fill('Prov');
    await fallbackRequest;
    await expect(page.locator('.cat-location-item').first()).toContainText('Providencia');
    await input.fill('Pr');
    await expect(page.locator('.cat-location-item')).toHaveCount(0);
  });

  test('direcciones web: descarta respuestas antiguas cuando cambia o se borra la consulta', async ({ page }) => {
    const api = await setup(page);
    api.on('GET', '/providers/geocoding/search', ({ query }) => query.get('q') === 'Providencia'
      ? { delayMs: 1200, json: { results: [{ text: 'Providencia', place_name: 'Providencia, Santiago', center: [-70.61, -33.42] }] } }
      : { json: { results: [{ text: 'Ñuñoa', place_name: 'Ñuñoa, Santiago', center: [-70.6, -33.46] }] } });
    await page.goto('/guest/categories');
    await page.locator('.cat-btn-location--search').click();
    const input = page.locator('#cat-location-input');
    await input.fill('Providencia');
    await expect.poll(() => api.callsTo('GET', '/providers/geocoding/search').length).toBe(1);
    await input.fill('Ñuñoa');
    await expect(page.locator('.cat-location-item').first()).toContainText('Ñuñoa');
    await page.waitForTimeout(1400);
    await expect(page.locator('.cat-location-item').first()).toContainText('Ñuñoa');
    await input.fill('Ñu');
    await expect(page.locator('.cat-location-item')).toHaveCount(0);
  });

  test('direcciones web: recupera sugerencias tras error del proxy y no inventa resultados si también falla la alternativa', async ({ page }) => {
    const api = await setup(page);
    api.on('GET', '/providers/geocoding/search', { status: 429, json: { detail: 'Temporalmente no disponible' } });
    await page.route('https://photon.komoot.io/api/**', route => {
      const query = new URL(route.request().url()).searchParams.get('q');
      return route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: { features: query === 'Prov' ? [{ properties: { name: 'Providencia', country: 'Chile' }, geometry: { coordinates: [-70.61, -33.42] } }] : [] },
      });
    });
    await page.goto('/guest/categories');
    await page.locator('.cat-btn-location--search').click();
    const input = page.locator('#cat-location-input');
    await input.fill('Prov');
    await expect(page.locator('.cat-location-item').first()).toContainText('Providencia');
    const fallback = page.waitForRequest(request => request.url().includes('photon.komoot.io/api/') && new URL(request.url()).searchParams.get('q') === 'xxxx');
    await input.fill('xxxx');
    await fallback;
    await expect(page.locator('.cat-location-item')).toHaveCount(0);
  });

  for (const width of [375, 1280]) {
    test(`zona elegida en mapa sigue visible en categorías y resultados (${width}px)`, async ({ page }) => {
      const api = await setup(page);
      api.on('GET', '/categories/services-catalog', { json: [{ id: 41, name: 'Carpintería', subcategory_id: 2, service_category_id: 41 }] });
      api.on('GET', '/geocoding/reverse', { json: { features: [{ properties: { street: 'Av. Providencia', housenumber: '123', district: 'Providencia', city: 'Santiago' } }] } });
      api.on('GET', '/providers/nearby/services', { json: [] });
      await page.setViewportSize({ width, height: 900 });
      await page.context().grantPermissions(['geolocation']);
      await page.context().setGeolocation({ latitude: -33.42, longitude: -70.61 });
      await page.goto('/guest/categories');

      await expect(page.locator('.cat-btn-location')).toHaveCount(1);
      await page.locator('.cat-btn-location--search').click();
      await expect(page.locator('#cat-location-input')).toBeVisible();
      await page.locator('.cat-location-map').click();
      const picker = page.locator('app-map-picker');
      await expect(picker.locator('.address-card')).toContainText('Av. Providencia 123, Providencia, Santiago');
      await picker.locator('.map-picker-footer button').last().click();
      await expect(page.locator('.cat-search-location')).toContainText('Av. Providencia 123, Providencia, Santiago');
      await expect(page.locator('.cat-btn-location--search')).toBeVisible();

      await page.locator('#cat-search-input').fill('Carpintería');
      await page.locator('.cat-ac-item', { hasText: 'Carpintería' }).click();
      await expect(page).toHaveURL(/\/guest\/service-search/);
      if (width < 768) await page.locator('.mobile-tab').last().click();
      await expect(page.locator('.location-context')).toContainText('Av. Providencia 123, Providencia, Santiago');
      await expect.poll(() => api.callsTo('GET', '/providers/nearby/services').length).toBeGreaterThan(0);
      expect(api.callsTo('GET', '/providers/nearby/services')[0].query).toMatchObject({ lat: '-33.42', lng: '-70.61' });
      await expectNoHorizontalOverflow(page, `zona seleccionada ${width}px`);

      if (width === 1280) {
        api.on('GET', '/providers/geocoding/search', { json: { results: [{ text: 'Ñuñoa', place_name: 'Ñuñoa, Santiago, Chile', center: [-70.6, -33.46] }] } });
        await page.getByRole('navigation', { name: 'Navegación invitado' }).getByRole('button', { name: 'Inicio' }).click();
        await expect(page.locator('.cat-search-location')).toContainText('Providencia');
        await page.locator('.cat-btn-location--search').click();
        await page.locator('#cat-location-input').fill('Ñuñoa');
        await page.locator('.cat-location-item', { hasText: 'Ñuñoa' }).click();
        await page.locator('#cat-search-input').fill('Carpintería');
        await page.locator('.cat-ac-item', { hasText: 'Carpintería' }).click();
        await expect.poll(() => api.callsTo('GET', '/providers/nearby/services').length).toBe(2);
        expect(api.callsTo('GET', '/providers/nearby/services')[1].query).toMatchObject({ lat: '-33.46', lng: '-70.6' });
        await expect(page.locator('.location-context')).toContainText('Ñuñoa');
      }
    });
  }

  for (const role of ['cliente', 'proveedor'] as const) {
    test(`${role}: menú móvil abre modal de reservas sin navegar`, async ({ page }) => {
      await setup(page);
      await page.setViewportSize({ width: 375, height: 800 });
      const path = role === 'cliente' ? '/guest/categories' : '/guest/provider';
      await page.goto(path);
      await page.locator('.guest-mobile-menu').click();
      await page.locator('.guest-drawer--open').getByRole('button', { name: 'Reservas' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await page.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });
  }

  test('el perfil público de un proveedor mantiene la navegación de cliente invitado', async ({ page }) => {
    await setup(page);
    await page.goto('/guest/provider-info/501');
    const nav = page.getByRole('navigation', { name: 'Navegación invitado' });
    await expect(nav.getByRole('button', { name: 'Proveedores' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Servicios' })).toHaveCount(0);
  });
});

test.describe('@mock Moderación: denuncia de mensaje web', () => {
  test('el cliente denuncia un mensaje recibido; el POST identifica mensaje y remitente', async ({ page }) => {
    const api = await installMockApi(page);
    api.on('GET', '/users/me', { json: {
      id: 101,
      email: 'client.e2e@example.test',
      role: 'CLIENT',
      status: 'ACTIVE',
      profile: { phone: '+56912345678' },
    } });
    api.on('GET', '/blocks', { json: [] });
    api.on('GET', '/chat/conversations/501', { json: {
      id: 501,
      client_id: 101,
      provider_id: 301,
      started_at: '2026-12-31T12:00:00Z',
      created_at: '2026-12-31T12:00:00Z',
      updated_at: '2026-12-31T12:00:00Z',
      client: { id: 101, email: 'client.e2e@example.test', role: 'CLIENT', status: 'ACTIVE', name: 'Cliente E2E' },
      provider: { id: 202, email: 'provider.e2e@example.test', role: 'PROVIDER', status: 'ACTIVE', name: 'Proveedor E2E' },
      messages: [],
    } });
    api.on('GET', '/chat/conversations/501/messages', { json: [{
      id: 901,
      conversation_id: 501,
      sender_id: 202,
      message_content: 'Mensaje de prueba para reportar',
      is_read: false,
      created_at: '2026-12-31T12:01:00Z',
    }] });
    api.on('POST', '/chat/conversations/501/read-all', { json: {} });
    api.on('POST', '/reports/', { status: 201, json: {
      id: 701,
      report_type: 'INAPPROPRIATE_CONTENT',
      reported_entity_type: 'CHAT_MESSAGE',
      reported_entity_id: 901,
      reporter_id: 101,
      reported_user_id: 202,
      status: 'PENDING',
      created_at: '2026-12-31T12:02:00Z',
    } });

    await page.addInitScript(() => {
      const user = { id: 101, email: 'client.e2e@example.test', role: 'CLIENT', status: 'ACTIVE' };
      localStorage.setItem('bapp_user', JSON.stringify(user));
      localStorage.setItem('bapp_token', 'synthetic-e2e-token');
      sessionStorage.setItem('bapp_token', 'synthetic-e2e-token');
      sessionStorage.setItem('bapp_session_active', '1');
    });

    await page.goto('/client/chat/501');
    await expect(page.getByText('Mensaje de prueba para reportar')).toBeVisible();
    await expect(page.getByTestId('report-message-901')).toBeVisible();
    await expect(page.getByTestId('report-message-901')).toHaveCount(1);

    await page.getByTestId('report-message-901').click();
    const confirmModal = page.locator('.gm-modal');
    await expect(confirmModal).toBeVisible();
    await expect(confirmModal.getByRole('heading', { name: 'Denunciar mensaje' })).toBeVisible();
    await confirmModal.getByRole('button', { name: 'Enviar denuncia' }).click();

    await expect.poll(() => api.callsTo('POST', '/reports/').length).toBe(1);
    expect(api.callsTo('POST', '/reports/')[0].body).toMatchObject({
      report_type: 'INAPPROPRIATE_CONTENT',
      reported_entity_type: 'CHAT_MESSAGE',
      reported_entity_id: 901,
      reported_user_id: 202,
    });
    await expect(page.locator('.gm-modal')).toContainText('Denuncia enviada');
    expect(api.unmocked).toEqual([]);
  });
});

test.describe('@mock Categorías: iconos Iconify', () => {
  test('renderiza nombres mdi:*, usa icono por nombre sin icono y mantiene ion-icon para otros', async ({ page }) => {
    const api = await setup(page);
    api.on('GET', '/categories/main-categories', {
      json: [
        { id: 1, name: 'Belleza', icon: 'mdi:spa' },
        { id: 2, name: 'Limpieza', icon: '' },
        { id: 3, name: 'Otros', icon: 'hammer' },
      ],
    });
    await page.goto('/guest/categories');
    const items = page.locator('.cat-main .cat-grid .cat-item');
    await expect(items).toHaveCount(3);
    for (const i of [0, 1]) {
      const svg = items.nth(i).locator('app-iconify-icon svg path');
      await expect(svg).toHaveCount(1);
      expect(await svg.getAttribute('d')).toBeTruthy();
    }
    await expect(items.nth(2).locator('ion-icon')).toHaveCount(1);
    await expect(items.nth(2).locator('app-iconify-icon')).toHaveCount(0);
  });
});

test.describe('@mock Categorías: grilla ordenada', () => {
  for (const width of [320, 375, 768, 1280, 1920]) {
    test(`9 categorías se distribuyen en 3 filas de 3 (${width}px)`, async ({ page }) => {
      await setup(page);
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/guest/categories');
      const items = page.locator('.cat-main .cat-grid .cat-item');
      await expect(items).toHaveCount(9);
      const tops = await items.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
      const rows = new Map<number, number>();
      for (const t of tops) rows.set(t, (rows.get(t) ?? 0) + 1);
      expect([...rows.values()], `filas: ${JSON.stringify([...rows])}`).toEqual([3, 3, 3]);
    });
  }
});
