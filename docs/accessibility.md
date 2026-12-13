# Accessibility

Target: WCAG 2.2 AA. This page maps each area of the checklist to what is implemented and how it is verified.
"Automated" = runs in CI or with `npm run test:e2e`; "Manual" = needs a person (protocol at the bottom).

## Commands

```bash
npm test                  # jest + jest-axe + a virtual screen reader (spoken order, who wrote what)
npm run lint              # ESLint with the full jsx-a11y ruleset
npm run test:e2e          # Playwright on desktop and mobile: axe in every state, keyboard, 44 px targets, text spacing,
                          #   forced colours, prefers-contrast, reduced motion, live announcements, accessibility tree
npm run test:lighthouse   # Lighthouse budgets (accessibility must be 100), mobile + desktop
```

Needs Google Chrome (auto-detected, `CHROME_PATH` to override). The e2e commands start their own API and app. The production CSP forbids injected scripts, so tests that inject axe use `bypassCSP`; the CSP itself is tested separately.

## Checklist

| Area | Implemented | Verified by |
|---|---|---|
| **Visual** | Text >= 4.5:1, UI >= 3:1 (computed for every colour pair); visible 3px focus ring; reflow at 320 px / 400% zoom; 200% text size; WCAG 1.4.12 text spacing; state never conveyed by colour alone (alignment, borders, text, `aria-current`, `aria-pressed`); Windows high-contrast / `forced-colors` styles (outlines/borders replace background cues); reduced motion. No informative images: avatars and icons are decorative (`aria-hidden`), emojis have French names. | Automated: axe, Lighthouse, text-spacing, zoom, forced-colors and reflow checks |
| **Screen readers** | Landmarks (`nav`/`main`/`aside`), one `h1` per screen, `lang="fr"`, per-page `<title>` (route announcer), labelled controls, `aria-current`/`aria-pressed`/`aria-expanded`/`aria-sort`. Message thread is a `role="log"` with `aria-live="off"` plus **one dedicated polite announcer** ("Message envoyé", "Nouveau message de X : ...") so nothing is read twice. Message status is text: "Envoi...", "Échec de l'envoi : pas de connexion.", time. Character counter is announced only at thresholds (100/50/20/10/5/0), not per keystroke. "Envoyer" is `aria-disabled` (still focusable) and explains why when pressed empty. | Automated: accessibility-tree assertions, live-region capture in Chrome, jest-axe. Manual: screen reader |
| **Keyboard** | Everything operable by keyboard; skip links ("Aller au contenu", "Aller à la saisie du message"); logical order = DOM order; focus moves to the conversation heading on open and back to the toggle when the emoji picker closes; Escape closes the picker; arrow keys in the emoji grid; Enter sends, Shift+Enter new line (IME aware); scrollable regions are focusable. No single-character shortcuts (WCAG 2.1.4). | Automated: Tab-walk of every control (visible, not obscured - WCAG 2.4.11, focus indicator), no-trap check, Escape check |
| **Hearing** | The app has **no audio or video**, so captions / transcripts do not apply (a check asserts no media elements exist). New-message notifications are visual: an in-page "↓ N nouveaux messages" button and an unread count in the tab title; nothing relies on sound. | Automated (no media, banner, title) |
| **Motor** | All controls >= 44x44 px (checked on mobile for list, table, conversation, picker); form fields >= 16 px so iOS doesn't zoom; no drag, swipe, hover-only or timed interactions; every function has a keyboard path; actions fire on click (pointer cancellation). | Automated: target-size and font-size checks |
| **Cognitive** | Short plain French; same navigation everywhere; consistent labels; errors say what happened and what to do ("Échec de l'envoi : pas de connexion. Réessayer / Supprimer", distinct messages for offline, timeout, rate limit, server pause); text is never lost on a refused send; visible keyboard hint under the field on desktop; no time limits; confirmations are not needed because nothing destructive is irreversible (failed unsent messages can be retried or removed). | Automated: error-message unit tests. Manual: usability review |
| **Real-time** | Messages from others arrive by **polling** (15 s, jittered, paused when the tab is hidden or offline, exponential backoff on errors). Arrivals are announced to screen readers, a user reading history is **not scrolled** (a button offers to jump), the tab title shows the unread count. **Typing indicators, voice messages and calls do not exist** (the API has no such endpoints), so there is nothing to make accessible; when added they must reuse the announcer and follow the patterns above. | Automated: polling, announcement, hidden-tab and banner behaviour (fake clock) |
| **Testing** | ESLint jsx-a11y, jest-axe, a **virtual screen reader** (reading order and who-said-what), axe in Chrome in every UI state (not only the happy path), Lighthouse (100/100). | See commands above; manual protocol below (real screen readers are never automated away) |

## Manual screen-reader protocol

Automated checks (including the virtual screen reader) catch regressions in what is exposed; they cannot tell you how it *feels*. Run before each release with at least VoiceOver + Safari (macOS/iOS) and NVDA + Firefox or Chrome (Windows). TalkBack on Android when possible.

1. Open `/`: the first stop is "Aller au contenu"; landmarks and the "Messages" heading are listed in the rotor / elements list.
2. Browse the conversation list in both modes (Cartes, Tableau). In the table: column headers, sort state, pagination range and "Page X sur Y" are spoken.
3. Open a conversation: focus lands on "<name> - Vous" (level 1 heading); the page title changes.
4. Read the thread: each message is "Vous" or the other person's name, then text, then time. The date separators read naturally.
5. Type a message and press Enter: you hear "Message envoyé" once (not twice). Press "Envoyer" with an empty field: you hear why nothing was sent and focus returns to the field.
6. Go offline (DevTools) and send: you hear "Échec de l'envoi : pas de connexion." and can reach "Réessayer" / "Supprimer".
7. Type until 900+ characters: the remaining count is spoken at 100, 50, 20, 10, 5, 0 only.
8. Open the emoji picker: focus enters the grid; names are spoken ("Pouce levé"); arrows move; Escape closes and returns to the button. Use search and the category buttons.
9. Receive a message (post one as the other participant with curl or a second browser): you hear "Nouveau message de ...". Scroll up first and check you are not moved and that the "nouveaux messages" button works.
10. Repeat key steps at 200% zoom, with Windows high-contrast mode, and with `prefers-reduced-motion`.

Record browser / screen reader versions and any finding in the pull request.
