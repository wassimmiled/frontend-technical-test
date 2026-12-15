import type { Conversation } from '../types/conversation'

/**
 * The other person in a conversation, whichever side the logged user is on.
 *
 * @param conv - The conversation.
 * @param userId - The logged user.
 * @returns The other participant (id and nickname).
 */
export function getInterlocutor(conv: Conversation, userId: number): { id: number; nickname: string } {
  return conv.senderId === userId
    ? { id: conv.recipientId, nickname: conv.recipientNickname }
    : { id: conv.senderId, nickname: conv.senderNickname }
}
