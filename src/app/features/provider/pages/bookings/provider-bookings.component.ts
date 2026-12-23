import { Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, Router, NavigationEnd } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { BookingService } from '../../../../core/services/booking.service';
import { BookingResponse, BOOKING_STATUS_LABELS, BOOKING_STATUS_COLORS } from '../../../../core/models/booking.model';
import { ModalService } from '../../../../core/services/modal.service';
import { IconifyIconComponent } from '../../../../shared/components/iconify-icon/iconify-icon.component';

@Component({
  selector: 'app-provider-bookings',
  standalone: true,
  imports: [CommonModule, RouterLink, IconifyIconComponent],
  templateUrl: './provider-bookings.component.html',
  styleUrl: './provider-bookings.component.scss'
})
export class ProviderBookingsComponent implements OnInit, OnDestroy {
  private readonly bookingSvc = inject(BookingService);
  private readonly router     = inject(Router);
  private readonly modal      = inject(ModalService);
  private sub?: Subscription;

  bookings  = signal<BookingResponse[]>([]);
  loading   = signal(true);
  activeTab = signal<'pending' | 'history'>('pending');

  getStatusLabel(status: string): string { return (BOOKING_STATUS_LABELS as any)[status] ?? status; }
  getStatusColor(status: string): string { return (BOOKING_STATUS_COLORS as any)[status] ?? 'badge-gray'; }

  get pending()    { return this.bookings().filter(b => b.status === 'PENDING'); }
  get activeList() { return this.bookings().filter(b => ['APPROVED', 'CONFIRMED', 'IN_PROGRESS'].includes(b.status)); }
  get historyList(){ return this.bookings().filter(b => ['COMPLETED', 'REJECTED', 'CANCELLED', 'NOSHOW'].includes(b.status)); }
  get displayed()  { return this.activeTab() === 'pending' ? [...this.pending, ...this.activeList] : this.historyList; }

  ngOnInit(): void {
    this.load();
    // Reload when navigating back to this tab
    this.sub = this.router.events.pipe(
      filter(e => e instanceof NavigationEnd && e.urlAfterRedirects.includes('/provider/tabs/bookings'))
    ).subscribe(() => this.load());
  }

  ngOnDestroy(): void { this.sub?.unsubscribe(); }

  load(): void {
    this.loading.set(true);
    this.bookingSvc.getProviderBookings().subscribe({
      next: (res: any) => {
        const list = Array.isArray(res) ? res : (res?.items ?? res?.data ?? []);
        this.bookings.set(list);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  async confirm(id: number): Promise<void> {
    const confirmed = await this.modal.confirm(
      '¿Deseas confirmar esta reserva?',
      'Confirmar reserva',
      'Confirmar'
    );
    if (!confirmed) return;

    this.bookingSvc.confirmBooking(id).subscribe({
      next: (u) => {
        this.bookings.update(l => l.map(b => String(b.id) === String(id) ? u : b));
        void this.modal.success('Reserva confirmada exitosamente.');
      },
      error: () => void this.modal.error('No se pudo confirmar la reserva. Inténtalo nuevamente.')
    });
  }

  async reject(id: number): Promise<void> {
    const reason = await this.modal.prompt(
      'Opcionalmente puedes indicar un motivo para rechazar la reserva.',
      'Rechazar reserva',
      {
        inputLabel: 'Motivo del rechazo',
        inputPlaceholder: 'Escribe un motivo (opcional)',
        confirmText: 'Rechazar',
      }
    );

    if (reason === null) return;

    this.bookingSvc.rejectBooking(id, reason ?? undefined).subscribe({
      next: (u) => {
        this.bookings.update(l => l.map(b => String(b.id) === String(id) ? u : b));
        void this.modal.success('Reserva rechazada.');
      },
      error: () => void this.modal.error('No se pudo rechazar la reserva. Inténtalo nuevamente.')
    });
  }

  async complete(id: number): Promise<void> {
    const confirmed = await this.modal.confirm(
      '¿Deseas marcar esta reserva como completada?',
      'Completar reserva',
      'Completar'
    );
    if (!confirmed) return;

    this.bookingSvc.completeBooking(id).subscribe({
      next: (u) => {
        this.bookings.update(l => l.map(b => String(b.id) === String(id) ? u : b));
        void this.modal.success('Reserva marcada como completada.');
      },
      error: () => void this.modal.error('No se pudo completar la reserva. Inténtalo nuevamente.')
    });
  }

  /** Retorna true si la fecha+hora de la cita ya pasó */
  isAppointmentPast(booking: BookingResponse): boolean {
    const dateStr = booking.scheduled_date;
    const timeStr = booking.scheduled_time ?? '00:00';
    const duration = booking.duration ?? 0;
    if (!dateStr) return true;
    const dt = new Date(`${dateStr}T${timeStr}`);
    dt.setMinutes(dt.getMinutes() + duration);
    return dt <= new Date();
  }
}