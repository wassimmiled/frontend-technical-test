# Work done, task by task

Each point of the brief (`docs/instructions.md`, also the original `README.md`) with what was built and how it is tested. Design choices are in
[docs/architecture.md](docs/architecture.md).

## How testing is managed

| Layer | Tool | What it proves | Command |
|---|---|---|---|
| Unit and component | Jest, Testing Library, jest-axe (119 tests) | Logic, rendering, behaviour and accessibility of each piece, with the API faked at the `fetch` boundary (`jest/testApi.ts`) | `npm test` |
| API rules | Jest on the middleware (`src/server/__tests__`) | Validation, authorship, idempotency, rate limit and token stripping, without starting a server | `npm test` |
| End to end | Playwright, desktop and mobile projects (69 pass, 3 skipped on purpose because they only apply to one viewport) | The real built app against a real API: flows, failures simulated at network level, security headers, accessibility | `npm run test:e2e` |
| Performance | Lighthouse budgets, bundle size budget | Mobile and desktop scores, LCP, CLS, gzip JS per page | `npm run test:lighthouse`, `npm run check:bundle` |
| Static | ESLint (Next + full `jsx-a11y`), `tsc` strict | Style, accessibility lint, types | `npm run lint`, `npm run typecheck` |
| Supply chain | `npm audit` gate, Dependabot | No critical vulnerability in production dependencies | `npm run audit:prod` |
| After deployment | Smoke test | The deployed app and API are up and correctly configured | `npm run smoke -- <url>` |

- **Hermetic:** `scripts/with-servers.mjs` builds a production app and serves it next to a throw-away copy of the seed database (`e2e/fixtures/seed.db.json`). Tests never touch your dev servers or `db.json`.
- **Coverage thresholds** (statements 80, branches 70, functions 80, lines 80) fail CI; the current numbers are 93.8, 85.2, 90.7 and 96.4.
- **CI** (`.github/workflows/ci.yml`) runs two jobs: lint, types, unit tests with coverage, build, bundle budget, audit; then end to end, accessibility, Lighthouse and the smoke test. Failures are retried once in CI to absorb a flaky runner, never locally.
- **Rule of thumb:** a rule that matters is tested at the lowest level that can prove it, and again end to end if it depends on the browser (headers, focus, announcements).

## Required

### Display a list of all the conversations
- **Done:** the list loads once (`ConversationsContext`) and shows the most recent conversation first, with the other person's name and the date of the last message. Loading, empty and error states each have their own screen. Every row is a real link.
- **Tested:**
  - Unit: order, names, empty and error states, no axe violation (`ConversationList.spec.tsx`).
  - End to end: `lists the conversations, most recent first` (`messaging.spec.ts`).
  - Sorting and dates: `format.spec.ts`, `conversation.spec.ts`.

### Allow the user to select a conversation
- **Done:** each conversation has its own URL (`/conversations/:id`), so the back button, reload and sharing work. Desktop shows list and thread side by side; mobile shows one screen at a time. Hovering, focusing or touching a row starts loading its messages. An unknown id gets an explanation and a way back.
- **Tested:**
  - End to end: `opens a conversation: heading, title, messages`, `unknown conversation: explained, with a way back`.
  - Unit: landmarks and the single `h1` per screen (`Shell.spec.tsx`), prefetch sharing one request (`useAsync.spec.tsx`).
  - Every route at every viewport with no horizontal scroll (`accessibility.spec.ts`).

### Inside the conversation, a list of all the messages between the two users
- **Done:** messages are sorted oldest first, grouped by author within five minutes, split by day, and rendered as plain text. Only the latest 100 are in the page; older ones load on request. The thread stays at the bottom unless the reader is looking at history.
- **Tested:**
  - Unit: plain text, the 100-message cap and "show earlier" (`ConversationView.spec.tsx`); the virtual screen reader reads the thread in order and says who wrote each message (`screenReader.spec.tsx`).
  - End to end: `messages are plain text: HTML and scripts are not executed`, and `slow server: a skeleton holds the layout (no jump)`.
  - Layout shift: Lighthouse CLS is budgeted at 0.

### As a user, type and send new messages in this conversation
- **Done:** optimistic send (the message appears at once), one at a time and in order, with a rate limit in the browser. A failed message stays visible with its reason and Réessayer / Supprimer. Enter sends, Shift+Enter adds a line. Each message carries an idempotency key (`clientId`).
- **Tested:**
  - Unit: shown at once and announced (`ConversationView.spec.tsx`), sends in order, retry reuses the same key, Enter and Shift+Enter, the text is kept when refused (`MessageForm.spec.tsx`).
  - End to end: `sends a message: shown at once, announced, and stored by the server`; `the 6th message in a burst is refused`.

## Safety guards

| Guard | Where | How it is tested |
|---|---|---|
| Text is rendered as text, never HTML | React rendering, no raw HTML anywhere | End to end `messages are plain text`; unit in `ConversationView.spec.tsx` |
| Sanitising: control, invisible and bidi characters removed, emoji sequences kept, length 1000, 20 lines | `utils/messages.ts`, repeated in the middleware | `safety.spec.ts`, `messages.spec.ts` |
| Rate limiting in the browser (burst of 5, then one per 2 s) and a cap of 10 unsent messages | `utils/rateLimiter.ts`, `useSendQueue` | `safety.spec.ts`; end to end burst test. The cap of 10 unsent messages has no dedicated test |
| Responses are validated: bad items dropped, 2 MB, 5000 items and 5000 characters capped, tokens stripped | `lib/api.ts`, `lib/http.ts` | `api.spec.ts` (oversized, malformed, non-array); end to end `garbage from the server never crashes the app` |
| Route ids are digits only | `parseId` | `messages.spec.ts` |
| Safe retries: only GET is retried, with jittered backoff; POST is never retried blindly | `lib/http.ts` | `api.spec.ts` |
| Circuit breaker: 5 failures open it for 10 s | `lib/http.ts` | `api.spec.ts`; end to end `circuit breaker` |
| Strict CSP and security headers, no framing | `next.config.js` | End to end `security headers are present and the app runs under the CSP`, `cannot be embedded` |
| API side: strict validation, author must be a participant, server timestamps and names, idempotent POST, per-IP rate limit, PUT/PATCH blocked, no tokens | `src/server/middleware/conversations.js` | `middleware.spec.js` (every rule), end to end `the API enforces its rules over HTTP` |
| Dependencies | `npm audit` gate, Dependabot, React pinned | CI step `audit:prod` |

## Bonus 1: create a conversation

- **Done:** `/new` lists the other users with a search (accents and case ignored). Choosing someone opens the conversation that already exists instead of creating a second one; otherwise it creates one, adds it to the list and opens it. A double click cannot create two.
- **Tested:**
  - Unit: reuses the existing conversation, hides the current user, filters, sends a complete payload, shows an error on failure (`NewConversation.spec.tsx`).
  - API: returns the existing conversation in either direction, takes nicknames from the users table (`middleware.spec.js`).
  - End to end: `creates a new conversation (bonus 1), persists it, and never duplicates it`.
  - The double-click lock has no dedicated test.

## Bonus 2: the infrastructure is shaky

- **Done:** every failure has a specific screen and a way out: offline, timeout, 5xx, rate limit (with a countdown), open circuit breaker (with a countdown), invalid data, unknown conversation. Pages retry by themselves when the network returns. A crash in one pane does not blank the other. A failed message keeps its text, and retrying cannot create a duplicate.
- **Tested end to end, with failures simulated in a real browser (`resilience.spec.ts`):**
  - API down, then recovery without reloading.
  - Recovery when the browser comes back online.
  - A 503, then a successful retry.
  - The circuit breaker stops the calls and shows a countdown.
  - A 429 with a countdown.
  - Garbage from the server.
  - An unknown conversation.
  - Offline: a failed send explains why and succeeds once back online.
  - A reply lost after the server stored the message does not duplicate it on retry (idempotency).
  - A slow server holds the layout.
- **Tested in unit tests:** retries and `Retry-After` (`api.spec.ts`), breaker screen countdown and automatic retry on `online` (`Shell.spec.tsx`), the error boundaries, the offline banner, and one plain-language cause per failure (`errorMessages.spec.ts`).
- **Manual:** `npm run start-server:flaky` makes about 40% of API calls fail with a 503.

## Make the app better

### Performance
- **Done:** no UI or data library; `public/early-fetch.js` starts the API calls while React loads; stale-while-revalidate cache with request sharing; cheap polling (the API's `ETag` makes an unchanged poll a bodyless 304, paused when the tab is hidden); only the latest 100 messages rendered; `content-visibility` on old rows; skeletons with the same geometry as the real screens; cache headers on the public files.
- **Tested:** Lighthouse budgets on mobile and desktop (performance 99 to 100, mobile LCP about 2 s, CLS 0); bundle budgets per page (97 to 112 KB gzip, CI fails above the limit); `useAsync.spec.tsx` for the cache; early-fetch pickup in `api.spec.ts`; end to end `hidden tabs make no requests`.
- **Measured and rejected** (worse or no better): lazy-loaded emoji picker, newer React, server rendering. See [docs/architecture.md](docs/architecture.md).

### Accessibility (WCAG 2.2 AA)
- **Done:** one `main` and one `h1` per screen, a skip link, a log region with a single polite announcer, controls of at least 44 px, fields of at least 16 px, visible focus, forced-colors, `prefers-contrast` and reduced-motion support.
- **Tested:**
  - axe in every UI state on both viewports (`accessibility.spec.ts`), and `jest-axe` in the component tests.
  - A virtual screen reader (`screenReader.spec.tsx`).
  - Keyboard: Tab order, focus never hidden, emoji picker is not a trap.
  - Text spacing, 400% zoom, target sizes.
  - ESLint with the full `jsx-a11y` ruleset on every build.
  - Lighthouse accessibility score of 100 on every page.
- **Not covered:** real screen readers (NVDA, JAWS, VoiceOver, TalkBack) and tests with users.

### Tests and confidence in the deployment
- **Done:** the whole pipeline above, a post-deployment smoke test, a Docker setup that runs the API and a production build locally (also from another device on the network), and opt-in field monitoring (`NEXT_PUBLIC_TELEMETRY_URL`).
- **Tested:** the CI workflow runs every gate on each push; `telemetry.spec.ts` checks that nothing is sent without an endpoint and that only the metric or error text and the page path are sent; the Docker stack was run and opened from a phone-sized browser over the local network.

## Beyond the brief

| Feature | Tested by |
|---|---|
| Table view of the list: search, sortable columns, pagination, choice remembered | `ConversationTable.spec.tsx` (pagination bounds, search, sort with `aria-sort`), `ConversationList.spec.tsx`, end to end `table view` |
| Emoji picker: categories, search, recents, arrow keys, never past the character limit | `MessageForm.spec.tsx`, `emojis.spec.ts`, end to end `sends an emoji chosen in the picker`, `arrow keys move through the emoji grid` |
| Messages from the other person arriving live, with a polite announcement and an unread button | `ConversationView.spec.tsx` (polling, hidden tab, unread button), end to end `new messages are announced politely` |
| Tab title shows the unread count while the tab is in the background | No dedicated test (the page title itself is checked in `opens a conversation`) |

## Known limits

The API is a mock (no real database, one hard-coded user, every user shares one placeholder token). Updates arrive by polling every 15 s because the API has no push. First paint is bound by React hydration; server rendering would help but needs real authentication. Real screen readers and user testing have not been done.
