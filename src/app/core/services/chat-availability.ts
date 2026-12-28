import { ConversationDetailResponse } from '../models/chat.model';
import { isValidUserId } from './block.service';

export function chatUnavailable(error: unknown): boolean {
  const body = (error as { error?: { detail?: { code?: string } } } | null)?.error;
  return body?.detail?.code === 'CHAT_UNAVAILABLE';
}

export const CHAT_UNAVAILABLE_MESSAGE = 'Este chat no está disponible. Tu mensaje no se envió.';

/** Solo utiliza identidades explícitas de users; provider_id pertenece a providers. */
export function otherChatUserId(conversation: ConversationDetailResponse | null, currentUserId: unknown): number | null {
  if (!conversation || !isValidUserId(currentUserId)) return null;
  if (conversation.client_id === currentUserId) {
    const id = conversation.provider?.id;
    return isValidUserId(id) && id !== currentUserId ? id : null;
  }
  if (conversation.provider?.id === currentUserId && isValidUserId(conversation.client_id)) {
    const id = conversation.client?.id;
    return id === conversation.client_id && id !== currentUserId ? id : null;
  }
  return null;
}