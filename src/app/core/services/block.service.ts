import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface OwnBlock {
  user_id: number;
  created_at: string;
}

export function isValidUserId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

@Injectable({ providedIn: 'root' })
export class BlockService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/blocks`;

  listOwn(): Observable<OwnBlock[]> {
    return this.http.get<OwnBlock[]>(this.url);
  }

  block(userId: number): Observable<void> {
    return this.http.post<void>(`${this.url}/${userId}`, null);
  }

  unblock(userId: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${userId}`);
  }
}