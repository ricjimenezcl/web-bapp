import { expect, type Page } from '@playwright/test';

/** Acumula errores JS no capturados de la página (pageerror). */
export function trackPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/** Verifica que no haya scroll horizontal del documento. */
export async function expectNoHorizontalOverflow(page: Page, label = ''): Promise<void> {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth, `Overflow horizontal ${label} (scrollWidth=${scrollWidth} > clientWidth=${clientWidth})`).toBeLessThanOrEqual(
    clientWidth + 1,
  );
}

/** Revisiones básicas de accesibilidad sin dependencias externas. */
export async function basicA11yIssues(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const issues: string[] = [];
    const isVisible = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      const s = getComputedStyle(el as HTMLElement);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };

    if (!document.documentElement.lang) issues.push('<html> sin atributo lang');

    document.querySelectorAll('img').forEach((img) => {
      if (isVisible(img) && !img.hasAttribute('alt')) issues.push(`img sin alt: ${img.getAttribute('src')?.slice(0, 60)}`);
    });

    document.querySelectorAll('button, [role="button"], a[href]').forEach((el) => {
      if (!isVisible(el)) return;
      const name =
        (el.textContent ?? '').trim() ||
        el.getAttribute('aria-label') ||
        el.getAttribute('title') ||
        el.querySelector('img[alt]')?.getAttribute('alt');
      if (!name) issues.push(`control sin nombre accesible: <${el.tagName.toLowerCase()} class="${(el.className as string)?.toString().slice(0, 40)}">`);
    });

    document.querySelectorAll('input:not([type="hidden"]), select, textarea').forEach((el) => {
      if (!isVisible(el)) return;
      const id = el.getAttribute('id');
      const hasLabel =
        el.getAttribute('aria-label') ||
        el.getAttribute('aria-labelledby') ||
        (id && document.querySelector(`label[for="${id}"]`)) ||
        el.closest('label') ||
        el.getAttribute('placeholder');
      if (!hasLabel) issues.push(`campo sin etiqueta: <${el.tagName.toLowerCase()} name="${el.getAttribute('name') ?? el.getAttribute('formcontrolname') ?? ''}">`);
    });

    const ids = new Map<string, number>();
    document.querySelectorAll('[id]').forEach((el) => ids.set(el.id, (ids.get(el.id) ?? 0) + 1));
    ids.forEach((n, id) => { if (n > 1) issues.push(`id duplicado: #${id} (x${n})`); });

    return issues;
  });
}
