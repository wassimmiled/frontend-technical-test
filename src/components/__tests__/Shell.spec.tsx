import { render, screen } from '@testing-library/react'
import { axe } from 'jest-axe'
import { mockFetch, res } from '../../../jest/testApi'
import { ConversationsProvider } from '../../context/ConversationsContext'
import { clearAsyncCache } from '../../hooks/useAsync'
import { Layout } from '../Layout'

describe('Layout: exactly one <main> and one <h1> in the visible pane, in both modes', () => {
  beforeEach(() => {
    clearAsyncCache()
    mockFetch(() => res(200, []))
  })

  it('list screen: the list is <main> with the h1; the placeholder is a labelled aside; no axe violations', async () => {
    const { container } = render(<ConversationsProvider><Layout hasContent={false} /></ConversationsProvider>)
    expect(screen.getByRole('main', { name: 'Conversations' })).toHaveAttribute('id', 'main')
    expect(screen.getByRole('link', { name: 'Aller au contenu' })).toHaveAttribute('href', '#main')
    expect(screen.getByRole('heading', { level: 1, name: 'Messages' })).toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: 'Aperçu' })).toBeInTheDocument()
    await screen.findByText(/Aucune conversation/)
    expect(await axe(container)).toHaveNoViolations()
  })

  it('conversation screen: the list becomes <nav>; the content is <main> and owns the single h1', async () => {
    render(<ConversationsProvider><Layout hasContent activeId={1}><h1>Jeremie - Vous</h1></Layout></ConversationsProvider>)
    expect(screen.getByRole('navigation', { name: 'Conversations' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { level: 1 }))
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    await screen.findByText(/Aucune conversation/)
  })
})
