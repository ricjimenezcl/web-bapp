import { Component, inject, signal, computed, OnInit, OnDestroy, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterOutlet, RouterLinkActive, Router } from '@angular/router';
import { WebSocketService } from '../../../../core/services/websocket.service';
import { NotificationStateService } from '../../../../core/services/notification-state.service';
import { ChatService } from '../../../../core/services/chat.service';
import { ProviderService } from '../../../../core/services/provider.service';
import { AuthService } from '../../../../core/services/auth.service';
import { ProviderProfile } from '../../../../core/models/provider.model';
import { Subscription } from 'rxjs';
import { DEFAULT_AVATAR_URL } from '../../../../core/constants/default-avatar';
import { AppFooterComponent } from '../../../../shared/components/app-footer/app-footer.component';
import { TPipe } from '../../../../shared/pipes/t.pipe';
import { IconifyIconComponent } from '../../../../shared/components/iconify-icon/iconify-icon.component';
import { GuestRegisterModalComponent } from '../../../../shared/components/guest-register-modal/guest-register-modal.component';

@Component({
  selector: 'app-provider-tabs',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterOutlet, RouterLinkActive, AppFooterComponent, TPipe, IconifyIconComponent, GuestRegisterModalComponent],
  templateUrl: './provider-tabs.component.html',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class ProviderTabsComponent implements OnInit, OnDestroy {
  private ws     = inject(WebSocketService);
  private notif  = inject(NotificationStateService);
  private chat   = inject(ChatService);
  private providerSvc = inject(ProviderService);
  private auth = inject(AuthService);
  private router = inject(Router);
  
  readonly unread = this.notif.unreadCount;
  readonly profile = signal<ProviderProfile | null>(null);
  readonly firstName = computed(() => this.profile()?.full_name?.trim().split(/\s+/)[0] ?? '');
  sidebarOpen = signal(false);
  private subs: Subscription[] = [];
  readonly showGuestRegisterModal = signal(false);

  toggleSidebar(): void { this.sidebarOpen.update(v => !v); }
  closeSidebar():  void { this.sidebarOpen.set(false); }

  goToAddService(): void {
    if (this.isGuestMode()) {
      this.showGuestRegisterModal.set(true);
      this.closeSidebar();
      return;
    }
    this.router.navigate(['/provider/add-service']);
    this.closeSidebar();
  }

  getAvatarSrc(): string {
    const data = this.profile();
    return data?.avatar || data?.avatar_url || data?.picture || DEFAULT_AVATAR_URL;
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

  isGuestMode(): boolean {
    return !this.auth.currentUser() && localStorage.getItem('bapp_user_role') === 'provider';
  }

  requireGuestAccount(event: Event): boolean {
    if (!this.isGuestMode()) return true;
    event.preventDefault();
    event.stopPropagation();
    this.showGuestRegisterModal.set(true);
    return false;
  }

  ngOnInit(): void {
    this.ws.connect();
    this.notif.loadNotifications();
    this.providerSvc.getMyProfile().subscribe({
      next: (p) => this.profile.set(p),
      error: () => {}
    });
    this.subs.push(
      this.ws.notification$.subscribe(n => {
        this.notif.addNotification({
          id: n.notification_id, user_id: 0,
          notification_type: n.notification_type as any,
          title: n.title, content: n.content,
          related_entity_id: n.related_entity_id,
          related_entity_type: n.related_entity_type,
          is_read: n.is_read, created_at: n.timestamp,
        });
        if ((n.notification_type === 'message' || n.notification_type === 'chat_message') && n.related_entity_id) {
          this.chat.applyLocalMessageUpdate(n.related_entity_id, n.content);
        }
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
  }
}
