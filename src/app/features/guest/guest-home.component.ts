import { Component, signal } from '@angular/core';
import { Router } from '@angular/router';
import { GuestRegisterModalComponent } from '../../shared/components/guest-register-modal/guest-register-modal.component';
import { IconifyIconComponent } from '../../shared/components/iconify-icon/iconify-icon.component';

interface GuestCard {
  title: string;
  description: string;
  cta: string;
  icon: string;
  /** Ruta permitida para invitados; si es null, se muestra el modal de registro. */
  route: string | null;
}

/**
 * Panel de proveedor invitado: permite explorar el flujo de alta, pero las
 * secciones que requieren una cuenta abren el registro.
 */
@Component({
  selector: 'app-guest-home',
  standalone: true,
  imports: [GuestRegisterModalComponent, IconifyIconComponent],
  template: `
    <div class="guest-shell">
      <header class="guest-nav">
        <div class="guest-nav__inner">
          <div class="guest-nav__brand">
            <img src="https://res.cloudinary.com/dghwotofx/image/upload/f_auto,q_auto,w_320,c_limit/v1774563936/logo_gsgyrf.png"
                 alt="Logo Bappsearch" class="guest-nav__logo" />
            <img src="https://res.cloudinary.com/dghwotofx/image/upload/v1774563936/titulo_bycrju.png"
                 alt="Bappsearch" class="guest-nav__title" />
          </div>
          <nav class="guest-nav__links" aria-label="Navegación">
            <button type="button" class="guest-nav__link guest-nav__link--active" aria-current="page">Inicio</button>
            <button type="button" class="guest-nav__link" (click)="goTo('/guest/categories')">Buscar</button>
            <button type="button" class="guest-nav__link" (click)="requireAccount()">Reservas</button>
            <button type="button" class="guest-nav__link" (click)="requireAccount()">Mensajes</button>
            <button type="button" class="guest-nav__link" (click)="requireAccount()">Perfil</button>
          </nav>
          <div class="guest-nav__actions">
            <button type="button" class="btn-secondary" (click)="goTo('/auth/login')">Iniciar sesión</button>
            <button type="button" class="btn-primary" (click)="register()">Crear cuenta</button>
          </div>
        </div>
      </header>

      <main class="client-home">
        <header class="page-header">
          <div>
            <p class="eyebrow">Modo invitado</p>
            <h1>Panel de proveedor</h1>
            <p class="page-subtitle">Conoce el panel y prepara tu primer servicio antes de crear tu cuenta.</p>
          </div>
          <button type="button" class="btn-primary" (click)="goTo('/guest/provider-add-service')">Agregar servicio</button>
        </header>

        <section class="library-grid" aria-label="Resumen">
          @for (card of cards; track card.title) {
            <article class="lib-card">
              <div class="lib-card__icon" aria-hidden="true">
                <app-iconify-icon [icon]="card.icon"></app-iconify-icon>
              </div>
              <h2 class="lib-card__title">{{ card.title }}</h2>
              <p class="lib-card__desc">{{ card.description }}</p>
              <div class="lib-card__footer">
                <button type="button" class="lib-card__link" (click)="onCard(card)">{{ card.cta }}</button>
              </div>
            </article>
          }
        </section>
      </main>
    </div>

    @if (showModal()) {
      <app-guest-register-modal role="provider" (closed)="showModal.set(false)" />
    }
  `,
  styles: [`
    :host { display: block; min-height: 100%; background: var(--bapp-bg-base); color: var(--bapp-text-primary); }
    .guest-shell { display: flex; flex-direction: column; min-height: 100%; }
    .guest-nav { display: none; }

    .guest-nav {
      position: sticky; top: 0; z-index: 30;
      background: var(--bapp-surface-base, var(--bapp-bg-base));
      border-bottom: 1px solid var(--bapp-border);
    }
    .guest-nav__inner {
      display: flex; align-items: center; gap: 16px;
      min-height: 64px; padding: 8px 16px; max-width: 1280px; margin: 0 auto; flex-wrap: wrap;
    }
    .guest-nav__brand { display: flex; align-items: center; gap: 8px; }
    .guest-nav__logo { width: 36px; height: 36px; object-fit: contain; }
    .guest-nav__title { height: 20px; object-fit: contain; }
    .guest-nav__links { display: flex; gap: 4px; flex: 1; flex-wrap: wrap; }
    .guest-nav__link {
      background: transparent; border: none; cursor: pointer;
      padding: 8px 14px; border-radius: 9999px;
      font-size: var(--bapp-text-sm); font-weight: var(--bapp-font-medium);
      color: var(--bapp-text-secondary);
    }
    .guest-nav__link:hover { color: var(--bapp-text-primary); background: rgb(var(--bapp-ch-primary) / 0.08); }
    .guest-nav__link--active { color: var(--bapp-color-primary); background: rgb(var(--bapp-ch-primary) / 0.1); }
    .guest-nav__actions { display: flex; gap: 8px; }

    .btn-primary, .btn-secondary {
      padding: 9px 18px; border-radius: 9999px; cursor: pointer;
      font-size: var(--bapp-text-sm); font-weight: var(--bapp-font-semibold);
    }
    .btn-primary { border: none; background: var(--bapp-gradient-primary); color: var(--bapp-color-on-primary); }
    .btn-secondary { background: transparent; border: 1px solid var(--bapp-border); color: var(--bapp-text-primary); }
    .btn-secondary:hover { border-color: var(--bapp-border-medium); }

    .client-home { display: grid; gap: 16px; padding: 16px 16px 32px; width: 100%; }
    .page-header, .library-grid { width: min(100%, 1200px); margin: 0 auto; }
    .page-header {
      display: flex; align-items: center; justify-content: space-between; gap: 16px;
      padding: 24px; border-radius: var(--bapp-radius-xl);
      background: var(--bapp-surface-card, transparent); border: 1px solid var(--bapp-border);
    }
    .eyebrow {
      margin: 0; text-transform: uppercase; letter-spacing: 0.08em;
      font-size: var(--bapp-text-xs); color: var(--bapp-color-primary); font-weight: var(--bapp-font-bold);
    }
    h1 { margin: 4px 0 0; font-size: var(--bapp-text-3xl); font-weight: var(--bapp-font-bold); line-height: 1.05; }
    .page-subtitle { margin: 8px 0 0; color: var(--bapp-text-secondary); font-size: var(--bapp-text-sm); line-height: 1.5; }

    .library-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; align-items: stretch; }
    .lib-card {
      display: flex; flex-direction: column; min-width: 0; padding: 20px;
      border-radius: var(--bapp-radius-xl);
      background: var(--bapp-surface-card, transparent); border: 1px solid var(--bapp-border);
    }
    .lib-card__icon {
      display: flex; align-items: center; justify-content: center;
      margin-bottom: 12px; padding: 20px; border-radius: var(--bapp-radius-lg);
      background: linear-gradient(135deg, rgb(var(--bapp-ch-primary) / 0.2), rgb(var(--bapp-ch-primary-dark) / 0.1));
      color: var(--bapp-color-primary);
    }
    .lib-card__icon app-iconify-icon { font-size: 28px; }
    .lib-card__title { margin: 0 0 4px; font-size: var(--bapp-text-md); font-weight: var(--bapp-font-semibold); }
    .lib-card__desc { margin: 0; color: var(--bapp-text-secondary); font-size: var(--bapp-text-sm); line-height: 1.5; }
    .lib-card__footer {
      margin-top: auto; padding-top: 12px;
      border-top: 1px solid rgb(var(--bapp-ch-primary) / 0.1);
    }
    .lib-card__link {
      background: transparent; border: none; padding: 0; cursor: pointer;
      color: var(--bapp-color-primary); font-size: var(--bapp-text-xs); font-weight: var(--bapp-font-semibold);
    }
    .lib-card__link:hover { text-decoration: underline; }
    .lib-card__desc + .lib-card__footer { margin-top: 12px; }

    @media (max-width: 1100px) { .library-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 640px) {
      .guest-nav__links { order: 3; flex-basis: 100%; overflow-x: auto; flex-wrap: nowrap; }
      .guest-nav__actions { margin-left: auto; }
      .page-header { align-items: flex-start; flex-direction: column; }
      .page-header .btn-primary { width: 100%; }
      .library-grid { grid-template-columns: minmax(0, 1fr); }
    }
  `],
})
export class GuestHomeComponent {
  constructor(private readonly router: Router) {}

  readonly showModal = signal(false);

  readonly cards: GuestCard[] = [
    {
      title: 'Agregar un servicio',
      description: 'Completa el formulario y conoce cómo publicar tu servicio. Para guardarlo necesitarás crear una cuenta.',
      cta: 'Comenzar',
      icon: 'mdi:briefcase-plus-outline',
      route: '/guest/provider-add-service',
    },
    {
      title: 'Mis servicios',
      description: 'Administra tus publicaciones y su disponibilidad desde tu cuenta de proveedor.',
      cta: 'Crear cuenta para continuar',
      icon: 'mdi:briefcase-outline',
      route: null,
    },
    {
      title: 'Reservas',
      description: 'Revisa solicitudes y organiza las reservas de tus clientes.',
      cta: 'Crear cuenta para continuar',
      icon: 'mdi:calendar-outline',
      route: null,
    },
    {
      title: 'Mensajes y perfil',
      description: 'Mantén tus conversaciones y datos de proveedor en un mismo lugar.',
      cta: 'Crear cuenta para continuar',
      icon: 'mdi:account-outline',
      route: null,
    },
    {
      title: 'Conocer Bappsearch',
      description: 'Revisa cómo funciona la plataforma para proveedores.',
      cta: 'Ver información',
      icon: 'mdi:information-outline',
      route: '/guest/provider',
    },
  ];

  goTo(path: string): void {
    this.router.navigate([path]);
  }

  register(): void {
    this.router.navigate(['/auth/login'], { queryParams: { tab: 'register', role: 'provider' } });
  }

  requireAccount(): void {
    this.showModal.set(true);
  }

  onCard(card: GuestCard): void {
    if (card.route) {
      this.goTo(card.route);
    } else {
      this.requireAccount();
    }
  }
}
