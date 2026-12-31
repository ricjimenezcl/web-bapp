import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { TPipe } from '../../shared/pipes/t.pipe';
import { IconifyIconComponent } from '../../shared/components/iconify-icon/iconify-icon.component';
import { GuestRegisterModalComponent } from '../../shared/components/guest-register-modal/guest-register-modal.component';

/** Shell con tabs para modo invitado, sin dashboard. */
@Component({
  selector: 'app-guest-tabs',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterOutlet, TPipe, IconifyIconComponent, GuestRegisterModalComponent],
  template: `
    <div class="guest-shell">
      <header class="guest-header">
        <div class="guest-header__inner">
          <button type="button" class="guest-mobile-menu" (click)="toggleSidebar()" aria-label="Abrir menú">
            <svg class="text-2xl" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"/></svg>
          </button>

          <a [routerLink]="clientMode() ? '/guest/categories' : '/guest/provider'" class="guest-brand">
            <div class="guest-brand__mark">
              <img src="https://res.cloudinary.com/dghwotofx/image/upload/f_auto,q_auto,w_320,c_limit/v1774563936/logo_gsgyrf.png"
                   alt="Logo Bappsearch" />
            </div>
            <img src="https://res.cloudinary.com/dghwotofx/image/upload/v1774563936/titulo_bycrju.png"
                 alt="Bappsearch" class="guest-brand__title" />
          </a>

          @if (clientMode()) {
            <button type="button" class="guest-search" (click)="goToCategories()">
              <app-iconify-icon icon="mdi:magnify" aria-hidden="true"></app-iconify-icon>
              <span>{{ 'nav.newSearch' | t }}</span>
            </button>
          }

          <nav class="guest-nav" aria-label="Navegación invitado">
            @if (clientMode()) {
              <button type="button" class="guest-nav__link" (click)="goToCategories()">
                <app-iconify-icon icon="mdi:home" aria-hidden="true"></app-iconify-icon><span>Inicio</span>
              </button>
              <button type="button" class="guest-nav__link" (click)="goToProviders()">
                <app-iconify-icon icon="mdi:hammer-wrench" aria-hidden="true"></app-iconify-icon><span>{{ 'nav.providers' | t }}</span>
              </button>
              <button type="button" class="guest-nav__link" (click)="requireAccount('Reservas')">
                <app-iconify-icon icon="mdi:calendar-star" aria-hidden="true"></app-iconify-icon><span>{{ 'nav.bookings' | t }}</span>
              </button>
              <button type="button" class="guest-nav__link" (click)="requireAccount('Mensajes')">
                <app-iconify-icon icon="mdi:message-text-outline" aria-hidden="true"></app-iconify-icon><span>{{ 'nav.messages' | t }}</span>
              </button>
              <button type="button" class="guest-nav__link" (click)="requireAccount('Perfil')">
                <app-iconify-icon icon="mdi:account-outline" aria-hidden="true"></app-iconify-icon><span>{{ 'nav.myProfile' | t }}</span>
              </button>
            } @else {
              <button type="button" class="guest-nav__link" (click)="goToProviderLanding()">
                <app-iconify-icon icon="mdi:home" aria-hidden="true"></app-iconify-icon><span>{{ 'nav.home' | t }}</span>
              </button>
              <button type="button" class="guest-nav__link" (click)="goToProviderDashboard()">
                <app-iconify-icon icon="mdi:view-dashboard-outline" aria-hidden="true"></app-iconify-icon><span>Panel</span>
              </button>
              <button type="button" class="guest-nav__link" (click)="requireAccount('Mis servicios')">
                <app-iconify-icon icon="mdi:briefcase-outline" aria-hidden="true"></app-iconify-icon><span>{{ 'nav.services' | t }}</span>
              </button>
              <button type="button" class="guest-nav__link" (click)="requireAccount('Reservas')">
                <app-iconify-icon icon="mdi:calendar-star" aria-hidden="true"></app-iconify-icon><span>{{ 'nav.bookings' | t }}</span>
              </button>
              <button type="button" class="guest-nav__link" (click)="requireAccount('Mensajes')">
                <app-iconify-icon icon="mdi:chat-outline" aria-hidden="true"></app-iconify-icon><span>{{ 'nav.messages' | t }}</span>
              </button>
              <button type="button" class="guest-nav__link" (click)="requireAccount('Perfil')">
                <app-iconify-icon icon="mdi:account-outline" aria-hidden="true"></app-iconify-icon><span>{{ 'nav.myProfile' | t }}</span>
              </button>
            }
          </nav>

          <div class="guest-auth-actions">
            <button type="button" class="guest-auth-secondary" (click)="goToLogin()">Iniciar sesión</button>
            <button type="button" class="guest-auth-primary" (click)="goToRegister()">Crear cuenta</button>
          </div>
        </div>
      </header>

      @if (sidebarOpen()) {
        <button type="button" class="guest-drawer-backdrop" (click)="closeSidebar()" aria-label="Cerrar menú"></button>
      }
      <aside class="guest-drawer" [class.guest-drawer--open]="sidebarOpen()" aria-label="Menú móvil invitado">
        <div class="guest-drawer__header">
          <strong>Bappsearch</strong>
          <button type="button" (click)="closeSidebar()" aria-label="Cerrar menú"><app-iconify-icon icon="mdi:close"></app-iconify-icon></button>
        </div>
        <nav>
          @if (clientMode()) {
            <button type="button" (click)="goToCategories(); closeSidebar()"><app-iconify-icon icon="mdi:home"></app-iconify-icon>Inicio</button>
            <button type="button" (click)="goToProviders(); closeSidebar()"><app-iconify-icon icon="mdi:hammer-wrench"></app-iconify-icon>Proveedores</button>
            <button type="button" (click)="requireAccount('Reservas'); closeSidebar()"><app-iconify-icon icon="mdi:calendar-star"></app-iconify-icon>Reservas</button>
            <button type="button" (click)="requireAccount('Mensajes'); closeSidebar()"><app-iconify-icon icon="mdi:message-text-outline"></app-iconify-icon>Mensajes</button>
            <button type="button" (click)="requireAccount('Perfil'); closeSidebar()"><app-iconify-icon icon="mdi:account-outline"></app-iconify-icon>Perfil</button>
          } @else {
            <button type="button" (click)="goToProviderLanding(); closeSidebar()"><app-iconify-icon icon="mdi:home"></app-iconify-icon>Inicio</button>
            <button type="button" (click)="goToProviderDashboard(); closeSidebar()"><app-iconify-icon icon="mdi:view-dashboard-outline"></app-iconify-icon>Panel</button>
            <button type="button" (click)="requireAccount('Mis servicios'); closeSidebar()"><app-iconify-icon icon="mdi:briefcase-outline"></app-iconify-icon>Mis servicios</button>
            <button type="button" (click)="requireAccount('Reservas'); closeSidebar()"><app-iconify-icon icon="mdi:calendar-star"></app-iconify-icon>Reservas</button>
            <button type="button" (click)="requireAccount('Mensajes'); closeSidebar()"><app-iconify-icon icon="mdi:chat-outline"></app-iconify-icon>Mensajes</button>
            <button type="button" (click)="requireAccount('Perfil'); closeSidebar()"><app-iconify-icon icon="mdi:account-outline"></app-iconify-icon>Perfil</button>
          }
        </nav>
      </aside>

      <main class="guest-content"><router-outlet /></main>
    </div>

    @if (showModal()) {
      <app-guest-register-modal [role]="clientMode() ? 'client' : 'provider'" (closed)="showModal.set(false)" />
    }
  `,
  styles: [`
    :host { display: block; min-height: 100vh; }
    .guest-shell { min-height: 100vh; display:flex; flex-direction:column; background: var(--bapp-bg-base); }
    .guest-header { position:sticky; top:0; z-index:100; height:64px; border-bottom:1px solid var(--bapp-border); background:var(--bapp-surface-base,var(--bapp-bg-base)); }
    .guest-header__inner { height:64px; max-width:1280px; margin:auto; display:flex; align-items:center; gap:12px; padding:0 16px; }
    .guest-mobile-menu { display:none; width:40px; height:40px; border:0; background:transparent; color:var(--bapp-text-secondary); }
    .guest-brand { display:flex; align-items:center; gap:8px; text-decoration:none; flex-shrink:0; }
    .guest-brand__mark { width:36px;height:36px;overflow:hidden;display:flex;align-items:center;justify-content:center; }
    .guest-brand__mark img{width:100%;height:100%;object-fit:contain}.guest-brand__title{height:20px}
    .guest-search { display:flex; align-items:center; gap:8px; height:40px; padding:0 16px; border-radius:999px; border:1px solid var(--bapp-border); background:var(--bapp-surface-card); color:var(--bapp-text-secondary); }
    .guest-nav { display:flex; align-items:center; gap:4px; flex:1; margin-left:8px; }
    .guest-nav__link { height:40px; display:flex;align-items:center;gap:6px;border:0;border-radius:999px;padding:0 10px;background:transparent;color:var(--bapp-text-secondary);font-size:var(--bapp-text-sm);cursor:pointer; }
    .guest-nav__link:hover { color:var(--bapp-text-primary);background:rgb(var(--bapp-ch-primary)/.08); }
    .guest-auth-actions { display:flex; gap:8px; flex-shrink:0; }.guest-auth-actions button{height:40px;border-radius:999px;padding:0 14px;font-weight:600}.guest-auth-secondary{background:transparent;border:1px solid var(--bapp-border);color:var(--bapp-text-primary)}.guest-auth-primary{border:0;background:var(--bapp-gradient-primary);color:var(--bapp-color-on-primary)}
    .guest-content { flex:1; min-height:0; }.guest-drawer,.guest-drawer-backdrop{display:none}
    @media(max-width:1024px){.guest-nav__link{padding:0 8px}.guest-nav__link span{display:none}.guest-search{margin-left:auto}.guest-auth-actions{display:none}}
    @media(max-width:767px){.guest-mobile-menu{display:flex;align-items:center;justify-content:center}.guest-brand__title,.guest-nav,.guest-search{display:none}.guest-header__inner{justify-content:flex-start}.guest-brand{margin-right:auto}.guest-auth-actions{display:flex}.guest-auth-secondary{display:none}.guest-drawer-backdrop{display:block;position:fixed;inset:64px 0 0;z-index:70;border:0;background:rgba(0,0,0,.55)}.guest-drawer{display:flex;position:fixed;z-index:71;left:0;top:64px;bottom:0;width:280px;background:var(--bapp-surface-card);border-right:1px solid var(--bapp-border);transform:translateX(-100%);transition:.25s;flex-direction:column}.guest-drawer--open{transform:translateX(0)}.guest-drawer__header{height:64px;display:flex;align-items:center;justify-content:space-between;padding:0 16px;border-bottom:1px solid var(--bapp-border)}.guest-drawer__header button{border:0;background:transparent;color:var(--bapp-text-primary)}.guest-drawer nav{display:flex;flex-direction:column;padding:12px}.guest-drawer nav button{height:48px;border:0;border-radius:10px;background:transparent;color:var(--bapp-text-primary);display:flex;align-items:center;gap:10px;padding:0 12px}}
  `]
})
export class GuestTabsComponent {
  private readonly router = inject(Router);
  readonly showModal = signal(false);
  readonly sidebarOpen = signal(false);

  clientMode = signal(!this.isProviderModeUrl(this.router.url));

  constructor() {
    this.clientMode.set(!this.isProviderModeUrl(this.router.url));
    if (!this.clientMode()) localStorage.setItem('bapp_user_role', 'provider');
    this.router.events.subscribe(() => {
      const providerMode = this.isProviderModeUrl(this.router.url);
      this.clientMode.set(!providerMode);
      if (providerMode) localStorage.setItem('bapp_user_role', 'provider');
    });
  }

  private isProviderModeUrl(url: string): boolean {
    return url === '/guest/provider'
      || url.startsWith('/guest/provider/')
      || url.startsWith('/guest/provider-dashboard')
      || url.startsWith('/guest/provider-add-service');
  }

  toggleSidebar(): void { this.sidebarOpen.update(v => !v); }
  closeSidebar(): void { this.sidebarOpen.set(false); }
  requireAccount(section: string): void { this.showModal.set(true); }
  goToCategories(): void { this.router.navigate(['/guest/categories']); }
  goToProviders(): void { this.router.navigate(['/guest/service-search']); }
  goToProviderLanding(): void { this.router.navigate(['/guest/provider']); }
  goToProviderDashboard(): void { this.router.navigate(['/guest/provider-dashboard']); }
  goToLogin(): void { this.router.navigate(['/auth/login'], { queryParams: { tab: 'login' } }); }
  goToRegister(): void {
    this.router.navigate(['/auth/login'], {
      queryParams: { tab: 'register', role: this.clientMode() ? 'client' : 'provider' },
    });
  }
}
