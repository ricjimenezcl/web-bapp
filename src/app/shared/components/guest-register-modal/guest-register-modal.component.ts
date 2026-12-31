import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TPipe } from '../../pipes/t.pipe';
import { IconifyIconComponent } from '../iconify-icon/iconify-icon.component';

/** Modal que invita al invitado a crear una cuenta (o iniciar sesión). */
@Component({
  selector: 'app-guest-register-modal',
  standalone: true,
  imports: [TPipe, IconifyIconComponent],
  template: `
    <button type="button" class="guest-modal-backdrop" (click)="closed.emit()" [attr.aria-label]="'common.closeModal' | t"></button>
    <dialog open class="guest-modal" aria-modal="true" [attr.aria-label]="'search.guestCreateAccountTitle' | t">
      <div class="guest-modal__icon">
        <app-iconify-icon icon="mdi:account-outline" aria-hidden="true"></app-iconify-icon>
      </div>
      <h3 class="guest-modal__title">{{ 'search.guestCreateAccountTitle' | t }}</h3>
      <p class="guest-modal__sub">{{ 'search.guestCreateAccountSub' | t }}</p>
      <div class="guest-modal__actions">
        <button type="button" class="guest-modal__btn-primary" (click)="goTo('register')">
          {{ 'search.createFreeAccount' | t }}
        </button>
        <button type="button" class="guest-modal__btn-secondary" (click)="goTo('login')">
          {{ 'runtime.alreadyAccountLogin' | t }}
        </button>
      </div>
      <button type="button" class="guest-modal__close" (click)="closed.emit()" [attr.aria-label]="'common.close' | t">
        <app-iconify-icon icon="mdi:close" aria-hidden="true"></app-iconify-icon>
      </button>
    </dialog>
  `,
  styles: [`
    .guest-modal-backdrop {
      position: fixed; inset: 0; width: 100%; height: 100%;
      background: rgba(0, 0, 0, 0.65); backdrop-filter: blur(4px);
      z-index: 900; border: none; cursor: pointer;
    }
    .guest-modal {
      position: fixed; inset: 0; margin: auto; z-index: 901;
      width: min(92vw, 400px); height: fit-content;
      background: var(--bapp-bg-base);
      color: var(--bapp-text-primary);
      border: 1px solid rgb(var(--bapp-ch-success) / 0.2);
      border-radius: var(--bapp-radius-xl);
      padding: 32px 24px 24px;
      display: flex; flex-direction: column; align-items: center; gap: 12px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
    }
    .guest-modal__close {
      position: absolute; top: 14px; right: 14px;
      background: transparent; border: none; cursor: pointer; padding: 4px;
      display: flex; align-items: center; justify-content: center;
      color: var(--bapp-text-secondary); border-radius: var(--bapp-radius-sm);
    }
    .guest-modal__close:hover { color: var(--bapp-text-primary); }
    .guest-modal__close app-iconify-icon { font-size: 18px; }
    .guest-modal__icon {
      width: 56px; height: 56px; border-radius: var(--bapp-radius-lg);
      background: rgb(var(--bapp-ch-success) / 0.12);
      border: 1px solid rgb(var(--bapp-ch-success) / 0.25);
      display: flex; align-items: center; justify-content: center;
      color: var(--bapp-green-400); margin-bottom: 4px;
    }
    .guest-modal__icon app-iconify-icon { font-size: 28px; }
    .guest-modal__title {
      font-size: var(--bapp-text-lg); font-weight: var(--bapp-font-bold);
      text-align: center; margin: 0;
    }
    .guest-modal__sub {
      font-size: var(--bapp-text-sm); color: var(--bapp-text-secondary);
      text-align: center; line-height: 1.55; margin: 0 0 8px;
    }
    .guest-modal__actions { display: flex; flex-direction: column; gap: 10px; width: 100%; margin-top: 4px; }
    .guest-modal__btn-primary {
      width: 100%; padding: 12px 16px; border: none; cursor: pointer;
      background: var(--bapp-green-400); color: var(--bapp-bg-base);
      border-radius: var(--bapp-radius-md);
      font-size: var(--bapp-text-sm); font-weight: var(--bapp-font-bold);
    }
    .guest-modal__btn-primary:hover { opacity: 0.88; }
    .guest-modal__btn-secondary {
      width: 100%; padding: 11px 16px; cursor: pointer; background: transparent;
      border: 1px solid var(--bapp-border); border-radius: var(--bapp-radius-md);
      color: var(--bapp-text-secondary);
      font-size: var(--bapp-text-sm); font-weight: var(--bapp-font-medium);
    }
    .guest-modal__btn-secondary:hover { border-color: var(--bapp-border-medium); color: var(--bapp-text-primary); }
  `],
})
export class GuestRegisterModalComponent {
  private readonly router = inject(Router);

  @Input() role: 'client' | 'provider' = 'client';
  @Output() closed = new EventEmitter<void>();

  goTo(tab: 'register' | 'login'): void {
    this.router.navigate(['/auth/login'], {
      queryParams: tab === 'register' ? { tab, role: this.role } : { tab },
    });
  }
}
