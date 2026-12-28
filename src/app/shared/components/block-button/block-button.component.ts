import { Component, Input, OnChanges, OnDestroy, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { BlockService, isValidUserId } from '../../../core/services/block.service';
import { ModalService } from '../../../core/services/modal.service';

@Component({
  selector: 'app-block-button',
  standalone: true,
  template: `
    @if (validTarget()) {
      @if (loadError()) {
        <button type="button" class="block-action" (click)="load()">Reintentar estado de bloqueo</button>
        <span role="alert">No se pudo consultar el estado de bloqueo.</span>
      } @else if (blocked() !== null) {
        <button type="button" class="block-action" [disabled]="busy()" (click)="toggle()">
          {{ blocked() ? 'Desbloquear usuario' : 'Bloquear usuario' }}
        </button>
      }
      @if (actionError()) { <span role="alert">{{ actionError() }}</span> }
    }
  `,
  styles: [`
    :host { display: inline-flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
    .block-action { border: 1px solid currentColor; border-radius: .5rem; padding: .5rem .75rem; cursor: pointer; }
    .block-action:disabled { opacity: .6; cursor: wait; }
  `]
})
export class BlockButtonComponent implements OnChanges, OnDestroy {
  @Input() userId: number | null | undefined;
  @Input() currentUserId: number | null | undefined;

  private readonly blocks = inject(BlockService);
  private readonly modal = inject(ModalService);
  private request?: Subscription;
  private generation = 0;
  readonly blocked = signal<boolean | null>(null);
  readonly busy = signal(false);
  readonly loadError = signal(false);
  readonly actionError = signal('');

  validTarget(): boolean {
    return isValidUserId(this.userId) && isValidUserId(this.currentUserId) && this.userId !== this.currentUserId;
  }

  ngOnChanges(): void { this.load(); }

  load(): void {
    this.generation++;
    this.request?.unsubscribe();
    this.blocked.set(null);
    this.busy.set(false);
    this.loadError.set(false);
    this.actionError.set('');
    if (!this.validTarget()) return;
    const id = this.userId!;
    this.request = this.blocks.listOwn().subscribe({
      next: items => {
        if (!Array.isArray(items) || items.some(item => !isValidUserId(item?.user_id) || typeof item.created_at !== 'string')) {
          this.loadError.set(true);
          return;
        }
        this.blocked.set(items.some(item => item.user_id === id));
      },
      error: () => this.loadError.set(true),
    });
  }

  async toggle(): Promise<void> {
    if (!this.validTarget() || this.busy() || this.blocked() === null) return;
    const id = this.userId!;
    const wasBlocked = this.blocked()!;
    const generation = this.generation;
    this.busy.set(true);
    this.actionError.set('');
    if (!wasBlocked) {
      const confirmed = await this.modal.confirm(
        '¿Quieres bloquear a este usuario? Las conversaciones y reservas existentes no se eliminarán.',
        'Bloquear usuario', 'Bloquear', 'Cancelar'
      );
      if (generation !== this.generation) return;
      if (!confirmed) { this.busy.set(false); return; }
    }
    const request = wasBlocked ? this.blocks.unblock(id) : this.blocks.block(id);
    this.request = request.subscribe({
      next: () => { this.blocked.set(!wasBlocked); this.busy.set(false); },
      error: () => {
        this.busy.set(false);
        this.blocked.set(null);
        this.loadError.set(true);
        this.actionError.set('No se pudo confirmar el cambio. Consulta de nuevo el estado de bloqueo.');
      },
    });
  }

  ngOnDestroy(): void { this.generation++; this.request?.unsubscribe(); }
}