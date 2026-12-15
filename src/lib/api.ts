import type { Conversation } from '../types/conversation'
import type { Message } from '../types/message'
import type { User } from '../types/user'
import { ApiError, request } from './http'

// Domain layer: the API's endpoints, with every response validated before it reaches the UI.
// Caps on what the UI will accept, so a huge or hostile response cannot freeze the page.
const MAX_LIST_ITEMS = 5000
const MAX_RENDERED_BODY = 5000

/**
 * Type guards: the shape of every response is checked at runtime, not trusted.
 *
 * @param v - Any value.
 * @returns True if it is a non-null object.
 */
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
/**
 * Type guard for a finite number.
 *
 * @param v - Any value.
 * @returns True if it is a finite number.
 */
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
/**
 * Type guard for a string.
 *
 * @param v - Any value.
 * @returns True if it is a string.
 */
const isStr = (v: unknown): v is string => typeof v === 'string'

/**
 * Type guard: does this value have every field of a Conversation?
 *
 * @param v - Any value from the API.
 * @returns True if it has the shape of a Conversation.
 */
const isConversation = (v: unknown): v is Conversation =>
  isObj(v) && isNum(v.id) && isNum(v.senderId) && isNum(v.recipientId) &&
  isStr(v.senderNickname) && isStr(v.recipientNickname) && isNum(v.lastMessageTimestamp)

/**
 * Type guard: does this value have every required field of a Message?
 *
 * @param v - Any value from the API.
 * @returns True if it has the shape of a Message.
 */
const isMessage = (v: unknown): v is Message =>
  isObj(v) && isNum(v.id) && isNum(v.conversationId) && isNum(v.authorId) && isNum(v.timestamp) && isStr(v.body)

/**
 * The token returned by /users is deliberately dropped: the UI never needs it.
 *
 * @param v - Any value from the API.
 * @returns The user without its token, or null if it is not a valid user.
 */
const toPublicUser = (v: unknown): Pick<User, 'id' | 'nickname'> | null =>
  isObj(v) && isNum(v.id) && isStr(v.nickname) ? { id: v.id, nickname: v.nickname } : null

/**
 * Keeps only the valid items of an array response (bad ones are dropped, not fatal).
 *
 * @param data - The parsed response.
 * @param guard - Type guard applied to each item.
 * @returns The valid items (at most MAX_LIST_ITEMS).
 * @throws ApiError `invalid-response` if the response is not an array.
 */
function list<T>(data: unknown, guard: (v: unknown) => v is T): T[] {
  if (!Array.isArray(data)) throw new ApiError('invalid-response')
  return data.slice(0, MAX_LIST_ITEMS).filter(guard)
}

/**
 * Like list(), but a 404 (nothing yet) means an empty list.
 *
 * @param path - API path.
 * @param guard - Type guard applied to each item.
 * @param signal - Optional abort signal.
 * @returns The valid items, or an empty array on a 404.
 */
async function listOrEmpty<T>(path: string, guard: (v: unknown) => v is T, signal?: AbortSignal): Promise<T[]> {
  try {
    return list(await request(path, { signal }), guard)
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'not-found') return []
    throw err
  }
}

/**
 * The id of a stored entity from a POST answer; anything else is an invalid response.
 *
 * @param data - The answer to a POST.
 * @returns The id of the stored entity.
 * @throws ApiError `invalid-response` if there is no numeric id.
 */
const createdId = (data: unknown): number => {
  if (isObj(data) && isNum(data.id)) return data.id
  throw new ApiError('invalid-response')
}

/**
 * The conversations of a user (as sender or recipient).
 *
 * @param userId - The logged user.
 * @param signal - Optional abort signal.
 * @returns The conversations the user takes part in.
 */
export const getConversations = (userId: number, signal?: AbortSignal) =>
  listOrEmpty(`/conversations/${userId}`, isConversation, signal)

/**
 * All messages of a conversation; absurdly long bodies are cut.
 *
 * @param conversationId - The conversation.
 * @param signal - Optional abort signal.
 * @returns Its messages (bodies cut at MAX_RENDERED_BODY characters).
 */
export const getMessages = async (conversationId: number, signal?: AbortSignal) =>
  (await listOrEmpty(`/messages/${conversationId}`, isMessage, signal)).map(m =>
    m.body.length > MAX_RENDERED_BODY ? { ...m, body: m.body.slice(0, MAX_RENDERED_BODY) } : m
  )

/**
 * Everyone the user can start a conversation with (id and nickname only).
 *
 * @param signal - Optional abort signal.
 * @returns Every user (id and nickname only).
 */
export async function getUsers(signal?: AbortSignal): Promise<Pick<User, 'id' | 'nickname'>[]> {
  const data = await request('/users', { signal })
  if (!Array.isArray(data)) throw new ApiError('invalid-response')
  return data.map(toPublicUser).filter((u): u is NonNullable<typeof u> => u !== null)
}

/**
 * json-server does not copy URL params into the body, so full payloads are sent. The server is authoritative:
 * it validates, overwrites timestamps/nicknames and returns the stored entity, which we prefer over our own input.
 *
 * @param input - The conversation to create (without its id).
 * @returns The conversation as stored by the server.
 */
export async function createConversation(input: Omit<Conversation, 'id'>): Promise<Conversation> {
  const data = await request(`/conversations/${input.senderId}`, { method: 'POST', body: input })
  return isConversation(data) ? data : { ...input, id: createdId(data) }
}

/**
 * clientId is an idempotency key: re-sending the same message with the same key never creates a duplicate.
 *
 * @param input - The message to send, with its `clientId` idempotency key.
 * @returns The message as stored by the server.
 */
export async function createMessage(input: Omit<Message, 'id'> & { clientId: string }): Promise<Message> {
  const data = await request(`/messages/${input.conversationId}`, { method: 'POST', body: input })
  if (isMessage(data) && data.conversationId === input.conversationId) return data
  const { clientId: _omit, ...rest } = input
  return { ...rest, id: createdId(data) }
}
