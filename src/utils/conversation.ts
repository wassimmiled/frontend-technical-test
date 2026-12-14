import type { Conversation } from '../types/conversation'

// The other person in a conversation, whichever side the logged user is on.
export function getInterlocutor(conv: Conversation, userId: number): { id: number; nickname: string } {
  return conv.senderId === userId
    ? { id: conv.recipientId, nickname: conv.recipientNickname }
    : { id: conv.senderId, nickname: conv.senderNickname }
}
