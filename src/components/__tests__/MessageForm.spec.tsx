import { fireEvent, render, screen } from '@testing-library/react'
import { axe } from 'jest-axe'
import { MAX_MESSAGE_LENGTH } from '../../utils/messages'
import { MessageForm } from '../MessageForm'

const input = () => screen.getByLabelText('Votre message') as HTMLTextAreaElement
const picker = () => screen.queryByRole('group', { name: 'Choisir un émoji' })
const search = (q: string) => fireEvent.change(screen.getByLabelText('Rechercher un émoji'), { target: { value: q } })
const open = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Choisir un émoji', expanded: false }))
  await screen.findByLabelText('Rechercher un émoji')
}
const emoji = (name: string) => screen.getByRole('button', { name })

beforeEach(() => localStorage.clear())

describe('emoji picker', () => {
  it('inserts at the caret, closes, and returns focus to the field', async () => {
    render(<MessageForm onSend={jest.fn()} />)
    fireEvent.change(input(), { target: { value: 'salut !' } })
    input().setSelectionRange(5, 5)
    await open()
    fireEvent.click(emoji('Sourire'))
    expect(input().value).toBe('salut😀 !')
    expect(picker()).not.toBeInTheDocument()
    expect(input()).toHaveFocus()
  })

  it('browses by category, searches everything (accent-insensitive) and shows an empty state', async () => {
    render(<MessageForm onSend={jest.fn()} />)
    await open()
    expect(screen.queryByRole('button', { name: 'Pouce levé' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Gestes' }))
    expect(screen.getByRole('button', { name: 'Gestes' })).toHaveAttribute('aria-pressed', 'true')
    expect(emoji('Pouce levé')).toBeInTheDocument()
    search('coeur')
    expect(emoji('Cœur')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pouce levé' })).not.toBeInTheDocument()
    search('zzzz')
    expect(screen.getByText('Aucun émoji trouvé.')).toBeInTheDocument()
  })

  it('sends an emoji-only message and remembers it under "Récents"', async () => {
    const onSend = jest.fn()
    const { unmount } = render(<MessageForm onSend={onSend} />)
    await open()
    search('feu')
    fireEvent.click(emoji('Feu'))
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(onSend).toHaveBeenCalledWith('🔥')
    unmount()

    render(<MessageForm onSend={jest.fn()} />)
    await open()
    expect(screen.getByRole('button', { name: 'Récents' })).toHaveAttribute('aria-pressed', 'true')
    expect(emoji('Feu')).toBeInTheDocument()
  })

  it('closes with Escape (focus back on its button) and on an outside click', async () => {
    render(<div><p>dehors</p><MessageForm onSend={jest.fn()} /></div>)
    await open()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(picker()).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Choisir un émoji' })).toHaveFocus()
    await open()
    fireEvent.pointerDown(screen.getByText('dehors'))
    expect(picker()).not.toBeInTheDocument()
  })

  it('never inserts past the character limit, and has no axe violations', async () => {
    const { container } = render(<MessageForm onSend={jest.fn()} />)
    fireEvent.change(input(), { target: { value: 'a'.repeat(MAX_MESSAGE_LENGTH) } })
    await open()
    expect(await axe(container)).toHaveNoViolations()
    fireEvent.click(emoji('Sourire'))
    expect(input().value).toHaveLength(MAX_MESSAGE_LENGTH)
  })
})

describe('composer feedback', () => {
  it('keeps "Envoyer" focusable (aria-disabled) and explains why nothing was sent', () => {
    const onSend = jest.fn()
    render(<MessageForm onSend={onSend} />)
    const send = screen.getByRole('button', { name: 'Envoyer' })
    expect(send).toHaveAttribute('aria-disabled', 'true')
    expect(send).not.toBeDisabled()
    fireEvent.click(send)
    expect(onSend).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Écrivez un message avant de l’envoyer.')
    expect(input()).toHaveFocus()
    expect(input()).toHaveAccessibleDescription(/Entrée pour envoyer.*Écrivez un message/)
  })

  it('Enter sends the trimmed text, Shift+Enter does not, and a refusal keeps the text', () => {
    const onSend = jest.fn().mockReturnValueOnce('Trop vite')
    render(<MessageForm onSend={onSend} />)
    fireEvent.change(input(), { target: { value: '  a  ' } })
    fireEvent.keyDown(input(), { key: 'Enter', shiftKey: true })
    expect(onSend).not.toHaveBeenCalled()
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(onSend).toHaveBeenCalledWith('a')
    expect(input().value).toBe('  a  ')
    expect(screen.getByRole('alert')).toHaveTextContent('Trop vite')
    fireEvent.keyDown(input(), { key: 'Enter' })
    expect(input().value).toBe('')
  })

  it('announces the remaining characters only at thresholds, never on every keystroke', () => {
    render(<MessageForm onSend={jest.fn()} />)
    const live = () => screen.queryAllByRole('status').map(s => s.textContent).join('|')
    const typeLength = (n: number) => fireEvent.change(input(), { target: { value: 'a'.repeat(n) } })
    typeLength(899)
    expect(live()).toBe('')
    typeLength(900)
    expect(live()).toContain('100 caractères restants')
    typeLength(901)
    expect(live()).toBe('')
    typeLength(1000)
    expect(live()).toContain('0 caractère restant')
  })
})
