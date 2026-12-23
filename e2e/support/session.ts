import type { Page } from '@playwright/test';
import type { MockApi } from './mock-api';

export type Role = 'CLIENT' | 'PROVIDER';

export interface FakeUser {
  id: number;
  role: Role;
  email: string;
  fullName: string;
  hasPremium: boolean;
  /** Solo PROVIDER */
  validation?: 'pending' | 'approved' | 'rejected';
  phone?: string;
}

export function makeUser(role: Role, overrides: Partial<FakeUser> = {}): FakeUser {
  return {
    id: role === 'CLIENT' ? 101 : 202,
    role,
    email: role === 'CLIENT' ? 'cliente.e2e@example.test' : 'proveedor.e2e@example.test',
    fullName: role === 'CLIENT' ? 'Cliente E2E' : 'Proveedor E2E',
    hasPremium: false,
    validation: role === 'PROVIDER' ? 'approved' : undefined,
    phone: '+56912345678',
    ...overrides,
  };
}

/** JWT sintético (sin firma válida) con expiración lejana; solo para el front. */
function fakeJwt(user: FakeUser): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24;
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: String(user.id), role: user.role, exp })}.e2e`;
}

/**
 * Inyecta una sesión en el navegador ANTES de que cargue la SPA
 * (localStorage + marca de sesión de pestaña), sin pasar por el backend.
 */
export async function seedSession(page: Page, user: FakeUser): Promise<void> {
  const token = fakeJwt(user);
  const stored = {
    id: user.id,
    email: user.email,
    role: user.role,
    status: 'ACTIVE',
    provider_id: user.role === 'PROVIDER' ? user.id : undefined,
    client_id: user.role === 'CLIENT' ? user.id : undefined,
    has_premium: user.hasPremium,
  };
  const profile = {
    id: user.id,
    user_id: user.id,
    full_name: user.fullName,
    has_premium: user.hasPremium,
    phone: user.phone,
    email: user.email,
    role: user.role,
    status: 'ACTIVE',
  };

  await page.addInitScript(
    ({ token, stored, profile }) => {
      localStorage.setItem('bapp_token', token);
      localStorage.setItem('bapp_user', JSON.stringify(stored));
      localStorage.setItem('bapp_profile', JSON.stringify(profile));
      // Evita el modal "completar perfil" (guard profileCompletion).
      localStorage.setItem(`bapp_profile_ok_${stored.id}`, '1');
      sessionStorage.setItem('bapp_token', token);
      sessionStorage.setItem('bapp_session_active', '1');
    },
    { token, stored, profile },
  );
}

/** Respuestas base para que el shell de la app cargue sin errores. */
export function registerBaselineEndpoints(api: MockApi, user: FakeUser): void {
  const profileBody = {
    id: user.id,
    email: user.email,
    role: user.role,
    status: 'ACTIVE',
    has_premium: user.hasPremium,
    profile: {
      id: user.id,
      user_id: user.id,
      full_name: user.fullName,
      phone: user.phone,
      has_premium: user.hasPremium,
    },
  };

  api.on('GET', '/users/me', { json: profileBody });
  api.on('GET', '/users/me/search-stats', {
    json: { count: 0, limit: 3, remaining: 3, has_premium: user.hasPremium },
  });
  api.on('GET', /^\/notifications\/?$/, { json: [] });
  api.on('GET', /^\/chat\/conversations\/?$/, { json: { items: [], total: 0 } });
  api.on('GET', '/transactions/me', { json: [] });
  api.on('GET', /^\/categories\/?/, { json: [] });
  api.on('GET', '/bookings/client/stats', { json: { total: 0, pending: 0, confirmed: 0, completed: 0 } });
  api.on('GET', /^\/bookings\/client\/\d+$/, { json: { items: [], total: 0 } });
  api.on('GET', '/bookings/provider', { json: { items: [], total: 0 } });
  api.on('POST', '/auth/logout', { json: { ok: true } });

  if (user.role === 'PROVIDER') {
    api.on('GET', '/providers/me', {
      json: {
        id: user.id,
        user_id: user.id,
        full_name: user.fullName,
        phone: user.phone,
        run: '11111111-1',
        is_profile_complete: true,
        validation_status: user.validation ?? 'approved',
        has_premium: user.hasPremium,
        services: [],
      },
    });
    api.on('GET', '/providers/validation/status', { json: { status: user.validation ?? 'approved' } });
  }
}
