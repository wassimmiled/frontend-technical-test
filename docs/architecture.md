# Architecture

```
src/
  pages/            index, conversations/[id], new, _app, _document (lang, favicon, early-fetch script)
  components/       Layout, ConversationList/Table, ConversationView, MessageThread, MessageForm, EmojiPicker, ...
  hooks/            useAsync (cache, dedupe, abort), useSendQueue, useMessagePolling, useThread*, useAnnouncer
  context/          ConversationsContext (the list is fetched once for the whole app)
  lib/              http.ts (transport), api.ts (endpoints + validation), errorMessages.ts, prefetch.ts
  utils/            pure helpers: messages (sanitise/validate), format, pagination, rateLimiter, emojis, text
  server/           validation middleware for the mock API (+ its unit tests)
e2e/                Playwright suite (runs against a hermetic stack, see scripts/with-servers.mjs)
```

## Data flow

1. `public/early-fetch.js` starts the GETs the page is sure to need (list, and `/messages/N` or `/users`) while JavaScript loads.
2. `lib/http.ts` is the only place that calls `fetch`. It picks up those early responses once, applies an 8 s timeout, classifies errors (`network | timeout | server | rate-limited | unavailable | client | not-found | invalid-response`), retries GETs with jittered backoff (honouring `Retry-After`), and opens a **circuit breaker** after 5 consecutive failures (10 s cooldown).
3. `lib/api.ts` exposes the five endpoints and validates every response (bad items dropped, 2 MB / 5000 items / 5000 characters caps, `token` stripped, foreign conversation ignored).
4. `hooks/useAsync` gives stale-while-revalidate (50 entries, 5 s freshness), shares in-flight requests with `prefetch()` (hover / focus / touch a conversation), aborts on unmount, keeps stale data when a refresh fails, and retries by itself on the browser's `online` event.
5. `ConversationView` only orchestrates: `useSendQueue` (optimistic, serial, rate limited, idempotency key per message), `useMessagePolling` (15 s, jittered, paused when hidden), `useThreadScroll` / `useTabUnread` (don't yank a reader of history; unread button and tab-title count), `useAnnouncer` (the single polite live region), and `MessageThread` renders the list.

## Failure handling

Each screen shows its own error with a retry. `ErrorState` counts down while the breaker is open. A failed message stays in the thread with its reason and Réessayer / Supprimer; retrying re-sends the same `clientId`, so the server returns the stored message instead of creating a second one. Error boundaries wrap each pane (resettable on navigation) and the app.

## Layout stability

The skeleton, the loading state and the real screen share geometry; the thread is scrolled in a layout effect; `content-visibility` is only applied to messages older than the latest 30. CLS is 0 and budgeted.

## Measured and rejected

- Early fetch (kept): API calls start about twice as early (~95 -> ~45 ms locally) but Lighthouse LCP did not change, because it is bound by hydrating React. It stays because it is cheap and falls back safely, not because a gain was measured.
- Lazy-loading the emoji picker with `next/dynamic`: +1 KB of loader, LCP unchanged.
- React 19.1+: +11 KB gzip on every page, so React is pinned to the 19.0 patch line (Dependabot ignores its minor bumps).
- Server rendering: it would bypass the browser-level failure tests (the API calls happen on the server) and needs real authentication to be worth it.
- `json-server --watch`: its reload can overwrite a just-accepted write (1 loss in 16 burst runs, 0 in 50 without it).

## Checks

`npm run lint | typecheck | test | test:e2e | test:lighthouse | check:bundle | audit:prod | smoke`. The e2e and Lighthouse commands start their own API (temporary copy of `e2e/fixtures/seed.db.json`, port 3105) and app (3101). Needs Google Chrome (`CHROME_PATH` to override). The production CSP forbids injected scripts, so tests that inject axe use `bypassCSP`; the CSP is tested separately.

## Run with Docker

`docker compose up --build` starts the mock API (:3005) and a production build of the app (:3000). To try it on a phone or tablet on the same network: `API_URL=http://<your-machine-ip>:3005 docker compose up --build`, then open `http://<your-machine-ip>:3000` (`WEB_PORT` changes the port if 3000 is taken). The API address is built into the bundle because the browser, not the container, calls it. The stack is plain HTTP, so HSTS and the https upgrade are off (`ALLOW_HTTP`, set at build time because the headers are fixed then). Data resets on `docker compose down`.
