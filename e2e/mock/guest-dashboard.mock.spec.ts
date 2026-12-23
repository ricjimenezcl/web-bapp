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
