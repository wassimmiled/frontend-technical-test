import type { Conversation } from '../types/conversation'

export function getInterlocutor(conv: Conversation, userId: number): { id: number; nickname: string } {
  return conv.senderId === userId
    ? { id: conv.recipientId, nickname: conv.recipientNickname }
    : { id: conv.senderId, nickname: conv.senderNickname }
}
