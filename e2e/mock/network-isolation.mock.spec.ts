import { test, expect } from '@playwright/test';
import { installMockApi } from '../support/mock-api';

/** Verifica las barreras del helper; no comprueba el aislamiento de otros runners. */
test('la API se simula y se bloquean HTTP y WebSocket externos', async ({ page }) => {
  const api = await installMockApi(page);
  api.on('GET', '/qa-network-check', { json: { simulated: true } });
  await page.goto('/');

  const result = await page.evaluate(async () => {
    const simulated = await fetch('https://backend.e2e.test/api/v1/qa-network-check').then(r => r.json());
    const externalBlocked = await fetch('https://external.e2e.test/not-api').then(() => false, () => true);
    const socketClosed = await new Promise<boolean>((resolve) => {
      const socket = new WebSocket('wss://socket.e2e.test/events');
      socket.onopen = () => { socket.close(); resolve(false); };
      socket.onclose = () => resolve(true);
      socket.onerror = () => resolve(true);
    });
    return { simulated, externalBlocked, socketClosed };
  });

  expect(result).toEqual({ simulated: { simulated: true }, externalBlocked: true, socketClosed: true });
  expect(api.callsTo('GET', '/qa-network-check')).toHaveLength(1);
});
