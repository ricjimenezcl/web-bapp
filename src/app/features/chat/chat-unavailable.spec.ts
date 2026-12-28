import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subject } from 'rxjs';
import { ChatMessage } from '../../core/models/chat.model';
import { ChatService } from '../../core/services/chat.service';
import { ModalService } from '../../core/services/modal.service';
import { PlatformI18nService } from '../../core/services/platform-i18n.service';
import { StorageService } from '../../core/services/storage.service';
import { WebSocketService } from '../../core/services/websocket.service';
import { ContentFilterService } from '../../shared/services/content-filter.service';
import { ChatComponent } from './chat.component';
import { ChatViewComponent } from './chat-view.component';

describe('conservación de borrador en ambas vistas de chat', () => {
  let response: Subject<ChatMessage>;

  beforeEach(() => {
    response = new Subject<ChatMessage>();
    TestBed.configureTestingModule({ providers: [
      FormBuilder,
      { provide: ChatService, useValue: { sendMessage: () => response.asObservable() } },
      { provide: WebSocketService, useValue: { sendTyping: () => {} } },
      { provide: StorageService, useValue: { user: () => ({ id: 7 }) } },
      { provide: PlatformI18nService, useValue: { t: () => 'Error al enviar' } },
      { provide: ContentFilterService, useValue: {} },
      { provide: ModalService, useValue: {} },
      { provide: ActivatedRoute, useValue: {} },
    ] });
  });

  for (const Chat of [ChatComponent, ChatViewComponent]) {
    it(`${Chat.name}: conserva el texto editado mientras llega CHAT_UNAVAILABLE`, () => {
      const chat = TestBed.runInInjectionContext(() => new Chat());
      chat.conversationId = 23;
      chat.messageControl.clearAsyncValidators();
      chat.messageControl.setValue('borrador original', { emitEvent: false });
      chat.send();
      chat.messageControl.setValue('texto editado', { emitEvent: false });
      response.error({ error: { detail: { code: 'CHAT_UNAVAILABLE' } } });
      expect(chat.messageControl.value).toBe('texto editado');
      expect(chat.chatInputError()).toContain('chat no está disponible');
      expect(chat.sending()).toBeFalse();
    });

    it(`${Chat.name}: no borra el borrador nuevo al confirmar un envío anterior`, () => {
      const chat = TestBed.runInInjectionContext(() => new Chat());
      chat.conversationId = 23;
      chat.messageControl.clearAsyncValidators();
      chat.messageControl.setValue('original');
      chat.send();
      chat.messageControl.setValue('nuevo');
      response.next({} as ChatMessage);
      expect(chat.messageControl.value).toBe('nuevo');
    });
  }

  it('no borra el borrador de otra conversación al completarse un envío anterior', () => {
    const chat = TestBed.runInInjectionContext(() => new ChatViewComponent());
    chat.conversationId = 23;
    chat.messageControl.clearAsyncValidators();
    chat.messageControl.setValue('mismo texto');
    chat.send();
    chat.conversationId = 24;
    response.next({} as ChatMessage);
    expect(chat.messageControl.value).toBe('mismo texto');
  });
});