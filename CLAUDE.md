# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

leboncoin frontend technical test: a messaging UI on Next.js 15 (**pages router**), React 19, TypeScript, CSS modules. No runtime deps beyond Next/React: keep it that way. UI text is French. `README.md` is the original brief; `docs/architecture.md` and `docs/tasks.md` (each point of the brief: what was built and how it is tested) hold the decisions and the detail (keep them in sync when behaviour changes).

## Commands

```bash
npm run start-server        # mock API on :3005 (no --watch on purpose, see below)
npm run start-server:flaky  # same, ~40% of requests fail with 503 (FLAKY_RATE)
npm run dev                 # app on :3000
npm test                    # jest; single file: npx jest path/to/file.spec.tsx; single test: npx jest -t "name"
npm run test:ci             # jest --ci --coverage --maxWorkers=2 (thresholds in jest.config.js)
npm run lint                # ESLint flat config: next + full jsx-a11y
npm run typecheck           # tsc --noEmit (includes e2e/)
npm run test:e2e            # hermetic stack + Playwright suite in e2e/ (desktop and mobile projects)
npm run test:e2e:full       # test:e2e + smoke test (what CI runs)
npm run test:lighthouse     # hermetic stack + Lighthouse budgets (uses npx)
npm run build && npm run check:bundle     # gzip JS budget per page
npm run audit:prod          # fails on a CRITICAL vulnerability in production deps
npm run smoke -- <url> [api-url]          # post-deployment smoke test
```

- `scripts/with-servers.mjs` builds a production app into `.next-e2e` and serves it on :3101 next to a temporary copy of `e2e/fixtures/seed.db.json` served on :3105. It never touches `.next`, the dev servers or `src/server/db.json`. `E2E_SKIP_BUILD=1` reuses the last build. Chrome is auto-detected (`scripts/chrome.mjs`, `CHROME_PATH`).
- **The API runs without `--watch`**: json-server's watcher reloads the db while it writes and lost an accepted message (~1/16 burst runs, 0/50 without). Restart the API after hand-editing `db.json`; `git checkout src/server/db.json` resets it.
- `Dockerfile` + `docker-compose.yml` run the API and a production build for local/LAN devices. `NEXT_PUBLIC_API_URL` and `ALLOW_HTTP` are build args (CSP/HSTS are fixed at build); json-server needs `--host 0.0.0.0` in a container.
- Don't `next build` into `.next` while `npm run dev` runs (use `NEXT_DIST_DIR=.next-prod`).
- The production CSP blocks injected scripts: anything injecting axe uses `bypassCSP: true`; the CSP is tested unbypassed in `e2e/security.spec.ts`.
- Playwright waits for `aria-disabled` buttons: use `click({ force: true })` to press a deliberately inert one (Envoyer when empty, the "Réessayer dans N s" button).
- Unit tests share `jest/testApi.ts` (`mockApi`, `mockFetch`, `res`, `posts`); `next/link` is mocked globally in `jest/setupFilesAfterEnv.js`. Mock responses need `text()` (the client reads it to enforce a size limit). Re-query after a send: the optimistic bubble is replaced by the real one.
- Jest rarely crashes a worker with SIGSEGV (native, unrelated); re-run.
- React is pinned to `~19.0.9` (19.1+ adds ~11 KB gzip and breaks the budget); Next is `^15.5.x`; `sharp` was removed (no `next/image`).

## Architecture

- **`lib/http.ts`** is the only place calling `fetch`: 8 s timeout, error classification, GET-only retries with jittered backoff (+ `Retry-After`), a circuit breaker (5 failures -> 10 s, `resetCircuitBreaker()` runs before each test), and pickup of responses prefetched by `public/early-fetch.js` (included by `_document`, started while JS loads; single use, falls back to a normal fetch). **`lib/api.ts`** is the domain layer: five endpoints, type-guard validation, size caps, `token` stripped. POSTs carry a `clientId` idempotency key.
- **`hooks/useAsync`**: stale-while-revalidate cache (module state: tests call `clearAsyncCache()`), in-flight dedupe shared with `prefetch()`, abort on unmount, self-retry on `online`. The conversation list lives in `ConversationsContext` (fetched once). `ConversationView` only orchestrates `useSendQueue` (optimistic, serial, rate limited), `useMessagePolling` (15 s, paused when hidden), `useThreadScroll`/`useTabUnread`, `useAnnouncer`; `MessageThread` renders; `PaneHeader` is shared by the conversation and `/new`.
- **Layout**: the visible pane always holds the `<main>` landmark and the `<h1>` (on `/` the list is `<main>`; otherwise the list is `<nav>`). Skeletons, loading states and final screens share geometry, the thread scrolls in a layout effect and `content-visibility` is only on messages older than the latest 30: keep CLS at 0 (Lighthouse budgets enforce it). Every pane has an inline `ErrorBoundary`; the offline banner is in the document flow.
- **Safety**: message text is plain text only; `utils/messages.ts` sanitises and validates (same rules duplicated in `src/server/middleware/conversations.js`, keep in sync); route ids go through `parseId`. The mock-API middleware validates, authorises the author, de-duplicates by `clientId`, stamps timestamps/names server-side, rate limits per IP, blocks PUT/PATCH and strips tokens (`createMiddleware()` is exported for tests).
- **Accessibility is a hard requirement** (see `docs/tasks.md`): the message `log` is `aria-live="off"` and every announcement goes through the single polite status region; controls >= 44px, fields >= 16px; "Envoyer" uses `aria-disabled`; states shown by background colour also need a `forced-colors` outline or border; colours are AA-checked.
- `next.config.js` sets a strict CSP and security headers (dev adds `unsafe-eval`/ws); update it if you add an origin or an inline script.
