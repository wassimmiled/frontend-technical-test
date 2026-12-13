# leboncoin messaging - frontend technical test

A messaging UI (conversation list, thread, sending, creating a conversation) built with **Next.js 15 (pages router), React 19, TypeScript and CSS modules**. No runtime dependency besides Next and React. The UI is in French. The original statement is in [docs/instructions.md](docs/instructions.md).

## Run it

```bash
npm install
npm run start-server    # API on :3005 (json-server + validation middleware)
npm run dev             # app on :3000
npm test                # unit + component tests
npm run test:e2e        # builds the app, serves it with a throw-away database, runs the Playwright suite
```

`npm run start-server:flaky` makes ~40% of API calls fail with a 503, to see the failure handling live. Other checks: `npm run lint`, `typecheck`, `test:lighthouse`, `check:bundle`, `smoke -- <url>`.

## What is delivered

- **Required**: conversation list (most recent first) -> select -> thread -> type and send. Desktop shows list and thread side by side; mobile shows one screen at a time. Every conversation has its own URL.
- **Bonus 1**: `/new` searches the users and opens the existing conversation instead of creating a duplicate.
- **Bonus 2**: every failure has a clear, specific screen and a way out: offline, timeout, 5xx, rate limit, circuit open (with a live "Réessayer dans N s"), garbage data, unknown conversation. Pages recover by themselves when the network returns, and a crash in one pane doesn't blank the other.
- **Beyond the brief**: performance, accessibility and test confidence (below), plus a table view of the list (search, sort, pagination), an emoji picker, and messages from the other person arriving live.

## Decisions, and what they cost

| Decision | Why | Trade-off |
|---|---|---|
| No UI, state or data library | ~100 KB of JS, small surface, the brief only requires Next/React | The data layer (`useAsync`: cache, dedupe, abort) is hand-written. In a bigger team I would use SWR or TanStack Query. |
| List and thread side by side on desktop | The usual messaging UX; selection stays visible | The desktop sketch shows two separate screens. |
| Optimistic send + idempotency key + serial queue | Flaky networks must never lose or duplicate a message | Three small hooks to understand (`useSendQueue` and friends). |
| Polling every 15 s, not WebSockets | The API has no push; polling is jittered and paused when the tab is hidden | Up to 15 s of latency. |
| `public/early-fetch.js` starts the API calls before React loads | The calls start about twice as early (~45 ms instead of ~95 ms locally) and are reused, never duplicated | A tiny global script that falls back to a normal fetch on any failure. **No LCP gain measured in the lab** (LCP is bound by hydrating React): kept because it is cheap and should help on slower links, not because a gain is proven. |
| Validation middleware on the mock API | json-server validates nothing; a real backend must | I changed provided infra. The app also works with the original server (checked), minus idempotency. The API runs without `--watch`: its reload lost an accepted message once in 16 runs. |
| No server-side rendering | The user is hard-coded, so personalised HTML has no real value yet | LCP stays at ~2.1 s on throttled mobile (see below). |

## Safety guards

Client: text is rendered as text only (no HTML); messages are sanitised (control and bidi characters stripped), capped at 1000 characters and 20 lines, and rate limited (burst of 5, then one every 2 s); GET retries use jittered backoff, POSTs are never retried blindly; a **circuit breaker** stops hammering a failing backend; every response is validated (bad items dropped, size and count capped, tokens stripped); strict **CSP** and security headers. API middleware: strict validation, author must belong to the conversation, server-side timestamps and names, idempotent POSTs, per-IP rate limiting, no PUT/PATCH, no tokens in responses. Details in [docs/architecture.md](docs/architecture.md).

## Measured results

Lighthouse on a production build, mobile throttled (median of 3). Budgets are enforced in CI.

| | Performance | Accessibility | Best practices | CLS | LCP |
|---|---|---|---|---|---|
| Home / new, mobile | 100 / 100 | 100 | 100 | 0 | 1.8 s / 1.9 s |
| Conversation, mobile | 99 | 100 | 100 | 0 | 2.1 s |
| Any page, desktop | 100 | 100 | 100 | 0 | ~0.5 s |

JavaScript: 111 KB gzip on the heaviest page (budget 112 KB). Layout is stable by construction: the skeleton, the loading state and the final screen share their geometry, the thread is scrolled before paint, and `content-visibility` is only used on old rows. During development a 0.21 layout shift appeared on the conversation page (the composer and thread showing up late, plus height guesses on every row) and was fixed; Lighthouse now enforces CLS. Things measured and rejected (lazy-loaded emoji picker, newer React) are in [docs/architecture.md](docs/architecture.md).

## Quality

- **116 unit/component tests** (94% statements, 85% branches, thresholds enforced) including a virtual screen reader that checks the spoken order.
- **35 end-to-end scenarios** on desktop and mobile against the real API on a temporary database: user journeys, XSS, burst limiting, every failure mode (including a reply lost after the server stored the message: exactly one message exists after the retry), security headers and CSP, and axe in every state.
- **Accessibility** (WCAG 2.2 AA target): 0 axe violations in all states, keyboard walk without traps or obscured focus, 44 px targets, text spacing, forced colours, reduced motion. See [docs/accessibility.md](docs/accessibility.md).
- ESLint with the full jsx-a11y ruleset, strict TypeScript, bundle and Lighthouse budgets, `npm audit` gate, Dependabot, a post-deploy smoke test, and a CI workflow (`.github/workflows`) that has been run step by step locally but not yet on GitHub.

## Limits and next steps

- **No authentication**: the logged user is hard-coded, as in the brief.
- **Real screen readers have not been run**: a manual protocol is in [docs/accessibility.md](docs/accessibility.md).
- **LCP is bounded by hydrating React**: server rendering would roughly halve it, but needs real authentication and per-request rendering.
- `npm audit` reports 2 build-time findings in PostCSS bundled with Next 15; the fix is Next 16, a deliberate major upgrade.
- UI strings are hard-coded in French (no i18n catalogue).
