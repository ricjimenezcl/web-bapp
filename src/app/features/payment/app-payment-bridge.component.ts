import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { StorageService } from '../../core/services/storage.service';
import { environment } from '../../../environments/environment';
import { StoredUser } from '../../core/models/user.model';

/**
 * AppPaymentBridgeComponent
 *
 * Ruta: /app-payment  (sin authGuard)
 *
 * Recibe desde la app móvil:
 *   ?product_type=X&returnTo=bapp://...#code=CODIGO_TEMPORAL
 *   (el código de un solo uso viaja en el fragmento para que no llegue a logs ni Referer;
 *    se mantiene ?token= como respaldo solo para versiones antiguas de la app)
 *
 * Flujo:
 *   1. Lee code (fragmento o query) o token legado y params de la URL
 *   2. Intercambia code/token por cookies HttpOnly con /auth/web-session
 *   3. Guarda usuario en StorageService (sin persistir access token)
 *   4. Redirige a /payment con los params del producto
 */
@Component({
  standalone: true,
  imports: [CommonModule],
  template: `
    <div style="display:flex;align-items:center;justify-content:center;height:100vh;flex-direction:column;gap:16px;font-family:sans-serif;">
      <div *ngIf="!error">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#FFD60A" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="animation:spin 1s linear infinite">
          <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
        </svg>
        <p style="color:#555;margin-top:8px;">Preparando tu pago...</p>
      </div>
      <div *ngIf="error" style="text-align:center">
        <p style="color:#e53e3e;font-size:16px;">{{ error }}</p>
        <a href="/auth/login" style="color:#FFD60A;margin-top:12px;display:inline-block;">Iniciar sesión</a>
      </div>
    </div>
    <style>@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}</style>
  `
})
export class AppPaymentBridgeComponent implements OnInit {
  private readonly route   = inject(ActivatedRoute);
  private readonly router  = inject(Router);
  private readonly http    = inject(HttpClient);
  private readonly storage = inject(StorageService);

  error: string | null = null;

  ngOnInit(): void {
    const params      = this.route.snapshot.queryParamMap;
    const hashParams  = new URLSearchParams(globalThis.location.hash.replace(/^#/, ''));
    const hashCode    = hashParams.get('code');
    const hashToken   = hashParams.get('token');
    const code        = hashCode ?? params.get('code');
    const token       = hashToken ?? params.get('token');
    const productType = params.get('product_type');
    const returnTo   = params.get('returnTo');

    // Remover token sensible del URL para no dejarlo en historial/referrer.
    this.stripSensitiveQueryParams();

    if (!code && !token) {
      this.error = 'Enlace de pago inválido. Por favor vuelve a intentarlo desde la app.';
      return;
    }

    // El código temporal es preferido y se consume una sola vez.
    // Se mantiene token como respaldo solo para versiones antiguas de la app.
    const exchangeBody = code ? { code } : { token };
    this.http.post<any>(`${environment.apiUrl}/auth/web-session`, exchangeBody, { withCredentials: true }).subscribe({
      next: (res) => {
        const userData = res?.user;
        if (!userData) {
          this.error = 'No fue posible iniciar la sesión web. Intenta nuevamente.';
          return;
        }

        this.storage.clearToken();
        const user: StoredUser = {
          id:          userData.id,
          email:       userData.email,
          role:        userData.role,
          status:      userData.status ?? 'ACTIVE',
          provider_id: userData.provider_id,
          client_id:   userData.client_id,
          has_premium: userData.has_premium ?? false,
        };
        this.storage.setUser(user);
        this.storage.markSessionActive();

        // Construir query params para /payment
        const paymentParams: Record<string, string> = {};
        if (productType) paymentParams['product_type'] = productType;
        if (returnTo)    paymentParams['returnTo']     = returnTo;

        this.router.navigate(['/payment'], { queryParams: paymentParams });
      },
      error: (err) => {
        this.error = this.exchangeErrorMessage(err?.status);
      }
    });
  }

  private exchangeErrorMessage(status: number | undefined): string {
    switch (status) {
      case 400:
        return 'Enlace de pago inválido. Vuelve a la app e inténtalo de nuevo.';
      case 401:
        return 'Tu sesión de pago expiró o ya fue utilizada. Vuelve a la app e inténtalo de nuevo.';
      case 429:
        return 'Demasiados intentos. Espera un minuto e inténtalo nuevamente.';
      case 0:
      case undefined:
        return 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.';
      default:
        return 'No fue posible preparar tu pago. Inténtalo nuevamente en unos minutos.';
    }
  }

  private stripSensitiveQueryParams(): void {
    try {
      const currentUrl = new URL(globalThis.location.href);
      currentUrl.searchParams.delete('token');
      currentUrl.searchParams.delete('code');
      currentUrl.searchParams.delete('user_id');
      currentUrl.searchParams.delete('role');
      globalThis.history.replaceState({}, '', `${currentUrl.pathname}${currentUrl.search}`);
      // replaceState sin hash elimina el fragmento con el token del historial.
    } catch {
      // Si URL API no está disponible por entorno, continuar sin bloquear el flujo.
    }
  }
}
