import { fireEvent, render, screen } from '@testing-library/react'
import { axe } from 'jest-axe'
import { MessageForm } from '../MessageForm'

const input = () => screen.getByLabelText('Votre message') as HTMLTextAreaElement

describe('composer feedback', () => {
  it('has no axe violations', async () => {
    const { container } = render(<MessageForm onSend={jest.fn()} />)
    expect(await axe(container)).toHaveNoViolations()
  })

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
