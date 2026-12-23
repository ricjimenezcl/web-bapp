import { Injectable, signal } from '@angular/core';

// { [serviceId]: [providerId, providerId, ...] }
type ContactMap = Record<number, number[]>;

const STORAGE_KEY = 'bapp_contacts_v2';
const OLD_KEY     = 'bapp_contacted_providers';
export const FREE_CONTACT_LIMIT = 3;
export const FREE_PROVIDER_LIMIT = 5;
const DAILY_CONTACT_KEY = 'bapp_daily_contacts_v2';

interface DailyContactMap {
  date: string;
  providerIds: number[];
}

@Injectable({ providedIn: 'root' })
export class ContactLimitService {
  private contactMap = signal<ContactMap>(this.loadFromStorage());
  private readonly dailyContactMap = signal<DailyContactMap>(this.loadDailyContacts());

  readonly FREE_LIMIT = FREE_CONTACT_LIMIT;
  readonly DAILY_FREE_LIMIT = FREE_CONTACT_LIMIT;
  readonly FREE_PROVIDER_LIMIT_VALUE = FREE_PROVIDER_LIMIT;

  /** Contactos gratuitos restantes para un servicio */
  remaining(serviceId: number): number {
    const contacted = this.contactMap()[serviceId] ?? [];
    return Math.max(0, FREE_CONTACT_LIMIT - contacted.length);
  }

  /** true si se alcanzó el límite para el servicio */
  hasReachedLimit(serviceId: number): boolean {
    return this.remaining(serviceId) === 0;
  }

  /** true si puede contactar: ya lo contactó antes O tiene slots libres */
  canContact(serviceId: number, providerId: number): boolean {
    const contacted = this.contactMap()[serviceId] ?? [];
    if (contacted.includes(providerId)) return true;
    return !this.hasReachedLimit(serviceId);
  }

  /** IDs de proveedores ya contactados para un serviceId */
  contactedProviders(serviceId: number): number[] {
    return this.contactMap()[serviceId] ?? [];
  }

  /** Registra un contacto; idempotente */
  recordContact(serviceId: number, providerId: number): void {
    const current    = this.contactMap();
    const forService = current[serviceId] ?? [];
    if (forService.includes(providerId)) return;
    const updated = { ...current, [serviceId]: [...forService, providerId] };
    this.contactMap.set(updated);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(updated)); } catch { /* safari private */ }
    this.recordDailyContact(providerId);
  }

  private loadFromStorage(): ContactMap {
    try {
      // Migrar datos del formato anterior (pool global sin service_id)
      const legacy = localStorage.getItem(OLD_KEY);
      if (legacy) {
        const ids: unknown = JSON.parse(legacy);
        if (Array.isArray(ids) && ids.length > 0) {
          const migrated: ContactMap = { 0: ids as number[] };
          localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
          localStorage.removeItem(OLD_KEY);
          return migrated;
        }
        localStorage.removeItem(OLD_KEY);
      }

      const raw    = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return (typeof parsed === 'object' && parsed !== null) ? parsed as ContactMap : {};
    } catch { return {}; }
  }

  private todayKey(): string {
    return new Date().toISOString().slice(0, 10);
  }

  remainingContacts(): number {
    const current = this.dailyContactMap();
    if (current.date !== this.todayKey()) return FREE_CONTACT_LIMIT;
    return Math.max(0, FREE_CONTACT_LIMIT - current.providerIds.length);
  }

  hasReachedDailyContactLimit(): boolean {
    return this.remainingContacts() === 0;
  }

  recordDailyContact(providerId: number): boolean {
    const today = this.todayKey();
    const current = this.dailyContactMap();
    const providerIds = current.date === today ? current.providerIds : [];
    if (providerIds.includes(providerId)) return true;
    if (providerIds.length >= FREE_CONTACT_LIMIT) return false;

    const updated = { date: today, providerIds: [...providerIds, providerId] };
    this.dailyContactMap.set(updated);
    try { localStorage.setItem(DAILY_CONTACT_KEY, JSON.stringify(updated)); } catch { /* no-op */ }
    return true;
  }

  resetRemainingLabel(resetSeconds?: number): string {
    const seconds = resetSeconds ?? this.secondsUntilUtcReset();
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.max(0, Math.ceil((seconds % 3600) / 60));
    if (hours > 0) return `${hours} h ${minutes} min`;
    return `${minutes} min`;
  }

  private secondsUntilUtcReset(): number {
    const now = new Date();
    const next = new Date(now);
    next.setUTCHours(24, 0, 0, 0);
    return Math.max(0, Math.floor((next.getTime() - now.getTime()) / 1000));
  }

  private loadDailyContacts(): DailyContactMap {
    try {
      const raw = localStorage.getItem(DAILY_CONTACT_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.date === this.todayKey() && Array.isArray(parsed.providerIds)) {
        return parsed as DailyContactMap;
      }
    } catch { /* no-op */ }
    return { date: this.todayKey(), providerIds: [] };
  }

  isProviderContactedToday(providerId: number): boolean {
    const current = this.dailyContactMap();
    return current.date === this.todayKey() && current.providerIds.includes(providerId);
  }
}
