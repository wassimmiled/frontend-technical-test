// One message of a conversation. `timestamp` is in seconds.
export interface Message {
  id: number
  conversationId: number
  authorId: number
  timestamp: number
  body: string
  clientId?: string // idempotency key, echoed by the API
}