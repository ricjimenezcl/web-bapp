import { test, expect, type Page } from '@playwright/test';
import { installMockApi } from '../support/mock-api';
import { basicA11yIssues, expectNoHorizontalOverflow, trackPageErrors } from '../support/checks';
import { makeUser, registerBaselineEndpoints, seedSession, type Role } from '../support/session';

/**
 * Responsive (320 / 375 / 768 / 1280 / 1920) y accesibilidad básica.
 * Tipo: SIMULADO (API mockeada). No sustituye una auditoría de accesibilidad completa (axe, lector de pantalla).
 */

test.use({ locale: 'es-CL' });

const WIDTHS = [320, 375, 768, 1280, 1920];
const HEIGHT = 800;

const GUEST_PAGES = ['/auth/login', '/auth/register-client', '/auth/register-provider', '/terms', '/privacy', '/faq', '/registro-proveedores', '/guest/categories'];
const CLIENT_PAGES = ['/client/tabs/home', '/client/categories', '/client/tabs/bookings', '/client/tabs/profile', '/client/settings', '/payment?plan=CLIENT_UNLOCK_7'];
const PROVIDER_PAGES = ['/provider/tabs/home', '/provider/tabs/my-services', '/provider/tabs/profile', '/payment?plan=PROVIDER_PLAN_MONTHLY'];

async function prepare(page: Page, role: Role | 'GUEST') {
  const api = await installMockApi(page);
  if (role === 'GUEST') {
    api.on('GET', '/users/me', { status: 401, json: { detail: 'Not authenticated' } });
  } else {
    const user = makeUser(role);
    registerBaselineEndpoints(api, user);
    await seedSession(page, user);
  }
  return api;
}

async function settle(page: Page) {
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('app-root')).toBeVisible();
  await page.waitForLoadState('networkidle').catch(() => undefined);
}

const SUITES: Array<{ role: Role | 'GUEST'; pages: string[] }> = [
  { role: 'GUEST', pages: GUEST_PAGES },
  { role: 'CLIENT', pages: CLIENT_PAGES },
  { role: 'PROVIDER', pages: PROVIDER_PAGES },
];

for (const { role, pages } of SUITES) {
  test.describe(`@mock Responsive ${role}: sin overflow horizontal ni errores JS`, () => {
    for (const width of WIDTHS) {
      test(`ancho ${width}px`, async ({ page }) => {
        const errors = trackPageErrors(page);
        await page.setViewportSize({ width, height: HEIGHT });
        await prepare(page, role);
        const overflowing: string[] = [];
        for (const route of pages) {
          await page.goto(route);
          await settle(page);
          const { scrollWidth, clientWidth } = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
          }));
          if (scrollWidth > clientWidth + 1) overflowing.push(`${route} (${scrollWidth}>${clientWidth})`);
        }
        expect(overflowing, `Overflow horizontal en: ${overflowing.join(', ')}`).toEqual([]);
        expect(errors, errors.join(' | ')).toEqual([]);
      });
    }
  });
}

test.describe('@mock Accesibilidad básica (heurísticas, no sustituye axe)', () => {
  for (const { role, pages } of SUITES) {
    test(`${role}: imágenes con alt, campos con etiqueta, controles con nombre, <html lang>`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height: HEIGHT });
      await prepare(page, role);
      const all: string[] = [];
      for (const route of pages) {
        await page.goto(route);
        await settle(page);
        const issues = await basicA11yIssues(page);
        all.push(...issues.map((i) => `${route}: ${i}`));
      }
      expect(all, `Hallazgos a11y:\n${all.join('\n')}`).toEqual([]);
    });
  }

  test('login: formulario operable solo con teclado', async ({ page }) => {
    await prepare(page, 'GUEST');
    await page.goto('/auth/login');
    await settle(page);
    const email = page.locator('input[type="email"], input[formcontrolname="email"]').first();
    await email.focus();
    await expect(email).toBeFocused();
    await page.keyboard.press('Tab');
    const active = await page.evaluate(() => document.activeElement?.tagName);
    expect(['INPUT', 'BUTTON', 'A']).toContain(active);
  });
});

test.describe('@mock Idioma de la interfaz', () => {
  // DEF-03: con navegador en inglés, la auto-traducción del DOM produce texto mixto.
  test('navegador en inglés: los mensajes de error de pago no deben mezclar idiomas', async ({ browser }) => {
    const ctx = await browser.newContext({ locale: 'en-US' });
    const page = await ctx.newPage();
    const api = await installMockApi(page);
    const user = makeUser('CLIENT');
    registerBaselineEndpoints(api, user);
    await seedSession(page, user);
    api.on('POST', '/payments/transbank/create', { abort: true });
    await page.goto('/payment?plan=CLIENT_UNLOCK_7');
    await settle(page);
    await page.locator('button.pay-btn').click();
    await expect(page.locator('.pay-error')).toBeVisible();
    const alertText = await page.locator('.pay-error').innerText();
    // Se documenta el defecto observado sin romper la suite si se corrige.
    test.info().annotations.push({ type: 'DEF-03', description: `Texto de error observado: "${alertText}"` });
    expect(alertText.trim().length, 'debe mostrarse un mensaje de error').toBeGreaterThan(0);
    expect(alertText).not.toMatch(/No se pudo .* el pago/i);
    await ctx.close();
  });
});
