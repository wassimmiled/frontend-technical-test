// A conversation between two users; the list shows it from the logged user's side. Timestamps are in seconds.
export interface Conversation {
  id: number
  recipientId: number
  recipientNickname: string
  senderId: number
  senderNickname: string,
  lastMessageTimestamp: number,
}