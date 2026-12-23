import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DEFAULT_AVATAR_URL } from '../../../../core/constants/default-avatar';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { AuthService } from '../../../../core/services/auth.service';
import { ProfileService } from '../../../../core/services/profile.service';
import { UserProfile } from '../../../../core/models/user.model';
import { CustomValidators } from '../../../../shared/validators/custom-validators';
import { ContentFilterService } from '../../../../shared/services/content-filter.service';
import { offensiveContentAsyncValidator } from '../../../../shared/validators/content-filter.validators';
import { formatChileanPhone } from '../../../../shared/utils/form-formatters';
import { ProductType, PaymentService } from '../../../../core/services/payment.service';
import { ModalService } from '../../../../core/services/modal.service';
import { PlatformLanguage, PlatformLanguageService } from '../../../../core/services/platform-language.service';
import { PlatformI18nService } from '../../../../core/services/platform-i18n.service';
import { TPipe } from '../../../../shared/pipes/t.pipe';
import { IconifyIconComponent } from '../../../../shared/components/iconify-icon/iconify-icon.component';
import { environment } from '../../../../../environments/environment';
import { parseUtcDate } from '../../../../shared/utils/date-utils';

export type DashView = 'overview' | 'edit' | 'config' | 'help' | 'payments';

interface ClientPlanTransaction {
  id: number;
  amount: number;
  currency: string;
  status: string;
  activated_at: string | null;
  expires_at: string | null;
  created_at: string;
  product: {
    name: string;
    duration_days: number;
  } | null;
}

@Component({
  selector: 'app-client-profile',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, TPipe, IconifyIconComponent],
  templateUrl: './client-profile.component.html',
  styleUrl: './client-profile.component.scss',
})
export class ClientProfileComponent implements OnInit {
  private readonly auth    = inject(AuthService);
  private readonly profile = inject(ProfileService);
  private readonly router  = inject(Router);
  private readonly route   = inject(ActivatedRoute);
  private readonly fb      = inject(FormBuilder);
  private readonly modal   = inject(ModalService);
  private readonly http    = inject(HttpClient);
  private readonly contentFilterService = inject(ContentFilterService);
  private readonly platformLanguage = inject(PlatformLanguageService);
  private readonly i18n = inject(PlatformI18nService);
  private readonly paymentSvc = inject(PaymentService);

  // ── Profile ────────────────────────────────────────────────────────
  user    = signal<UserProfile | null>(null);
  loading = signal(true);

  // ── Plan activo ────────────────────────────────────────────────────
  transactions = signal<ClientPlanTransaction[]>([]);
  transactionsLoading = signal(true);
  syncingPendingPayments = signal(false);

  completedTx = computed(() => this.transactions().filter(t => t.status === 'completed').length);
  pendingTx   = computed(() => this.transactions().filter(t => t.status === 'pending').length);
  cancelledTx = computed(() => this.transactions().filter(t => ['failed', 'refunded', 'expired'].includes(t.status)).length);

  // ── Active view ────────────────────────────────────────────────────
  activeView = signal<DashView>('overview');

  // ── Edit profile ───────────────────────────────────────────────────
  editLoading  = signal(false);
  editError    = signal('');
  editSuccess  = signal(false);
  paymentSuccess = signal(false);
  avatarPreview = signal<string | null>(null);
  private avatarFile: File | null = null;

  form = this.fb.group({
    full_name: ['', {
      validators: [Validators.required, Validators.minLength(3)],
      asyncValidators: [offensiveContentAsyncValidator(this.contentFilterService, 'profile')],
      updateOn: 'change',
    }],
    phone:     ['', CustomValidators.phone()],
    bio:       ['', {
      asyncValidators: [offensiveContentAsyncValidator(this.contentFilterService, 'profile')],
      updateOn: 'change',
    }],
  });

  // ── Settings ───────────────────────────────────────────────────────
  pwLoading = signal(false);
  pwError   = signal('');
  pwSuccess = signal(false);
  showPremiumModal = signal(false);
  readonly languages: Array<{ value: PlatformLanguage; labelKey: string }> = [
    { value: 'es', labelKey: 'lang.es' },
    { value: 'en', labelKey: 'lang.en' },
    { value: 'pt', labelKey: 'lang.pt' },
  ];
  readonly selectedLanguage = this.platformLanguage.language;

  showOldPassword = false;
  showNewPassword = false;
  showConfirmPassword = false;

  pwForm = this.fb.group({
    old_password:     ['', Validators.required],
    new_password:     ['', [Validators.required, Validators.minLength(8)]],
    confirm_password: ['', Validators.required],
  }, { validators: this._matchPasswords });

  // ──────────────────────────────────────────────────────────────────
  ngOnInit(): void {
    // Detectar si el pago fue exitoso
    this.route.queryParamMap.subscribe(params => {
      if (params.has('paymentSuccess')) {
        this.paymentSuccess.set(true);
        // Limpiar el queryParam después de 5 segundos
        setTimeout(() => this.paymentSuccess.set(false), 5000);
        // Remover el queryParam de la URL
        this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { paymentSuccess: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        }).catch(() => {}); // Ignorar errores de navegación
      }
    });

    const stored = this.auth.currentProfile();
    if (stored) {
      this.user.set(stored);
      this.loading.set(false);
      this._patchForm(stored);
    }
    this.profile.getMe().subscribe({
      next: (p) => { this.user.set(p); this.loading.set(false); this._patchForm(p); },
      error: ()  => this.loading.set(false),
    });

    this.loadTransactions();
  }

  private loadTransactions(): void {
    this.transactionsLoading.set(true);
    this.http.get<ClientPlanTransaction[]>(`${environment.apiUrl}/transactions/me`).subscribe({
      next: (txs) => { this.transactions.set(txs); this.transactionsLoading.set(false); },
      error: () => { this.transactions.set([]); this.transactionsLoading.set(false); },
    });
  }

  /**
   * Reconciliación manual: pide al backend revisar en Mercado Pago el estado
   * real de los pagos PENDING del cliente y activar el beneficio si ya
   * fueron aprobados (respaldo para cuando el webhook no alcanzó a procesar
   * la notificación).
   */
  syncPendingPayments(): void {
    if (this.syncingPendingPayments()) return;
    this.syncingPendingPayments.set(true);
    this.paymentSvc.syncMercadoPagoPending().subscribe({
      next: () => { this.syncingPendingPayments.set(false); this.loadTransactions(); },
      error: () => this.syncingPendingPayments.set(false),
    });
  }

  /** Plan activo: última transacción completed con expires_at en el futuro */
  get activePlan(): ClientPlanTransaction | null {
    const now = Date.now();
    return this.transactions().find(
      t => t.status === 'completed' && t.expires_at && (parseUtcDate(t.expires_at)?.getTime() ?? 0) > now
    ) ?? null;
  }

  /** Días restantes hasta vencimiento */
  remainingDays(expiresAt: string): number {
    const expires = parseUtcDate(expiresAt);
    if (!expires) return 0;
    return Math.max(0, Math.ceil((expires.getTime() - Date.now()) / 86_400_000));
  }

  statusLabel(status: string): string {
    const map: Record<string, string> = {
      completed: 'Activo', pending: 'Pendiente', failed: 'Fallido',
      refunded: 'Reembolsado', expired: 'Vencido'
    };
    return map[status] ?? status;
  }

  statusClass(status: string): string {
    const map: Record<string, string> = {
      completed: 'badge-success', pending: 'badge-warning',
      failed: 'badge-danger', refunded: 'badge-secondary', expired: 'badge-gray'
    };
    return map[status] ?? 'badge-gray';
  }

  // ── View switching ─────────────────────────────────────────────────
  showView(view: DashView): void {
    this.activeView.set(view);
    this.editError.set('');
    this.editSuccess.set(false);
    this.pwError.set('');
    this.pwSuccess.set(false);
  }

  // ── Edit profile ───────────────────────────────────────────────────
  onPhoneInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const fmt   = formatChileanPhone(input.value);
    input.value = fmt;
    this.form.get('phone')?.setValue(fmt, { emitEvent: false });
  }

  getAvatarSrc(): string {
    const profile = this.user();
    return profile?.avatar || profile?.avatar_url || profile?.picture || DEFAULT_AVATAR_URL;
  }

  handleAvatarError(event: Event): void {
    const image = event.target as HTMLImageElement | null;
    if (!image) return;
    if (image.dataset['fallbackApplied'] === 'true' || image.src === DEFAULT_AVATAR_URL) {
      image.style.display = 'none';
      return;
    }
    image.dataset['fallbackApplied'] = 'true';
    image.src = DEFAULT_AVATAR_URL;
  }

  onAvatarChange(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.avatarFile = file;
    const reader = new FileReader();
    reader.onload = e => this.avatarPreview.set(e.target?.result as string);
    reader.readAsDataURL(file);
  }

  async submitProfile(): Promise<void> {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    if (this.form.pending) { this.form.markAllAsTouched(); return; }

    const confirmed = await this.modal.confirm(
      '¿Deseas guardar los cambios en tu perfil?',
      'Confirmar cambios',
      'Guardar'
    );
    if (!confirmed) return;

    this.editLoading.set(true);
    this.editError.set('');

    const save = () => {
      this.profile.updateMe(this.form.value as any).subscribe({
        next: async () => {
          this.editLoading.set(false);
          this.editSuccess.set(true);
          setTimeout(() => this.editSuccess.set(false), 3000);
          await this.modal.success('Tu perfil se actualizó correctamente.', 'Perfil actualizado');
        },
        error: (err) => {
          this.editLoading.set(false);
          this.editError.set(err?.error?.detail ?? this.i18n.t('profile.errorUpdating'));
        },
      });
    };

    if (this.avatarFile) {
      this.profile.uploadAvatar(this.avatarFile).subscribe({
        next: (res) => { this.form.patchValue({ ...(this.form.value as any), avatar: res.avatar_url }); save(); },
        error: ()   => save(),
      });
    } else {
      save();
    }
  }

  // ── Settings ───────────────────────────────────────────────────────
  togglePasswordVisibility(field: 'old' | 'new' | 'confirm'): void {
    if (field === 'old') {
      this.showOldPassword = !this.showOldPassword;
      return;
    }
    if (field === 'new') {
      this.showNewPassword = !this.showNewPassword;
      return;
    }
    this.showConfirmPassword = !this.showConfirmPassword;
  }

  async changePassword(): Promise<void> {
    if (this.pwForm.invalid) { this.pwForm.markAllAsTouched(); return; }
    const { old_password, new_password } = this.pwForm.value;
    if (new_password !== this.pwForm.get('confirm_password')?.value) {
      this.pwError.set(this.i18n.t('settings.password.error.mismatch')); return;
    }

    const confirmed = await this.modal.confirm(
      '¿Deseas cambiar tu contraseña? Deberás iniciar sesión nuevamente.',
      'Confirmar cambio de contraseña',
      'Cambiar'
    );
    if (!confirmed) return;

    this.pwLoading.set(true);
    this.pwError.set('');
    this.profile.changePassword(old_password!, new_password!).subscribe({
      next: async () => {
        this.pwLoading.set(false);
        this.pwSuccess.set(true);
        this.pwForm.reset();
        await this.modal.success('Tu contraseña se cambió correctamente. Inicia sesión nuevamente.', 'Contraseña actualizada');
        this.auth.logout();
      },
      error: (err) => {
        this.pwLoading.set(false);
        this.pwError.set(err?.error?.detail ?? this.i18n.t('profile.errorChangePassword'));
      },
    });
  }

  onLanguageChange(value: string): void {
    if (value === 'es' || value === 'en' || value === 'pt') {
      this.platformLanguage.setLanguage(value);
    }
  }

  /** true si el cliente autenticado tiene un plan premium activo */
  readonly hasPremium = computed(() => {
    const currentUser = this.auth.currentUser();
    const profile = this.auth.currentProfile();
    return Boolean(currentUser?.has_premium || profile?.has_premium);
  });

  // ── External ───────────────────────────────────────────────────────
  goToPayment(productType: ProductType = 'CLIENT_UNLOCK_30'): void {
    this.router.navigate(['/payment'], {
      state: {
        product_type: productType,
        returnTo: '/client/tabs/profile'
      }
    });
  }

  openPremiumModal(): void {
    // Evita reabrir el flujo de compra si ya hay un plan activo (el backend
    // igualmente lo bloquearía con 409, pero así no se le ofrece la opción).
    if (this.hasPremium()) return;
    this.showPremiumModal.set(true);
  }
  closePremiumModal(): void { this.showPremiumModal.set(false); }
  choosePremiumPlan(productType: ProductType): void {
    this.closePremiumModal();
    this.goToPayment(productType);
  }
  goToPrivacy(): void { this.router.navigate(['/privacy']); }
  goToTerms():   void { this.router.navigate(['/terms']); }

  async inviteFriends(): Promise<void> {
    const user = this.auth.currentUser();
    if (!user?.id) return;
    const inviteUrl = `https://bapp.app/invite/${user.id}`;
    const shareData = {
      title: this.i18n.t('profile.inviteTitle'),
      text: this.i18n.t('profile.inviteText'),
      url: inviteUrl,
    };
    if (navigator.share && navigator.canShare?.(shareData)) {
      try { await navigator.share(shareData); } catch { /* cancelled */ }
    } else {
      try {
        await navigator.clipboard.writeText(inviteUrl);
        await this.modal.success(this.i18n.t('profile.linkCopied'));
      }
      catch {
        await this.modal.error(this.i18n.t('profile.errorCopyLink'));
      }
    }
  }

  async goLogout(): Promise<void> {
    const confirmed = await this.modal.confirm(
      this.i18n.t('profile.logoutConfirmBody'),
      this.i18n.t('nav.logout'),
      this.i18n.t('nav.logout')
    );

    if (confirmed) {
      this.auth.logout();
      this.router.navigate(['/auth/login']);
    }
  }

  // ── Private helpers ────────────────────────────────────────────────
  private _patchForm(p: UserProfile): void {
    this.form.patchValue({ full_name: p.full_name, phone: p.phone ?? '', bio: p.bio ?? '' });
    if (p.avatar) this.avatarPreview.set(p.avatar);
  }

  private _matchPasswords(group: any) {
    const pw  = group.get('new_password')?.value;
    const cpw = group.get('confirm_password')?.value;
    return pw === cpw ? null : { mismatch: true };
  }
}
