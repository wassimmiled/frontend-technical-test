import type { Conversation } from '../src/types/conversation'
import type { Message } from '../src/types/message'

export const conversation: Conversation = { id: 1, senderId: 1, senderNickname: 'Thibaut', recipientId: 2, recipientNickname: 'Jeremie', lastMessageTimestamp: 1625637849 }
export const message = (over: Partial<Message> = {}): Message => ({ id: 1, conversationId: 1, authorId: 2, timestamp: 1625637849, body: 'Bonjour', ...over })

export const res = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  ({ status, ok: status < 400, headers: { get: (k: string) => headers[k] ?? null }, json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>
export const mockFetch = (handler: Handler) => {
  const fn = jest.fn(async (url: unknown, init?: RequestInit) => handler(String(url), init))
  global.fetch = fn as unknown as typeof fetch
  return fn
}

interface ApiOptions {
  conversations?: unknown[]
  messages?: unknown[] | ((read: number) => unknown[]) // a function lets successive reads differ (polling)
  post?: (body: Record<string, unknown>) => Response | Promise<Response>
}

// A fake of the whole API: lists, messages (GET) and creations (POST).
export function mockApi({ conversations = [conversation], messages = [], post = () => res(200, { id: 77 }) }: ApiOptions = {}) {
  let reads = 0
  return mockFetch((url, init) => {
    if (init?.method === 'POST') return post(JSON.parse(String(init.body)))
    if (url.includes('/messages/')) return res(200, typeof messages === 'function' ? messages(reads++) : messages)
    return res(200, conversations)
  })
}

export const posts = () =>
  (global.fetch as jest.Mock).mock.calls.filter(c => c[1]?.method === 'POST').map(c => JSON.parse(c[1].body) as Record<string, unknown>)
