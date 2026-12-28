import { ConversationDetailResponse } from '../models/chat.model';
import { chatUnavailable, otherChatUserId } from './chat-availability';

describe('identidad y disponibilidad de chat', () => {
  const conversation = {
    client_id: 7,
    provider_id: 7,
    client: { id: 7 },
    provider: { id: 42 },
  } as ConversationDetailResponse;

  it('usa users.id del proveedor, no providers.id, aunque coincida con client_id', () => {
    expect(otherChatUserId(conversation, 7)).toBe(42);
    expect(otherChatUserId(conversation, 42)).toBe(7);
  });

  it('oculta identidad si faltan datos, son inválidos o no se acredita participación', () => {
    expect(otherChatUserId({ ...conversation, provider: null }, 7)).toBeNull();
    expect(otherChatUserId({ ...conversation, client: null }, 42)).toBeNull();
    expect(otherChatUserId({ ...conversation, client: { ...conversation.client!, id: 8 } }, 42)).toBeNull();
    expect(otherChatUserId(conversation, 99)).toBeNull();
    expect(otherChatUserId(conversation, 0)).toBeNull();
  });

  it('reconoce el código exacto del contrato FastAPI', () => {
    expect(chatUnavailable({ error: { detail: { code: 'CHAT_UNAVAILABLE' } } })).toBeTrue();
    expect(chatUnavailable({ error: { detail: { code: 'OTHER' } } })).toBeFalse();
    expect(chatUnavailable(null)).toBeFalse();
  });
});