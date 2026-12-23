import type { Page, Route, Request } from '@playwright/test';

/**
 * Mock del backend para pruebas E2E aisladas.
 *
 * - Intercepta TODO `**\/api/v1/**` (el frontend apunta a Render en
 *   `environment.ts`): ninguna petición real sale hacia el backend.
 * - Cualquier endpoint sin handler responde 404 y se registra en `unmocked`
 *   para que la prueba pueda detectar llamadas no previstas.
 * - Bloquea por defecto las peticiones HTTP externas y las conexiones WebSocket.
 *   Solo deja pasar el servidor local de la aplicación; una prueba puede registrar
 *   después una respuesta simulada para un destino externo concreto.
 */

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface MockResponse {
  status?: number;
  json?: unknown;
  headers?: Record<string, string>;
  /** Simula una caída de red (no hay respuesta HTTP). */
  abort?: boolean;
  /** Retardo artificial en ms. */
  delayMs?: number;
}

export type MockHandler = MockResponse | ((req: { method: string; path: string; query: URLSearchParams; body: any; request: Request }) => MockResponse | Promise<MockResponse>);

export interface RecordedCall {
  method: string;
  path: string;
  query: Record<string, string>;
  body: any;
}

export interface MockApi {
  calls: RecordedCall[];
  unmocked: string[];
  /** Registra un handler (los registrados después tienen prioridad). */
  on(method: HttpMethod, path: string | RegExp, handler: MockHandler): void;
  /** Llamadas registradas que coinciden con método y ruta. */
  callsTo(method: HttpMethod, path: string | RegExp): RecordedCall[];
}

function matches(pattern: string | RegExp, path: string): boolean {
  return typeof pattern === 'string' ? path === pattern : pattern.test(path);
}

function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers()['origin'] ?? '*';
  const reqHeaders = request.headers()['access-control-request-headers'];
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': reqHeaders ?? 'authorization,content-type',
    vary: 'Origin',
  };
}

export async function installMockApi(page: Page): Promise<MockApi> {
  const handlers: { method: string; path: string | RegExp; handler: MockHandler }[] = [];
  const calls: RecordedCall[] = [];
  const unmocked: string[] = [];
  const appUrl = new URL(process.env.BASE_URL ?? 'http://localhost:4200');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(appUrl.hostname) || !['http:', 'https:'].includes(appUrl.protocol)) {
    throw new Error('Las pruebas simuladas requieren un BASE_URL local.');
  }

  // Se instala primero: los handlers específicos registrados después tienen prioridad.
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === appUrl.origin) {
      return route.continue();
    }
    return route.abort('blockedbyclient');
  });
  await page.routeWebSocket('**/*', (socket) => socket.close());

  await page.route('**/api/v1/**', async (route: Route) => {
    const request = route.request();
    const cors = corsHeaders(request);

    if (request.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: cors });
    }

    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api\/v1/, '') || '/';
    let body: any = undefined;
    const raw = request.postData();
    if (raw) {
      try { body = JSON.parse(raw); } catch { body = raw; }
    }

    const query = Object.fromEntries(url.searchParams.entries());
    calls.push({ method: request.method(), path, query, body });

    // El último handler registrado que coincida tiene prioridad.
    const found = [...handlers].reverse().find(
      (h) => h.method === request.method() && matches(h.path, path),
    );

    if (!found) {
      unmocked.push(`${request.method()} ${path}`);
      return route.fulfill({
        status: 404,
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'E2E mock: endpoint sin handler' }),
      });
    }

    const resolved =
      typeof found.handler === 'function'
        ? await found.handler({ method: request.method(), path, query: url.searchParams, body, request })
        : found.handler;

    if (resolved.delayMs) {
      await new Promise((r) => setTimeout(r, resolved.delayMs));
    }
    if (resolved.abort) {
      return route.abort('failed');
    }
    return route.fulfill({
      status: resolved.status ?? 200,
      headers: { ...cors, ...(resolved.headers ?? {}) },
      contentType: 'application/json',
      body: JSON.stringify(resolved.json === undefined ? {} : resolved.json),
    });
  });

  return {
    calls,
    unmocked,
    on(method, path, handler) {
      handlers.push({ method, path, handler });
    },
    callsTo(method, path) {
      return calls.filter((c) => c.method === method && matches(path, c.path));
    },
  };
}
