# leboncoin messaging interface

Next.js 15 (pages router), React 19, TypeScript, CSS Modules. No runtime dependency beyond Next and React.
The original statement is in [docs/instructions.md](docs/instructions.md); each point and its tests are in [TASKS.md](TASKS.md).

## Run

```bash
npm install
npm run start-server   # mock API on :3005
npm run dev            # app on :3000
```

Or `docker compose up --build` (API and production build; see [docs/architecture.md](docs/architecture.md) for a phone).
`npm run start-server:flaky` makes ~40% of API calls fail, to see the failure handling.

Checks: `npm test` · `npm run test:e2e` · `npm run test:lighthouse` · `npm run check:bundle` · `npm run lint` · `npm run typecheck`

## What is done

**Required**
- Conversation list, most recent first, with a search by name (case and accents ignored).
- Open a conversation: own URL, list and thread side by side on desktop, one screen at a time on mobile.
- Thread: all messages between the two users, grouped by author, split by day, latest 100 shown ("show earlier" for the rest).
- Send messages: shown at once, sent in order, Enter to send, character counter. A failed message stays with its reason and Réessayer / Supprimer.
- Messages from the other person arrive by themselves (every 15 s), with a "new messages" button and an unread count in the tab title.

**Bonus 1: create a conversation.** `/new` searches users and opens the existing conversation instead of creating a duplicate.

**Bonus 2: failures.** A clear screen and a way out for each case: offline, timeout, server error, rate limit and open circuit (both with a countdown), invalid data, unknown conversation. Pages recover when the network returns. A crash stays inside its pane. A retried send never creates a duplicate.

**Safety.** Text rendered as plain text, messages cleaned and limited (1000 characters, 20 lines), browser rate limit, every API response validated and size-capped, strict CSP and security headers, safe ids in routes.

**Performance.** No UI or data library. Mobile Lighthouse 99-100, LCP about 2 s, layout shift 0. JavaScript 97-107 KB gzip per page, enforced by budgets.

**Accessibility (WCAG 2.2 AA).** One `main` and `h1` per screen, skip links, screen-reader announcements, keyboard use, 44 px targets, high-contrast and reduced-motion support, AA colour palette.

**Confidence.** 103 unit tests, 65 end-to-end tests (desktop and mobile), axe in every state, Lighthouse and bundle budgets, dependency audit, CI, post-deployment smoke test, Docker, opt-in monitoring (`NEXT_PUBLIC_TELEMETRY_URL`).

## Main choices

| Choice | Why |
|---|---|
| Hand-written data layer (`hooks/useAsync`) | Cache, shared requests and abort in ~100 lines, no dependency. SWR or TanStack Query on a bigger team. |
| One HTTP client (`lib/http.ts`) | Timeout, typed errors, GET-only retries with backoff, circuit breaker: a struggling API is not hammered. |
| Optimistic send with an idempotency key | A retry after a lost reply returns the stored message instead of a second one. |
| Polling, not WebSockets | The API has no push. Jittered, paused when hidden, and cheap (`ETag` gives a 304). |
| Early API calls (`public/early-fetch.js`) | Calls start before React loads. No LCP gain measured; kept because it is cheap. |
| No server-side rendering | The user is hard-coded, so it adds nothing yet. It is the next step with real authentication. |

## Why the provided API middleware was changed

The starter middleware only filtered conversations by user. I rewrote it because a client cannot protect a backend, and the brief asks for robust safety guards:

- **It accepted anything:** no validation, and clients chose ids and timestamps. The server now validates and sets them.
- **Anyone could post as anyone:** the author must now be a participant.
- **Retries created duplicates:** a POST with the same `clientId` now returns the stored message.
- **No limits, and PUT and PATCH could overwrite messages:** there is now a per-IP rate limit, and both methods are blocked.
- **`/users` leaked tokens:** they are stripped.
- **`db.json` was read once at start:** it is now read on every request, so new data is visible.

A real backend must enforce the same rules. The app calls only the documented endpoints.

## Limits

Mock API (no real database); hard-coded user; polling, not push; real screen readers and user testing not done; UI text in French.
