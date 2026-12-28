import { Component, inject, signal, computed, OnInit, OnDestroy, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { DEFAULT_AVATAR_URL } from '../../../../core/constants/default-avatar';
import { RouterLink, ActivatedRoute, Router } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged, switchMap, of, forkJoin, takeUntil, catchError, firstValueFrom, timer } from 'rxjs';
import { ProviderService } from '../../../../core/services/provider.service';
import { BookingService } from '../../../../core/services/booking.service';
import { ChatService } from '../../../../core/services/chat.service';
import { ReviewService } from '../../../../core/services/review.service';
import { GeoapifyService, AddressSuggestion } from '../../../../core/services/geoapify.service';
import { SearchStateService } from '../../../../core/services/search-state.service';
import { ContactLimitService } from '../../../../core/services/contact-limit.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ProviderProfile, ServiceProvider, ProviderWorkingHours } from '../../../../core/models/provider.model';
import { Review } from '../../../../core/models/review.model';
import { ModalService } from '../../../../core/services/modal.service';
import { ReportService, ReportType, REPORT_TYPE_LABELS } from '../../../../core/services/report.service';
import { ContentFilterService } from '../../../../shared/services/content-filter.service';
import { IconifyIconComponent } from '../../../../shared/components/iconify-icon/iconify-icon.component';
import { GuestRegisterModalComponent } from '../../../../shared/components/guest-register-modal/guest-register-modal.component';
import { BlockButtonComponent } from '../../../../shared/components/block-button/block-button.component';
import { chatUnavailable } from '../../../../core/services/chat-availability';

interface CalendarDay {
  dateStr: string;      // YYYY-MM-DD
  dayLabel: string;     // "lun.", "mar.", …
  dayNum: number;       // 1-31
  monthLabel: string;   // "mar.", "abr.", …
  isActive: boolean;    // el proveedor trabaja ese día
  isSelected: boolean;  // día actualmente seleccionado
}

@Component({
  selector: 'app-provider-info',
  standalone: true,
  imports: [CommonModule, RouterLink, IconifyIconComponent, GuestRegisterModalComponent, BlockButtonComponent],
  templateUrl: './provider-info.component.html',
  styleUrl: './provider-info.component.scss',
  schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class ProviderInfoComponent implements OnInit, OnDestroy {
  private readonly route        = inject(ActivatedRoute);
  private readonly router       = inject(Router);
  private readonly location     = inject(Location);
  private readonly searchState  = inject(SearchStateService);
  private readonly providerSvc = inject(ProviderService);
  private readonly bookingSvc  = inject(BookingService);
  private readonly chatSvc     = inject(ChatService);
  private readonly reviewSvc   = inject(ReviewService);
  private readonly geoapify    = inject(GeoapifyService);
  readonly contactLimit        = inject(ContactLimitService);
  private readonly auth        = inject(AuthService);
  private readonly modal       = inject(ModalService);
  private readonly reportSvc   = inject(ReportService);
  private readonly contentFilterService = inject(ContentFilterService);
  private readonly destroy$    = new Subject<void>();

  // ── Datos del proveedor ──────────────────────────────────────────────────
  provider    = signal<ProviderProfile | null>(null);
  services    = signal<ServiceProvider[]>([]);
  reviews     = signal<Review[]>([]);
  loading     = signal(true);

  // ── Tabs ─────────────────────────────────────────────────────────────────
  activeTab = signal<'profile' | 'reviews' | 'contact'>('profile');

  // ── Booking modal ────────────────────────────────────────────────────────
  bookingOpen      = signal(false);
  bookingLoading   = signal(false);
  bookingAttempted = signal(false);
  selectedService  = signal<ServiceProvider | null>(null);
  selectedDate     = signal('');
  selectedSlot     = signal('');

  // ── Calendar (working hours) ─────────────────────────────────────────────
  hoursLoaded  = signal(false);
  calendarDays = signal<CalendarDay[]>([]);
  providerWH   = signal<ProviderWorkingHours[]>([]);

  // ── Slots con estado disponible/ocupado ──────────────────────────────────
  allSlots      = signal<{ time: string; available: boolean }[]>([]);
  isLoadingTimes = signal(false);

  // ── Ubicación ───────────────────────────────────────────────────────────
  userLocation       = signal<{ lat: number; lng: number } | null>(null);
  showLocationPrompt = signal(false);

  // ── Autocompletado de dirección ──────────────────────────────────────────
  addressInput       = signal('');
  addressSuggestions = signal<AddressSuggestion[]>([]);
  showSuggestions    = signal(false);
  searchingAddress   = signal(false);
  selectedAddress    = signal<AddressSuggestion | null>(null);

  // ── Notas ────────────────────────────────────────────────────────────────
  bookingNotes = signal('');
  bookingNotesChecking = signal(false);
  bookingNotesError = signal('');

  // ── Chat ─────────────────────────────────────────────────────────────────
  isStartingChat = signal(false);
  // ── Lightbox ─────────────────────────────────────────────────────────────
  lightboxOpen   = signal(false);
  lightboxImages = signal<string[]>([]);
  lightboxIndex  = signal(0);
  // ── Privadas ─────────────────────────────────────────────────────────────
  private readonly _onKeyDown = (e: KeyboardEvent): void => {
    if (!this.lightboxOpen()) return;
    if (e.key === 'ArrowRight') this.lightboxNext();
    else if (e.key === 'ArrowLeft') this.lightboxPrev();
    else if (e.key === 'Escape') this.closeLightbox();
  };

  private readonly activeDays             = new Set<number>();
  private readonly slotsCache             = new Map<string, { time: string; available: boolean }[]>();
  private useManualAddress       = false;
  private hasShownLocationPrompt = false;
  private readonly searchTerms   = new Subject<string>();
  providerId!: number;

  // ── Getters normalizados de proveedor ─────────────────────────────────────
  get providerName(): string {
    return this.provider()?.full_name ?? '';
  }

  get currentUserId(): number | undefined {
    return this.auth.currentUser()?.id;
  }

  get providerRating(): number | string {
    return this.provider()?.rating_avg ?? (this.reviews().length ? this.avgRating : 'Nuevo');
  }

  get providerReviewCount(): number {
    return this.provider()?.total_reviews ?? this.reviews().length;
  }

  get providerHourlyRate(): number | null {
    return this.services()[0]?.hourly_rate ?? null;
  }

  /** service_id del primer servicio del proveedor (usado para el límite de contactos) */
  get currentServiceId(): number {
    return this.services()[0]?.service_id ?? 0;
  }

  get providerPhone(): string {
    return this.provider()?.phone ?? 'No disponible';
  }

  get providerMail(): string {
    return this.provider()?.email ?? 'No disponible';
  }

  get providerAddress(): string {
    // Primero intenta obtener del perfil raíz, luego del primer servicio (donde viene en /providers/{id}/detailed)
    return this.provider()?.address ?? this.services()[0]?.address ?? 'No disponible';
  }

  /** true si el cliente autenticado tiene un plan premium activo */
  readonly hasPremium = computed(() => {
    const currentUser = this.auth.currentUser();
    const profile = this.auth.currentProfile();
    return Boolean(currentUser?.has_premium || profile?.has_premium);
  });

  /** Número de teléfono del proveedor listo para link de WhatsApp (wa.me) */
  get providerWhatsappLink(): string | null {
    const digits = (this.providerPhone || '').replace(/\D/g, '');
    if (!digits) return null;
    // wa.me requiere código de país; si el número viene sin +56, se antepone (Chile)
    const withCountryCode = digits.startsWith('56') ? digits : `56${digits.replace(/^0+/, '')}`;
    return `https://wa.me/${withCountryCode}`;
  }

  goToPremium(): void {
    this.router.navigate(['/payment'], {
      state: {
        product_type: 'CLIENT_UNLOCK_30',
        returnTo: this.router.url
      }
    });
  }

  get providerDescription(): string {
    return this.provider()?.bio ?? '';
  }

  getAvatarSrc(): string {
    const profile = this.provider();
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

  get hasWorkingHours(): boolean {
    return this.activeDays.size > 0;
  }

  get isBookingValid(): boolean {
    return !!(this.selectedDate() && this.selectedSlot() && this.addressInput());
  }

  get avgRating(): number {
    if (!this.reviews().length) return 0;
    return this.reviews().reduce((s, r) => s + r.rating, 0) / this.reviews().length;
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────
  ngOnInit(): void {
    this.providerId = Number(this.route.snapshot.paramMap.get('id'));
    this.load();
    this.setupAddressAutocomplete();
    document.addEventListener('keydown', this._onKeyDown);
    // Working hours se cargan después de services para tener el spid disponible
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    document.removeEventListener('keydown', this._onKeyDown);
  }

  // ── Carga de datos ────────────────────────────────────────────────────────
  load(): void {
    // Carga perfil y servicios en una sola llamada al endpoint /providers/{id}/detailed
    this.providerSvc.getProviderDetailedProfile(this.providerId).subscribe({
      next:  (profile) => {
        this.provider.set(profile);
        // Extrae los servicios del perfil si existen
        if (profile.services && profile.services.length > 0) {
          this.services.set(profile.services);
        }
        this.loadProviderWorkingHours();
        this.loading.set(false);
      },
      error: (err) => {
        console.error('Error loading provider detailed profile:', err);
        this.loading.set(false);
      }
    });
    
    this.reviewSvc.getProviderReviews(this.providerId).subscribe({
      next:  (r) => this.reviews.set(r),
      error: ()  => {}
    });
  }

  // ── Working hours & calendario ────────────────────────────────────────────
  private loadProviderWorkingHours(): void {
    const spid = this.services()[0]?.id ?? 0;

    // Fuente primaria: ProviderWorkingHours | Fuente secundaria: ServiceAvailability schedules
    const wh$ = this.providerSvc.getProviderWorkingHours(this.providerId)
      .pipe(catchError(() => of([])));
    const ss$ = spid
      ? this.providerSvc.getServiceSchedules(this.providerId, spid).pipe(catchError(() => of([])))
      : of([]);

    forkJoin([wh$, ss$])
      .pipe(takeUntil(this.destroy$))
      .subscribe(([hours, schedules]) => {
        const wh = (hours as ProviderWorkingHours[]) || [];
        this.activeDays.clear();

        // Fuente primaria: ProviderWorkingHours
        wh.filter(h => !!h.is_active).forEach(h => this.activeDays.add(h.day_of_week));

        let merged = [...wh];

        // Fallback: ServiceAvailability si ProviderWorkingHours está vacío
        if (this.activeDays.size === 0) {
          (schedules as any[]).filter(s => s.is_available).forEach(s => {
            this.activeDays.add(s.day_of_week);
            merged.push({
              id: 0,
              provider_id: this.providerId,
              day_of_week: s.day_of_week,
              start_time: s.start_time,
              end_time: s.end_time,
              is_active: true
            } as ProviderWorkingHours);
          });
        }

        this.providerWH.set(merged);
        this.hoursLoaded.set(true);
        this.generateCalendarDays();
      });
  }

  private generateCalendarDays(): void {
    const today = new Date();
    const days: CalendarDay[] = [];

    for (let i = 1; i <= 30; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      const y   = d.getFullYear();
      const mo  = d.getMonth();
      const day = d.getDate();
      const dateStr    = `${y}-${String(mo + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const backendDow = (d.getDay() + 6) % 7; // JS Sun=0 → backend Sun=6; JS Mon=1 → backend Mon=0
      days.push({
        dateStr,
        dayLabel:   d.toLocaleDateString('es-ES', { weekday: 'short' }),
        dayNum:     day,
        monthLabel: d.toLocaleDateString('es-ES', { month: 'short' }),
        isActive:   this.activeDays.has(backendDow),
        isSelected: false
      });
    }

    // Auto-selecciona primer día disponible (inmutable para signal change detection)
    const firstIdx = days.findIndex(d => d.isActive);
    if (firstIdx >= 0) {
      days[firstIdx] = { ...days[firstIdx], isSelected: true };
    }
    this.calendarDays.set(days);

    if (firstIdx >= 0) {
      this.selectedDate.set(days[firstIdx].dateStr);
      this.selectedSlot.set('');
      this.allSlots.set([]);
      // Sólo carga slots si el modal ya está abierto
      if (this.bookingOpen()) {
        this.fetchAvailableSlots();
      }
    }
  }

  selectCalendarDay(day: CalendarDay): void {
    if (!day.isActive) return;
    this.calendarDays.update(days => days.map(d => ({ ...d, isSelected: d.dateStr === day.dateStr })));
    this.selectedDate.set(day.dateStr);
    this.selectedSlot.set('');
    this.allSlots.set([]);
    this.slotsCache.delete(day.dateStr);
    this.fetchAvailableSlots();
  }

  trackByDate(_index: number, day: CalendarDay): string {
    return day.dateStr;
  }

  // ── Slots ─────────────────────────────────────────────────────────────────
  private fetchAvailableSlots(): void {
    if (!this.selectedDate()) return;

    const datePart = this.selectedDate().substring(0, 10);
    const pid  = this.providerId;
    const spid = this.selectedService()?.id ?? this.services()[0]?.id ?? 0;

    // Verificar que el proveedor trabaja ese día
    if (this.hoursLoaded() && this.activeDays.size > 0) {
      const [fy, fm, fd] = datePart.split('-').map(Number);
      const backendDow   = (new Date(fy, fm - 1, fd).getDay() + 6) % 7;
      if (!this.activeDays.has(backendDow)) {
        this.allSlots.set([]);
        return;
      }
    }

    // Cache hit
    const cached = this.slotsCache.get(datePart);
    if (cached) {
      this.allSlots.set(cached);
      return;
    }

    // Mostrar slots locales inmediatamente (todos disponibles como placeholder)
    this.generateSlotsFromWorkingHours();
    if (this.allSlots().length > 0) {
      this.slotsCache.set(datePart, [...this.allSlots()]); // cache provisional
    }

    // Sin service_provider_id no podemos consultar disponibilidad real
    if (!spid) return;

    // Enriquecer en background con estado real de reservas
    this.isLoadingTimes.set(true);
    this.providerSvc.getAvailableSlotsByService(pid, spid, datePart)
      .pipe(takeUntil(this.destroy$), catchError(() => of(null)))
      .subscribe(response => {
        // Solo actualizar si el usuario sigue en la misma fecha
        if (this.selectedDate().startsWith(datePart) && response?.slots?.length) {
          this.allSlots.set(response.slots);
          this.slotsCache.set(datePart, response.slots);
        }
        this.isLoadingTimes.set(false);
      });
  }

  private generateSlotsFromWorkingHours(): void {
    if (!this.selectedDate() || this.providerWH().length === 0) {
      this.allSlots.set([]);
      return;
    }
    const [gy, gm, gd] = this.selectedDate().substring(0, 10).split('-').map(Number);
    const backendDow    = (new Date(gy, gm - 1, gd).getDay() + 6) % 7;
    const dayHours      = this.providerWH().find(h => h.day_of_week === backendDow && !!h.is_active);
    if (!dayHours) {
      this.allSlots.set([]);
      return;
    }
    const [sh, sm]  = dayHours.start_time.split(':').map(Number);
    const [eh, em]  = dayHours.end_time.split(':').map(Number);
    const startMins = sh * 60 + sm;
    const endMins   = eh * 60 + em;
    const slots: { time: string; available: boolean }[] = [];
    for (let m = startMins; m < endMins; m += 60) {
      slots.push({
        time:      `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`,
        available: true
      });
    }
    this.allSlots.set(slots);
  }

  // ── Booking modal ─────────────────────────────────────────────────────────
  openBooking(service?: ServiceProvider): void {
    if (this.isGuestMode) {
      this.showGuestRegisterModal.set(true);
      return;
    }
    if (!this.hasPremium && !this.contactLimit.isProviderContactedToday(this.providerId) && this.contactLimit.hasReachedDailyContactLimit()) {
      this.showContactLimitModal.set(true);
      return;
    }
    const serviceId = this.services()[0]?.service_id ?? 0;
    this.selectedService.set(service ?? this.services()[0] ?? null);
    this.bookingOpen.set(true);
    this.bookingAttempted.set(false);
    this.selectedSlot.set('');
    this.addressInput.set('');
    this.selectedAddress.set(null);
    this.bookingNotes.set('');
    this.allSlots.set([]);
    this.hasShownLocationPrompt = false;
    this.useManualAddress       = false;

    if (!this.hoursLoaded()) {
      this.loadProviderWorkingHours();
    } else {
      this.generateCalendarDays();
    }
  }

  closeBooking(): void {
    this.bookingOpen.set(false);
    this.bookingAttempted.set(false);
    this.allSlots.set([]);
    this.selectedSlot.set('');
    this.slotsCache.clear();
  }

  confirmBooking(): void {
    this.bookingAttempted.set(true);
    this.bookingNotesError.set('');

    if (!this.selectedDate() || !this.selectedSlot() || !this.addressInput()) {
      this.showToast('Por favor completa todos los campos requeridos', 'warning');
      return;
    }

    const notes = this.bookingNotes().trim();
    if (notes.length >= 2) {
      this.bookingNotesChecking.set(true);
      firstValueFrom(this.contentFilterService.validateText(notes, 'generic'))
        .then((result) => {
          if (result.blocked) {
            this.bookingNotesChecking.set(false);
            this.bookingNotesError.set('Las notas contienen lenguaje no permitido.');
            this.showToast('Corrige las notas antes de continuar', 'warning');
            return;
          }

          this.bookingNotesChecking.set(false);
          this.submitBookingRequest();
        })
        .catch(() => {
          this.bookingNotesChecking.set(false);
          this.submitBookingRequest();
        });
      return;
    }

    this.submitBookingRequest();
  }

  private submitBookingRequest(): void {
    const service  = this.selectedService() ?? this.services()[0] ?? null;
    const datePart = this.selectedDate().includes('T')
      ? this.selectedDate().split('T')[0]
      : this.selectedDate();
    let timePart = this.selectedSlot();
    if (timePart.length === 5) timePart = `${timePart}:00`;

    // service_id es requerido por el backend (service_providers.id)
    const serviceId = Number(service?.service_id ?? service?.id ?? 0);
    if (!serviceId) {
      this.showToast('Error: no se pudo identificar el servicio', 'danger');
      return;
    }

    const serviceCategory = service?.service_category?.name
      ?? service?.service_category_name
      ?? 'GENERAL';
    const duration        = 60;
    const totalPrice      = (service?.hourly_rate ?? 0) * (duration / 60);

    this.bookingLoading.set(true);
    // Registrar el contacto al agendar (idempotente, no consume si ya fue contactado)
    this.contactLimit.recordContact(serviceId, this.providerId);
    this.bookingSvc.createBooking({
      provider_id:      this.providerId,
      service_id:       serviceId,
      service_provider_id: service?.id,
      scheduled_date:   datePart,
      scheduled_time:   timePart,
      duration:         duration,
      total_price:      totalPrice,
      description:      this.bookingNotes() || 'Sin descripción',
      location_address: this.addressInput(),
      location_lat:     this.userLocation()?.lat,
      location_lng:     this.userLocation()?.lng,
      service_category: serviceCategory
    }).subscribe({
      next: () => {
        this.bookingLoading.set(false);
        this.showToast('¡Reserva enviada exitosamente!', 'success');
        this.closeBooking();
        setTimeout(() => this.router.navigate(['/client/tabs/bookings']), 1200);
      },
      error: (err) => {
        this.bookingLoading.set(false);
        const errorMsg = err?.error?.detail ?? err?.error?.message ?? 'Error al crear la reserva';
        this.showToast(errorMsg, 'danger');
      }
    });
  }

  // ── Dirección ─────────────────────────────────────────────────────────────
  private setupAddressAutocomplete(): void {
    this.searchTerms.pipe(
      distinctUntilChanged(),
      switchMap((term: string) => {
        this.addressSuggestions.set([]);
        this.showSuggestions.set(false);
        if (term.trim().length < 4) {
          this.addressSuggestions.set([]);
          this.showSuggestions.set(false);
          this.searchingAddress.set(false);
          return of([]);
        }
        this.searchingAddress.set(true);
        return timer(400).pipe(switchMap(() => this.geoapify.autocompleteAddress(term)), catchError(() => of([])));
      }),
      takeUntil(this.destroy$)
    ).subscribe({
      next: (suggestions: AddressSuggestion[]) => {
        this.addressSuggestions.set(suggestions);
        this.showSuggestions.set(suggestions.length > 0);
        this.searchingAddress.set(false);
      },
      error: () => {
        this.addressSuggestions.set([]);
        this.showSuggestions.set(false);
        this.searchingAddress.set(false);
      }
    });
  }

  onAddressFocus(): void {
    if (!this.hasShownLocationPrompt) {
      this.hasShownLocationPrompt = true;
      this.showLocationPrompt.set(true);
      return;
    }
    if (this.useManualAddress && this.addressSuggestions().length > 0) {
      this.showSuggestions.set(true);
    }
  }

  onAddressInput(value: string): void {
    if (!this.useManualAddress) return;
    this.addressInput.set(value);
    if (this.selectedAddress() && value !== this.selectedAddress()!.displayText) {
      this.selectedAddress.set(null);
      this.userLocation.set(null);
    }
    this.searchTerms.next(value);
    if (value.trim().length >= 4) {
      this.searchingAddress.set(true);
      this.showSuggestions.set(true);
    } else {
      this.searchingAddress.set(false);
      this.showSuggestions.set(false);
      this.addressSuggestions.set([]);
    }
  }

  onAddressBlur(): void {
    if (!this.useManualAddress) return;
    setTimeout(() => {
      this.showSuggestions.set(false);
    }, 200);
  }

  chooseCurrentLocation(): void {
    this.useManualAddress = false;
    this.showLocationPrompt.set(false);
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          this.userLocation.set({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          this.addressInput.set('Mi ubicación actual');
          this.selectedAddress.set({
            id:          'current',
            formatted:   'Mi ubicación actual',
            displayText: 'Mi ubicación actual',
            context:     '',
            lat:         pos.coords.latitude,
            lon:         pos.coords.longitude,
            icon:        '📍'
          });
        },
        () => {
          // Permiso denegado o error — fallback a manual
          this.useManualAddress = true;
          this.addressInput.set('');
          this.showToast('No se pudo obtener la ubicación. Ingresa una dirección.', 'warning');
        }
      );
    } else {
      this.useManualAddress = true;
    }
  }

  chooseManualAddress(): void {
    this.useManualAddress = true;
    this.showLocationPrompt.set(false);
    this.addressInput.set('');
    this.selectedAddress.set(null);
  }

  selectAddressSuggestion(suggestion: AddressSuggestion): void {
    this.searchTerms.next('');
    this.selectedAddress.set(suggestion);
    this.addressInput.set(suggestion.displayText);
    this.userLocation.set({ lat: suggestion.lat, lng: suggestion.lon });
    this.showSuggestions.set(false);
    this.addressSuggestions.set([]);
  }

  clearAddress(): void {
    this.searchTerms.next('');
    this.addressInput.set('');
    this.selectedAddress.set(null);
    this.addressSuggestions.set([]);
    this.showSuggestions.set(false);
    this.useManualAddress       = false;
    this.hasShownLocationPrompt = false;
  }

  // ── Contact limit modal ──────────────────────────────────────────────────
  showContactLimitModal = signal(false);

  // ── Chat ─────────────────────────────────────────────────────────────────
  startChat(): void {
    if (this.isGuestMode) {
      this.showGuestRegisterModal.set(true);
      return;
    }
    const serviceId = this.services()[0]?.service_id ?? 0;
    if (!this.contactLimit.canContact(serviceId, this.providerId)) {
      this.showContactLimitModal.set(true);
      return;
    }
    this.isStartingChat.set(true);
    this.chatSvc.createConversation(this.providerId).subscribe({
      next: (conv) => {
        this.isStartingChat.set(false);
        this.contactLimit.recordContact(serviceId, this.providerId);
        void this.router.navigate(['/client/chat', conv.id]);
      },
      error: (error) => {
        this.isStartingChat.set(false);
        this.showToast(chatUnavailable(error) ? 'Este chat no está disponible.' : 'No se pudo abrir el chat', 'danger');
      }
    });
  }

  /**
   * Denunciar perfil del proveedor.
   * Pregunta el motivo al usuario (prompt) y envía POST /api/v1/reports/ al backend.
   */
  async reportProvider(): Promise<void> {
    const reportedUserId = this.provider()?.user_id;
    if (typeof reportedUserId !== 'number' || !Number.isSafeInteger(reportedUserId) || reportedUserId <= 0) {
      this.showToast('Error: no se puede denunciar este perfil', 'danger');
      return;
    }

    if (this.currentUserId === reportedUserId) {
      this.showToast('No puedes denunciar tu propio perfil.', 'danger');
      return;
    }

    // Paso 1: confirmar intención
    const wantReport = await this.modal.confirm(
      '¿Deseas denunciar este perfil?',
      'Denunciar perfil',
      'Continuar',
      'Cancelar'
    );
    if (!wantReport) return;

    // Paso 2: pedir motivo mediante prompt
    const motivos = Object.values(REPORT_TYPE_LABELS).join(' · ');
    const description = await this.modal.prompt(
      `Describe el motivo de tu denuncia (opcional).\n\nMotivos comunes: ${motivos}`,
      'Motivo de la denuncia',
      { inputPlaceholder: 'Ej: perfil falso, comportamiento sospechoso…', confirmText: 'Enviar denuncia', cancelText: 'Cancelar' }
    );
    if (description === null) return; // usuario canceló

    // Determinar report_type según palabras clave del texto ingresado
    const lc = (description ?? '').toLowerCase();
    let reportType: ReportType = 'OTHER';
    if (lc.includes('falso') || lc.includes('fake'))       reportType = 'FAKE_PROFILE';
    else if (lc.includes('acoso') || lc.includes('haras')) reportType = 'HARASSMENT';
    else if (lc.includes('spam'))                          reportType = 'SPAM';
    else if (lc.includes('fraude') || lc.includes('esta')) reportType = 'FRAUD';
    else if (lc.includes('contenido') || lc.includes('in'))reportType = 'INAPPROPRIATE_CONTENT';

    const trimmedDescription = description.trim();
    if (trimmedDescription) {
      try {
        const result = await firstValueFrom(this.contentFilterService.validateText(trimmedDescription, 'generic'));
        if (result.blocked) {
          this.showToast('La denuncia contiene lenguaje no permitido. Ajusta el texto para continuar.', 'danger');
          return;
        }
      } catch {
        // UX fail-open: backend vuelve a validar al persistir.
      }
    }

    this.reportSvc.createReport({
      report_type:          reportType,
      reported_entity_type: 'USER',
      reported_entity_id:   reportedUserId,
      reported_user_id:     reportedUserId,
      description:          trimmedDescription || undefined,
    }).subscribe({
      next: () => {
        this.showToast('Denuncia enviada. Gracias por tu reporte.', 'success');
      },
      error: (err) => {
        const msg = err?.error?.detail ?? 'Error al enviar la denuncia. Intenta nuevamente.';
        this.showToast(msg, 'danger');
        console.error('[ReportService] Error:', err);
      }
    });
  }

  /**
   * Abre el lightbox de portafolio con la imagen seleccionada
   */
  openImageViewer(images: string[], index: number): void {
    this.lightboxImages.set(images);
    this.lightboxIndex.set(index);
    this.lightboxOpen.set(true);
  }

  lightboxNext(): void {
    const len = this.lightboxImages().length;
    this.lightboxIndex.update(i => (i + 1) % len);
  }

  lightboxPrev(): void {
    const len = this.lightboxImages().length;
    this.lightboxIndex.update(i => (i - 1 + len) % len);
  }

  closeLightbox(): void {
    this.lightboxOpen.set(false);
  }


  // ── Toast ─────────────────────────────────────────────────────────────────
  showToast(msg: string, type: string = 'success'): void {
    if (type === 'danger') {
      void this.modal.error(msg);
      return;
    }
    if (type === 'warning') {
      void this.modal.warning(msg);
      return;
    }
    if (type === 'success') {
      void this.modal.success(msg);
      return;
    }
    void this.modal.info(msg);
  }

  // ── Navegación ────────────────────────────────────────────────────────────
  goBack(): void {
    const filters = this.searchState.filters();
    if (filters.service_ids?.length) {
      this.router.navigate(['/client/tabs/service-search'], {
        queryParams: { service_ids: filters.service_ids.join(',') }
      });
    } else {
      this.location.back();
    }
  }

  readonly showGuestRegisterModal = signal(false);

  get isGuestMode(): boolean {
    return this.router.url.startsWith('/guest') || (!this.auth.currentUser() && localStorage.getItem('bapp_user_role') === 'client');
  }
}
