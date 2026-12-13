import { getInterlocutor } from '../conversation'

const conv = { id: 1, senderId: 1, senderNickname: 'Me', recipientId: 2, recipientNickname: 'Other', lastMessageTimestamp: 1 }

it('returns the other participant whichever side the user is on', () => {
  expect(getInterlocutor(conv, 1)).toEqual({ id: 2, nickname: 'Other' })
  expect(getInterlocutor(conv, 2)).toEqual({ id: 1, nickname: 'Me' })
})
