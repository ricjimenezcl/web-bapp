import { Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DEFAULT_AVATAR_URL } from '../../../../core/constants/default-avatar';
import { RouterLink, Router, NavigationEnd } from '@angular/router';
import { Subject, filter, takeUntil } from 'rxjs';
import { ProviderService } from '../../../../core/services/provider.service';
import { ProviderProfile, ProviderStats } from '../../../../core/models/provider.model';
import { Review } from '../../../../core/models/review.model';
import { ReviewService } from '../../../../core/services/review.service';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../../../environments/environment';
import { ServiceViewersComponent } from '../../components/service-viewers/service-viewers.component';
import { IconifyIconComponent } from '../../../../shared/components/iconify-icon/iconify-icon.component';

@Component({
  selector: 'app-provider-home',
  standalone: true,
  imports: [CommonModule, RouterLink, ServiceViewersComponent, IconifyIconComponent],
  templateUrl: './provider-home.component.html',
  styleUrl: './provider-home.component.scss',
})
export class ProviderHomeComponent implements OnInit, OnDestroy {
  readonly defaultAvatar = DEFAULT_AVATAR_URL;

  private readonly providerSvc = inject(ProviderService);
  private readonly reviewSvc   = inject(ReviewService);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroy$ = new Subject<void>();
  private readonly onWindowFocus = (): void => {
    this.refreshDashboardStats();
  };
  private readonly onVisibilityChange = (): void => {
    if (document.visibilityState === 'visible') {
      this.refreshDashboardStats();
    }
  };

  stats = signal<ProviderStats | null>(null);
  profile = signal<ProviderProfile | null>(null);
  validationStatus = signal<string>('not_submitted');
  loading = signal(true);
  showVerificationAlert = signal(false);
  verificationMessage = signal('');
  isProfileIncomplete = signal(false);
  missingFields = signal<string[]>([]);
  showViewers = signal(false);

  reviews         = signal<Review[]>([]);
  showReviews     = signal(false);
  reviewsLoading  = signal(false);

  ngOnInit(): void {
    this.loadProfileAndStats();
    this.setupStatsRefresh();
  }

  ngOnDestroy(): void {
    window.removeEventListener('focus', this.onWindowFocus);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.destroy$.next();
    this.destroy$.complete();
  }

  private setupStatsRefresh(): void {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntil(this.destroy$)
      )
      .subscribe((event) => {
        if (event.urlAfterRedirects.includes('/provider/tabs/home')) {
          this.refreshDashboardStats();
        }
      });

    window.addEventListener('focus', this.onWindowFocus);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private refreshDashboardStats(): void {
    if (!this.profile()) return;
    this.loadStats();
  }

  private loadProfileAndStats(): void {
    // Intentar cargar el perfil
    this.providerSvc.getMyProfile().pipe(takeUntil(this.destroy$)).subscribe({
      next: (p) => {
        this.profile.set(p);
        this.isProfileIncomplete.set(false);
        this.checkProfileCompletion(p);
        this.loadStats();
        this.checkValidationStatus();
        this.loadReviews(p.id);
      },
      error: (error) => {
        if (error.status === 404) {
          this.handleIncompleteProfile();
        } else {
          this.loading.set(false);
          // Incluso si hay error, si no es 404 intentamos ver validación
          this.checkValidationStatus();
        }
      }
    });
  }

  private handleIncompleteProfile(): void {
    this.loading.set(false);
    this.isProfileIncomplete.set(true);
    this.profile.set(null);
    this.missingFields.set(['Información básica del perfil', 'RUN (RUT)', 'Teléfono', 'Configuración de servicios']);
    
    // Si no tiene perfil, la verificación es obligatoria y prioritaria
    this.validationStatus.set('not_submitted');
    this.verificationMessage.set('Para comenzar a recibir clientes, primero debes completar tu perfil y verificar tu identidad.');
    this.showVerificationAlert.set(true);
  }

  private checkProfileCompletion(profile: ProviderProfile): void {
    const missing: string[] = [];
    if (!profile.run) missing.push('RUN (RUT)');
    if (!profile.phone) missing.push('Teléfono');
    
    this.missingFields.set(missing);
    this.isProfileIncomplete.set(missing.length > 0);
  }

  private loadStats(): void {
    this.providerSvc.getMyStats().pipe(takeUntil(this.destroy$)).subscribe({
      next: (s) => { this.stats.set(s); this.loading.set(false); },
      error: () => this.loading.set(false)
    });
  }

  private checkValidationStatus(): void {
    this.http.get<{status: string}>(`${environment.apiUrl}/providers/validation/status`).pipe(takeUntil(this.destroy$)).subscribe({
      next: (v) => {
        this.validationStatus.set(v.status);
        if (v.status !== 'approved') {
          this.showVerificationWarning(v.status);
        } else {
          this.showVerificationAlert.set(false);
        }
      },
      error: (err) => {
        // Si no hay perfil, el endpoint de validación podría dar 404 también
        if (err.status === 404) {
          this.validationStatus.set('not_submitted');
        }
      }
    });
  }

  private showVerificationWarning(status: string): void {
    let message = 'Debes realizar la verificación de identidad para poder publicar servicios.';
    
    if (status === 'pending') {
      message = 'Para operar debes validar tu identidad. Sin ella no podrás publicar servicios ni recibir clientes.';
    } else if (status === 'rejected') {
      message = 'Tu verificación fue rechazada. Por favor, revisa tus documentos y reintenta.';
    } else if (status === 'not_submitted') {
      message = 'Verifica tu identidad para poder recibir clientes y pagos.';
    }

    this.verificationMessage.set(message);
    this.showVerificationAlert.set(true);
  }

  goToVerifyIdentity(): void {
    this.showVerificationAlert.set(false);
    this.router.navigate(['/auth/verify-identity']);
  }

  goToCompleteProfile(): void {
    this.router.navigate(['/provider/account-info']);
  }

  dismissVerificationAlert(): void {
    this.showVerificationAlert.set(false);
  }

  openServiceViewers(): void {
    this.refreshDashboardStats();
    this.showViewers.set(true);
  }

  openReviews(): void {
    this.showReviews.set(true);
  }

  private loadReviews(providerId: number): void {
    this.reviewsLoading.set(true);
    this.reviewSvc.getProviderReviews(providerId).pipe(takeUntil(this.destroy$)).subscribe({
      next: (r) => { this.reviews.set(r); this.reviewsLoading.set(false); },
      error: () => this.reviewsLoading.set(false)
    });
  }

  greeting(): string {
    const h = new Date().getHours();
    if (h < 12) return 'Buenos días';
    if (h < 18) return 'Buenas tardes';
    return 'Buenas noches';
  }

  getFirstName(): string {
    const name = this.profile()?.full_name || '';
    return name.split(' ')[0];
  }

  handleAvatarError(event: Event): void {
    const image = event.target as HTMLImageElement | null;
    if (!image) return;

    if (image.dataset['fallbackApplied'] === 'true') {
      image.style.display = 'none';
      return;
    }

    image.dataset['fallbackApplied'] = 'true';
    image.src = this.defaultAvatar;
  }
}