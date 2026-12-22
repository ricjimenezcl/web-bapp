import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, EMPTY, Observable, forkJoin, of, throwError, timer } from 'rxjs';
import { expand, tap, map, reduce, switchMap, retryWhen, scan, delayWhen, catchError } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import {
  ConversationUI, ConversationListResponse, ConversationResponse,
  ConversationDetailResponse, ChatMessage
} from '../models/chat.model';

@Injectable({ providedIn: 'root' })
export class ChatService {
  private readonly http = inject(HttpClient);
  private readonly api  = environment.apiUrl;

  private _conversations$ = new BehaviorSubject<ConversationUI[]>([]);
  readonly conversations$ = this._conversations$.asObservable();

  /** Maps backend ConversationResponse → UI-friendly ConversationUI */
  private _toUI(c: ConversationResponse): ConversationUI {
    return {
      id:                   c.id,
      client_id:            c.client_id,
      provider_id:          c.provider_id,
      started_at:           c.started_at,
      ended_at:             c.ended_at,
      created_at:           c.created_at,
      updated_at:           c.updated_at,
      other_user_id:        c.other_participant_id,
      display_name:         c.other_participant_name,
      other_user_avatar:    c.other_participant_avatar,
      last_message_preview: c.last_message_preview,
      unread_count:         c.unread_count,
    };
  }

  private withTransientRetry<T>(request$: Observable<T>): Observable<T> {
    return request$.pipe(
      retryWhen(errors =>
        errors.pipe(
          scan((retryCount, error) => {
            const status = error?.status;
            const transient = status && [500, 502, 503, 504].includes(status);
            if (!transient || retryCount >= 2) {
              throw error;
            }
            return retryCount + 1;
          }, 0),
          delayWhen(retryCount => timer(retryCount === 1 ? 750 : 1500))
        )
      ),
      catchError(error => {
        const status = error?.status;
        if (status && [500, 502, 503, 504].includes(status)) {
          return of([] as T);
        }
        return throwError(() => error);
      })
    );
  }

  /** GET /chat/conversations — returns paginated list and updates conversations$ */
  loadConversations(skip = 0, limit = 50): Observable<ConversationUI[]> {
    const request$ = this.http.get<ConversationListResponse>(`${this.api}/chat/conversations`, {
      params: { skip, limit }
    }).pipe(
      map(res => (res?.items ?? []).map(c => this._toUI(c))),
      tap(list => this._conversations$.next(list))
    );

    return this.withTransientRetry(request$);
  }

  /** GET /chat/conversations — loads all pages and updates conversations$ */
  loadAllConversations(limit = 100): Observable<ConversationUI[]> {
    const request$ = this.http.get<ConversationListResponse>(`${this.api}/chat/conversations`, {
      params: { skip: 0, limit }
    }).pipe(
      switchMap(first => {
        const firstItems = first?.items ?? [];
        const total = first?.total ?? firstItems.length;
        const pageSize = Math.max(1, first?.limit || firstItems.length || limit);

        if (total <= firstItems.length) {
          return of(firstItems);
        }

        const requests: Observable<ConversationListResponse>[] = [];
        for (let pageSkip = firstItems.length; pageSkip < total; pageSkip += pageSize) {
          requests.push(
            this.http.get<ConversationListResponse>(`${this.api}/chat/conversations`, {
              params: { skip: pageSkip, limit: pageSize }
            })
          );
        }

        return forkJoin(requests).pipe(
          map(pages => {
            const all = [
              ...firstItems,
              ...pages.flatMap(page => page?.items ?? [])
            ];
            const uniqueById = new Map<number, ConversationResponse>();
            all.forEach(item => uniqueById.set(item.id, item));
            return Array.from(uniqueById.values());
          })
        );
      }),
      map(items => items.map(c => this._toUI(c))),
      tap(list => this._conversations$.next(list))
    );

    return this.withTransientRetry(request$);
  }

  /** POST /chat/conversations/{providerId} — get or create conversation */
  createConversation(providerId: number): Observable<ConversationDetailResponse> {
    return this.http.post<ConversationDetailResponse>(
      `${this.api}/chat/conversations/${providerId}`, {}
    );
  }

  /** GET /chat/conversations/{id} — conversation metadata (messages NOT included, fetch separately) */
  getConversation(id: number): Observable<ConversationDetailResponse> {
    return this.http.get<ConversationDetailResponse>(`${this.api}/chat/conversations/${id}`);
  }

  /** GET /chat/conversations/{id}/messages */
  getMessages(conversationId: number, skip = 0, limit = 50): Observable<ChatMessage[]> {
    return this.http.get<ChatMessage[]>(
      `${this.api}/chat/conversations/${conversationId}/messages`,
      { params: { skip, limit } }
    );
  }

  /** GET all pages of /chat/conversations/{id}/messages */
  getAllMessages(conversationId: number, pageSize = 100, maxPages = 30): Observable<ChatMessage[]> {
    return this.getMessages(conversationId, 0, pageSize).pipe(
      expand((page, index) => {
        const nextPage = index + 1;
        if (page.length < pageSize || nextPage >= maxPages) {
          return EMPTY;
        }
        return this.getMessages(conversationId, nextPage * pageSize, pageSize);
      }),
      reduce((all, page) => [...all, ...page], [] as ChatMessage[])
    );
  }

  /** POST /chat/conversations/{id}/messages */
  sendMessage(conversationId: number, content: string): Observable<ChatMessage> {
    return this.http.post<ChatMessage>(
      `${this.api}/chat/conversations/${conversationId}/messages`,
      { content }
    );
  }

  /** POST /chat/conversations/{id}/read-all */
  markAllRead(conversationId: number): Observable<any> {
    return this.http.post(`${this.api}/chat/conversations/${conversationId}/read-all`, {});
  }

  /** DELETE /chat/conversations/{id}/messages/{messageId} */
  deleteMessage(conversationId: number, messageId: number): Observable<any> {
    return this.http.delete(
      `${this.api}/chat/conversations/${conversationId}/messages/${messageId}`
    );
  }

  /** DELETE /chat/conversations/{id} */
  deleteConversation(conversationId: number): Observable<any> {
    return this.http.delete(`${this.api}/chat/conversations/${conversationId}`);
  }

  removeConversationLocally(conversationId: number): void {
    const list = this._conversations$.value.filter(c => c.id !== conversationId);
    this._conversations$.next(list);
  }

  applyLocalMessageUpdate(conversationId: number, preview: string): void {
    const list = this._conversations$.value;
    const idx  = list.findIndex(c => c.id === conversationId);
    if (idx === -1) return;
    const updated = [...list];
    updated[idx] = {
      ...updated[idx],
      last_message_preview: preview,
      unread_count: (updated[idx].unread_count ?? 0) + 1,
      updated_at: new Date().toISOString(),
    };
    updated.sort((a, b) =>
      new Date(b.updated_at ?? 0).getTime() - new Date(a.updated_at ?? 0).getTime()
    );
    this._conversations$.next(updated);
  }
}
