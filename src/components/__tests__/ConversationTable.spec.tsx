import { fireEvent, render, screen, within } from '@testing-library/react'
import { axe } from 'jest-axe'
import { ConversationTable } from '../ConversationTable'

const names = ['Élodie', 'Alice', 'Bruno', 'Chloé', 'David', 'Emma', 'Farid', 'Gaëlle', 'Hugo', 'Inès', 'Jules', 'Karim', 'Léa', 'Marc', 'Nina']
const convs = names.map((n, i) => ({ id: i + 1, senderId: 1, senderNickname: 'Me', recipientId: 100 + i, recipientNickname: n, lastMessageTimestamp: 1000 + i }))

const setup = (activeId?: number) => render(<ConversationTable conversations={convs} userId={1} activeId={activeId} />)
const rows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1).map(r => within(r).getAllByRole('cell')[0].textContent!.slice(1))
const status = () => screen.getByRole('status')
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

it('lists the most recent first, 10 per page, with a range summary', () => {
  setup()
  expect(rows()).toHaveLength(10)
  expect(rows()[0]).toBe('Nina')
  expect(status()).toHaveTextContent('1-10 sur 15 conversations')
})

it('paginates without ever leaving the valid range, and resets to page 1 when the page size changes', () => {
  setup()
  const next = screen.getByRole('button', { name: 'Page suivante' })
  const prev = screen.getByRole('button', { name: 'Page précédente' })
  expect(prev).toHaveAttribute('aria-disabled', 'true')
  fireEvent.click(prev)
  fireEvent.click(next)
  expect(screen.getByText('Page 2 sur 2')).toBeInTheDocument()
  expect(rows()).toHaveLength(5)
  expect(status()).toHaveTextContent('11-15 sur 15')
  expect(next).toHaveAttribute('aria-disabled', 'true')
  fireEvent.click(next)
  expect(screen.getByText('Page 2 sur 2')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Lignes par page'), { target: { value: '5' } })
  expect(screen.getByText('Page 1 sur 3')).toBeInTheDocument()
})

it('searches by interlocutor (case and accents ignored), back to page 1, with an empty state', () => {
  setup()
  click('Page suivante')
  fireEvent.change(screen.getByLabelText('Rechercher une conversation'), { target: { value: 'ELO' } })
  expect(rows()).toEqual(['Élodie'])
  expect(status()).toHaveTextContent('1-1 sur 1 conversation')
  fireEvent.change(screen.getByLabelText('Rechercher une conversation'), { target: { value: 'zzz' } })
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
  expect(status()).toHaveTextContent('Aucune conversation ne correspond')
})

it('sorts by name (accent-aware, numeric) and toggles the direction, exposing aria-sort', () => {
  setup()
  const header = screen.getByRole('columnheader', { name: /Interlocuteur/ })
  expect(screen.getByRole('columnheader', { name: /Dernier message/ })).toHaveAttribute('aria-sort', 'descending')
  fireEvent.click(within(header).getByRole('button'))
  expect(header).toHaveAttribute('aria-sort', 'ascending')
  expect(rows().slice(0, 4)).toEqual(['Alice', 'Bruno', 'Chloé', 'David'])
  fireEvent.click(within(header).getByRole('button'))
  expect(rows()[0]).toBe('Nina')
})

it('links rows to their conversation, marks the active one, and has no axe violations', async () => {
  const { container } = setup(15)
  const link = screen.getByRole('link', { name: 'Nina' })
  expect(link).toHaveAttribute('href', '/conversations/15')
  expect(link).toHaveAttribute('aria-current', 'page')
  expect(await axe(container)).toHaveNoViolations()
})
