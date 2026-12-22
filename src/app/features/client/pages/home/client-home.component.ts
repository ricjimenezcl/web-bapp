import { CommonModule } from '@angular/common';
import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Subject, takeUntil } from 'rxjs';
import { environment } from '../../../../../environments/environment';
import { BookingService } from '../../../../core/services/booking.service';
import { BookingResponse } from '../../../../core/models/booking.model';
import { NotificationStateService } from '../../../../core/services/notification-state.service';

interface StatItem {
  label: string;
  value: string;
  detail: string;
  accent: 'gold' | 'blue' | 'green';
}

interface MessageItem {
  name: string;
  preview: string;
  time: string;
  unread: number;
}

interface BookingItem {
  title: string;
  client: string;
  date: string;
  state: 'Confirmada' | 'Pendiente' | 'Finalizada';
}

interface Transaction {
  id: string;
  product_name: string;
  status: string;
  activated_at: string;
  expires_at: string;
}

@Component({
  selector: 'app-client-home',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="client-home">
      <header class="page-header">
        <div>
          <p class="eyebrow">Panel del cliente</p>
          <h1>Mi dashboard</h1>
        </div>
        <button type="button" class="primary-action" routerLink="/client/categories">
          Nueva búsqueda
        </button>
      </header>

      <section class="library-grid" aria-label="Resumen del cliente">
        <article class="lib-card">
          <div class="lib-card__icon" aria-hidden="true">
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z"/></svg>
          </div>
          <h2 class="lib-card__title">Actividad de búsqueda</h2>
          <p class="lib-card__count">
            <strong>{{ searchesToday() }}</strong>
            <span>{{ searchesToday() === 1 ? 'búsqueda realizada hoy' : 'búsquedas realizadas hoy' }}</span>
          </p>
          <div class="lib-card__footer">
            <small class="lib-card__tag">Búsquedas hoy</small>
            <a class="lib-card__link" routerLink="/client/categories">Buscar ahora</a>
          </div>
        </article>

        <article class="lib-card">
          <div class="lib-card__icon" aria-hidden="true">
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>
          </div>
          <h2 class="lib-card__title">Mensajes</h2>
          <p class="lib-card__count">
            <strong>{{ stats()[1].value }}</strong>
            <span>{{ stats()[1].detail }}</span>
          </p>
          <div class="lib-card__footer">
            <small class="lib-card__tag">Hoy</small>
            <ul class="lib-list" *ngIf="messages().length">
              <li class="lib-list__item" *ngFor="let item of messages()">
                <div class="lib-list__main">
                  <strong>{{ item.name }}</strong>
                  <small>{{ item.preview }}</small>
                </div>
                <div class="lib-list__meta">
                  <span class="lib-list__time">{{ item.time }}</span>
                  <span class="counter" *ngIf="item.unread > 0">{{ item.unread }}</span>
                </div>
              </li>
            </ul>
          </div>
        </article>

        <article class="lib-card">
          <div class="lib-card__icon" aria-hidden="true">
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
          </div>
          <h2 class="lib-card__title">Reservas</h2>
          <p class="lib-card__count">
            <strong>{{ stats()[2].value }}</strong>
            <span>{{ stats()[2].detail }}</span>
          </p>
          <div class="lib-card__footer">
            <a class="lib-card__link" routerLink="/client/tabs/bookings">Ver agenda</a>
            <ul class="lib-list" *ngIf="bookings().length">
              <li class="lib-list__item" *ngFor="let item of bookings()">
                <div class="lib-list__main">
                  <strong>{{ item.title }}</strong>
                  <small>{{ item.client }}</small>
                </div>
                <div class="lib-list__meta">
                  <span class="lib-list__time">{{ item.date }}</span>
                  <em [class]="'state state--' + item.state.toLowerCase()">{{ item.state }}</em>
                </div>
              </li>
            </ul>
          </div>
        </article>

        <article class="lib-card">
          <div class="lib-card__icon" aria-hidden="true">
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"/></svg>
          </div>
          <h2 class="lib-card__title">Plan</h2>
          <p class="lib-card__count">
            <strong>{{ activePlan()?.name || 'Plan Gratuito' }}</strong>
            <span>{{ activePlan()?.status || 'Sin plan' }}</span>
          </p>
          <div class="lib-card__footer">
            <ul class="lib-plan" *ngIf="activePlan()">
              <li>Plan activo desde {{ activePlan()?.startDate }}</li>
              <li>Vence el {{ activePlan()?.endDate }}</li>
            </ul>
            <ul class="lib-plan" *ngIf="!activePlan()">
              <li>Acceso básico sin límites</li>
              <li>Atención estándar</li>
            </ul>
            <button type="button" class="secondary-action" routerLink="/payment">
              {{ activePlan() ? 'Cambiar plan' : 'Activar premium' }}
            </button>
          </div>
        </article>
      </section>
    </div>
  `,
  styles: [
    `
      @import '../../../../../styles/bapp-ui-kit';

      :host {
        display: block;
        width: 100%;
      }

      .client-home {
        display: grid;
        gap: var(--bapp-gap-grid);
        padding: var(--bapp-space-4) var(--bapp-space-4) var(--bapp-space-6);
        color: var(--bapp-text-primary);
      }

      .page-header,
      .library-grid {
        width: min(100%, calc(var(--bapp-container-xl) - 2 * var(--bapp-space-4)));
        margin: 0 auto;
      }

      .page-header {
        @include kit-hero;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--bapp-space-4);
        padding: var(--bapp-pad-hero);
      }

      .eyebrow {
        margin: 0;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        font-size: var(--bapp-text-xs);
        color: var(--bapp-color-primary);
        font-weight: var(--bapp-font-bold);
      }

      h1 {
        margin: var(--bapp-space-1) 0 0;
        font-size: var(--bapp-text-3xl);
        font-weight: var(--bapp-font-bold);
        line-height: 1.05;
      }

      .primary-action { @include kit-btn-primary; flex-shrink: 0; }
      .secondary-action { @include kit-btn-secondary; }

      .library-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: var(--bapp-gap-grid);
        align-items: stretch;
      }

      /* Card estilo "Exercise Library": icono con gradiente, título, contador y pie con divisor */
      .lib-card {
        @include kit-card;
        display: flex;
        flex-direction: column;
        min-width: 0;
        padding: var(--bapp-pad-card);
      }

      .lib-card__icon {
        display: flex;
        align-items: center;
        justify-content: center;
        margin-bottom: var(--bapp-space-3);
        padding: var(--bapp-space-5);
        border-radius: var(--bapp-radius-lg);
        background: linear-gradient(135deg, rgb(var(--bapp-ch-primary) / 0.2), rgb(var(--bapp-ch-primary-dark) / 0.1));
        color: var(--bapp-color-primary);
        svg { width: 28px; height: 28px; flex-shrink: 0; }
      }

      .lib-card__title {
        margin: 0 0 var(--bapp-space-1);
        font-size: var(--bapp-text-md);
        font-weight: var(--bapp-font-semibold);
        line-height: 1.25;
      }

      .lib-card__count {
        margin: 0;
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: var(--bapp-space-2);
        min-width: 0;
        color: var(--bapp-text-secondary);
        font-size: var(--bapp-text-xs);
        strong {
          @include kit-stat-value(var(--bapp-text-primary));
          font-size: var(--bapp-text-2xl);
          overflow-wrap: anywhere;
        }
      }

      .lib-card__footer {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--bapp-space-3);
        align-content: start;
        margin-top: var(--bapp-space-3);
        padding-top: var(--bapp-space-3);
        border-top: 1px solid rgb(var(--bapp-ch-primary) / 0.1);
        flex: 1 1 auto;
      }

      .lib-card__tag,
      .lib-card__link {
        color: var(--bapp-color-primary);
        font-size: var(--bapp-text-xs);
        text-decoration: none;
      }

      .lib-card__link {
        font-weight: var(--bapp-font-semibold);
        &:hover { text-decoration: underline; }
      }

      .lib-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--bapp-space-2);
      }

      .lib-list__item {
        @include kit-list-item;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--bapp-space-2);
        min-width: 0;
        padding: var(--bapp-space-2) var(--bapp-space-3);
      }

      .lib-list__main { min-width: 0; }

      .lib-list__main strong,
      .lib-list__main small {
        display: block;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .lib-list__main strong { font-size: var(--bapp-text-sm); font-weight: var(--bapp-font-semibold); }
      .lib-list__main small { color: var(--bapp-text-secondary); font-size: var(--bapp-text-xs); }

      .lib-list__meta { display: grid; justify-items: end; gap: var(--bapp-space-1); flex-shrink: 0; }
      .lib-list__time { color: var(--bapp-text-secondary); font-size: var(--bapp-text-xs); white-space: nowrap; }

      .counter {
        display: inline-grid;
        place-items: center;
        min-width: 20px;
        height: 20px;
        border-radius: var(--bapp-radius-full);
        background: var(--bapp-gradient-primary);
        color: var(--bapp-color-on-primary);
        font-size: var(--bapp-text-xs);
        font-weight: var(--bapp-font-bold);
        padding: 0 var(--bapp-space-2);
      }

      .state { @include kit-badge(--bapp-ch-primary); font-style: normal; }
      .state--confirmada { @include kit-badge(--bapp-ch-success); }
      .state--pendiente { @include kit-badge(--bapp-ch-warning); }
      .state--finalizada { @include kit-badge(--bapp-ch-text-secondary); }

      .lib-plan {
        margin: 0;
        padding-left: var(--bapp-space-5);
        display: grid;
        gap: var(--bapp-space-1);
        color: var(--bapp-text-secondary);
        font-size: var(--bapp-text-sm);
      }

      @media (max-width: 1100px) {
        .library-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }

      @media (max-width: 560px) {
        .client-home { padding-top: var(--bapp-space-4); }
        .page-header { align-items: flex-start; flex-direction: column; }
        .primary-action { width: 100%; }
        .library-grid { grid-template-columns: minmax(0, 1fr); }
      }
    `
  ]
})
export class ClientHomeComponent implements OnInit, OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;
  private readonly destroy$ = new Subject<void>();
  private readonly bookingSvc = inject(BookingService);
  private readonly notifState = inject(NotificationStateService);

  // Signals con datos reales (derivados del backend / actividad real del usuario)
  readonly bookings = signal<BookingItem[]>([]);
  readonly bookingsUpcomingCount = signal(0);
  readonly activePlan = signal<any>(null);
  readonly isLoading = signal(false);
  readonly searchesToday = signal(0);

  // "Mensajes" se deriva de NotificationStateService (misma fuente que el badge del navbar)
  readonly messages = computed<MessageItem[]>(() =>
    this.notifState.notifications().slice(0, 3).map((n) => ({
      name: n.title || 'Notificación',
      preview: (n.content || '').slice(0, 40),
      time: this.formatTimeAgo(n.created_at),
      unread: n.is_read ? 0 : 1,
    }))
  );

  readonly stats = computed<StatItem[]>(() => [
    { label: 'Búsquedas', value: `${this.searchesToday()}`, detail: 'hoy', accent: 'gold' },
    { label: 'Mensajes', value: `${this.notifState.unreadCount()}`, detail: 'sin leer', accent: 'blue' },
    { label: 'Reservas', value: `${this.bookingsUpcomingCount()}`, detail: 'programadas', accent: 'green' },
    { label: 'Plan', value: this.activePlan() ? 'Premium' : 'Gratuito', detail: this.activePlan() ? 'activo' : 'gratuito', accent: 'gold' },
  ]);

  ngOnInit(): void {
    this.loadSearchStats();
    this.notifState.loadNotifications();
    this.loadDashboardData();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private loadDashboardData(): void {
    this.isLoading.set(true);

    this.loadBookings();
    this.loadPlanInfo();

    // Simulamos un timeout para terminar loading
    setTimeout(() => {
      this.isLoading.set(false);
    }, 1000);
  }

  private loadSearchStats(): void {
    this.http
      .get<{ searches_today: number; daily_limit: number | null }>(`${this.api}/users/me/search-stats`)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => this.searchesToday.set(res?.searches_today ?? 0),
        error: (err) => {
          console.error('Error loading search stats:', err);
          this.searchesToday.set(0);
        }
      });
  }

  private normalizeListResponse<T>(payload: T[] | Record<string, unknown> | null | undefined): T[] {
    if (Array.isArray(payload)) {
      return payload;
    }

    if (!payload || typeof payload !== 'object') {
      return [];
    }

    const record = payload as Record<string, unknown>;
    const candidate = record['notifications']
      ?? record['bookings']
      ?? record['items']
      ?? record['results']
      ?? record['data']
      ?? record['payload'];

    return Array.isArray(candidate) ? candidate as T[] : [];
  }

  private loadBookings(): void {
    this.bookingSvc
      .getClientBookings()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (bookings) => {
          try {
            const list = this.normalizeListResponse<BookingResponse>(bookings as unknown as BookingResponse[]);
            const sorted = [...list].sort(
              (a, b) => new Date(b.scheduled_date).getTime() - new Date(a.scheduled_date).getTime()
            );

            const bookingItems: BookingItem[] = sorted.slice(0, 3).map((b) => ({
              title: b?.service_category || 'Servicio',
              client: b?.provider?.full_name || 'Proveedor',
              date: this.formatDate(b?.scheduled_date),
              state: this.mapBookingStatus(b?.status) as 'Confirmada' | 'Pendiente' | 'Finalizada',
            }));

            this.bookings.set(bookingItems);

            const upcoming = list.filter((b) =>
              ['PENDING', 'APPROVED', 'CONFIRMED'].includes((b?.status || '').toUpperCase())
            ).length;
            this.bookingsUpcomingCount.set(upcoming);
          } catch (parseErr) {
            console.error('Error parsing bookings:', parseErr);
            this.bookings.set([]);
            this.bookingsUpcomingCount.set(0);
          }
        },
        error: (err) => {
          console.error('Error loading bookings:', err);
          this.bookings.set([]);
          this.bookingsUpcomingCount.set(0);
        }
      });
  }

  private loadPlanInfo(): void {
    this.http
      .get<any[]>(`${this.api}/transactions/me`)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (transactions) => {
          try {
            const normalizedTransactions = this.normalizeListResponse(transactions);
            const activeTx = normalizedTransactions.find(
              (t) => t?.status === 'completed' && !!t?.expires_at && new Date(t.expires_at) > new Date()
            );

            if (activeTx) {
              this.activePlan.set({
                name: activeTx.product_name || 'Plan Premium',
                status: 'Activo',
                startDate: this.formatDate(activeTx.activated_at),
                endDate: this.formatDate(activeTx.expires_at),
              });
            } else {
              this.activePlan.set(null);
            }
          } catch (parseErr) {
            console.error('Error parsing plan info:', parseErr);
            this.activePlan.set(null);
          }
        },
        error: (err) => {
          console.error('Error loading plan info:', err);
          this.activePlan.set(null);
        }
      });
  }

  private formatDate(dateString: string | undefined): string {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  private formatTimeAgo(dateString: string | undefined): string {
    if (!dateString) return 'Hace poco';

    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Ahora';
    if (diffMins < 60) return `Hace ${diffMins}m`;
    if (diffHours < 24) return `Hace ${diffHours}h`;
    if (diffDays < 7) return `Hace ${diffDays}d`;

    return date.toLocaleDateString('es-ES');
  }

  private mapBookingStatus(status: string): string {
    const statusMap: Record<string, string> = {
      'APPROVED': 'Confirmada',
      'CONFIRMED': 'Confirmada',
      'PENDING': 'Pendiente',
      'COMPLETED': 'Finalizada',
      'FINISHED': 'Finalizada',
      'CANCELLED': 'Cancelada'
    };
    return statusMap[status?.toUpperCase()] || 'Pendiente';
  }


}
