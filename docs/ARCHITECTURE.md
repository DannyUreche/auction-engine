# Architecture

This document explains how Licitatii.live is built and, more importantly, **why**. The first half describes the
system: its parts, the main flows and the data. The second half records the decisions that shaped it, each with the
alternatives that were considered and what the choice costs (ADR format).

- Live: https://auction-engine.onrender.com
- API reference: `/swagger-ui.html` (192 endpoints)
- Setup and features: [README](../README.md)

## Contents

1. [Goals and constraints](#1-goals-and-constraints)
2. [System context](#2-system-context)
3. [Building blocks](#3-building-blocks)
4. [Key flows](#4-key-flows)
5. [Data model](#5-data-model)
6. [Cross-cutting concerns](#6-cross-cutting-concerns)
7. [Architecture decisions](#7-architecture-decisions)
8. [Known limits and how it would scale](#8-known-limits-and-how-it-would-scale)

---

## 1. Goals and constraints

**What the system must get right, in order of priority:**

1. **Money and prices are never wrong.** No lost or duplicated bid, no auction sold twice, no balance that goes
   negative, even when many people bid on the same item in the same second.
2. **Everyone sees the same auction at the same time.** A bid must reach every open screen in under a second, and an
   anti-sniping extension must move every countdown.
3. **Trust can be checked, not just claimed.** The bid history of an auction can be verified independently by the
   browser.
4. **It runs for free.** Render free web service (no persistent disk, sleeps when idle), Neon free PostgreSQL,
   GitHub Actions. No paid service is required for any feature; paid ones (Claude API, real Stripe keys) are optional.

**Constraints that follow:** one application instance, no object storage, no message broker, no Redis. Every
decision below was made inside these limits, and section 8 says what would change without them.

## 2. System context

```mermaid
flowchart LR
    User(["Buyer / seller<br/>browser or installed PWA"])
    Admin(["Admin"])

    subgraph Render["Render (Docker, Frankfurt)"]
        App["Spring Boot app<br/>REST API + SSE + scheduled jobs<br/>+ the built React UI"]
    end

    DB[("PostgreSQL<br/>Neon, Frankfurt")]

    User -- "HTTPS: REST + JWT,<br/>Server-Sent Events" --> App
    Admin -- "HTTPS (ROLE_ADMIN)" --> App
    User <-. "WebRTC video, peer to peer<br/>(signaling through the app)" .-> User
    App --> DB

    App -. "SMTP" .-> Mail["Brevo (email)"]
    App -. "Web Push" .-> Push["FCM / Mozilla / Apple push"]
    App -. "tokeninfo" .-> Google["Google sign-in"]
    App -. "REST, test mode" .-> Stripe["Stripe Checkout"]
    App -. "optional" .-> Claude["Claude API"]

    GH["GitHub Actions"] -- "tests, ZAP, Lighthouse,<br/>keep-alive ping, weekly backup" --> App
    GH -- "pg_dump, encrypted" --> DB
```

Every dotted dependency is optional: without its key the feature hides itself and the rest works.

## 3. Building blocks

### Backend (one Spring Boot 4 / Java 21 application)

```mermaid
flowchart TB
    subgraph Web["Web layer"]
        Filters["Security filters<br/>JWT, rate limits, security headers"]
        Controllers["REST controllers<br/>DTOs + Bean Validation"]
        Events["SSE endpoint /api/events"]
    end
    subgraph Domain["Services (business rules)"]
        Bids["BidService + BidRules<br/>bids, auto-bids, buy now"]
        Money["WalletService, OrderService<br/>funds, escrow"]
        Auctions["AuctionScheduler<br/>close, start, Dutch prices"]
        Trust["Auth, 2FA, passkeys,<br/>moderation, shill detection"]
        Discovery["Search, feed, price estimate,<br/>campaigns, market stats"]
    end
    subgraph Data["Persistence"]
        Repos["Spring Data JPA repositories<br/>(row locks where money moves)"]
        Flyway["Flyway migrations V1..V60<br/>+ trigger bids_chain"]
    end
    Filters --> Controllers --> Domain
    Domain --> Repos
    Domain -- "AuctionEvent<br/>(after commit)" --> Events
    Auctions --> Domain
```

| Package | Responsibility |
|---|---|
| `controller` | HTTP only: read the request, take the user from the JWT (`authentication.getName()`), call one service. Never accepts user ids in a body. |
| `service` | All business rules. `IllegalArgumentException` = a broken rule, turned into `400 {"eroare": ...}` by `GlobalExceptionHandler`. |
| `entity` / `repository` | JPA model. Hibernate only validates the schema; Flyway owns it. |
| `config` | Security chain, CSP and headers, OpenAPI, static resources. |

### Frontend (React 19 + Vite, plain JavaScript)

| Module | Responsibility |
|---|---|
| `api.js` | The only place that calls the server: adds the JWT, turns `{"eroare"}` into errors, fires `auth:expired` on 401, `parseDate()` for UTC dates. |
| `events.jsx` | One shared `EventSource` per tab for all subscribers; components refetch through `throttle()`. |
| `pages/`, `components/` | Screens and widgets. Rarely visited pages are lazy chunks. |
| `bidChain.js` | Recomputes the bid hash chain with WebCrypto (see ADR-008). |
| `liveVideo.js` | WebRTC host/viewer for live shows (see ADR-010). |
| `public/sw.js` | Service worker: offline page, push notifications. |

In production Spring serves the built UI; `SpaController` forwards app routes to `index.html` and injects Open Graph
tags for item links.

## 4. Key flows

### 4.1 Placing a bid

The most important path in the system. Two people bidding the same amount at the same moment must produce exactly
one accepted bid.

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant C as BidController
    participant S as BidService
    participant DB as PostgreSQL
    participant E as AuctionEventService
    participant O as Other browsers

    B->>C: POST /api/bids {itemId, amount} + JWT
    C->>S: placeBid(itemId, username, amount)
    S->>DB: SELECT current_price (no lock)
    Note over S: reject at once if already too low<br/>(does not wait for the lock)
    S->>DB: SELECT ... FOR UPDATE (item row)
    Note over S,DB: concurrent bids on this item wait here
    S->>S: rules: started, not own item, minimum increment,<br/>available funds (balance - reserved)
    S->>DB: INSERT bid (trigger adds prev_hash + hash)
    S->>DB: UPDATE item price, end time (anti-sniping)
    S->>S: resolveAutoBids: proxy bids answer in the same transaction
    S-->>C: bid
    C-->>B: 200
    DB-->>E: COMMIT
    E-)O: SSE "bid" (after commit only)
    O->>O: refetch the item (throttled), animate
```

Why it is safe: every path that changes a price (manual bid, auto-bid, buy now, accepted offer, closing) takes the
same row lock, and the checks run **after** the lock with the fresh price. `ConcurrentBidTest` fires 8 identical bids
on real threads and asserts exactly one wins; the load test (200 bidders) found no inconsistency.

### 4.2 From the last bid to a paid seller

```mermaid
stateDiagram-v2
    [*] --> Active: listed (or scheduled start reached)
    Active --> Active: bid (anti-sniping may extend end time)
    Active --> Closed_unsold: end time, no bids
    Active --> Paid: end time with a winner, or buy now,<br/>or accepted private offer<br/>(buyer's money moves to escrow)
    Paid --> Shipped: seller adds courier + AWB
    Paid --> Refunded: not shipped in 5 days
    Shipped --> Completed: buyer confirms, or 7 days pass<br/>(seller is paid)
    Paid --> Disputed: buyer opens a dispute
    Shipped --> Disputed
    Disputed --> Refunded: admin decides
    Disputed --> Completed: admin decides
    Closed_unsold --> [*]
    Completed --> [*]
    Refunded --> [*]
```

`AuctionScheduler` closes expired auctions every 15 s. It re-reads each item with a row lock before closing, so a
bid that committed a millisecond earlier is never overwritten by a stale copy. Deadlines (5 and 7 days) run every
10 minutes and lock each order row.

### 4.3 Live updates

1. A service publishes an `AuctionEvent` (`bid`, `closed`, `update`, `deleted`, `notification`, `message`, ...).
2. `AuctionEventService` receives it with `@TransactionalEventListener(AFTER_COMMIT)`: a rolled-back bid is never
   announced.
3. It writes the event to every open `SseEmitter` (`GET /api/events`, public, 25 s heartbeat).
4. Events carry ids and amounts only. Private things (chat text, notifications, WebRTC offers) are announced as "you
   have something new" and fetched through an authenticated endpoint.

### 4.4 Live video (live shows)

The organizer's camera goes **peer to peer** to each viewer (max 8). The server only relays signaling: offers,
answers and ICE candidates are posted to `LiveStreamService` (in memory) and each peer drains its own inbox; SSE only
says "check your inbox". SDP and IP addresses never reach other visitors.

## 5. Data model

The core tables (60 migrations in total; the rest are features around these: questions, chat, reviews, alerts,
collections, campaigns, moderation, audit log, status checks...).

```mermaid
erDiagram
    USERS ||--o{ ITEMS : sells
    USERS ||--o{ BIDS : places
    ITEMS ||--o{ BIDS : receives
    ITEMS ||--o{ ITEM_PHOTOS : "ordered photos"
    ITEM_PHOTOS }o--|| ITEM_IMAGES : bytes
    ITEMS ||--o| ORDERS : "sold as"
    USERS ||--o{ WALLET_TRANSACTIONS : ledger
    USERS ||--o{ AUTO_BIDS : "proxy max"
    ITEMS ||--o{ AUTO_BIDS : "watched by"
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ PASSKEYS : "WebAuthn keys"

    USERS {
        int id PK
        string username UK
        numeric balance
        bool two_factor_enabled
        bool blocked
    }
    ITEMS {
        int id PK
        int seller_id FK
        int winner_id FK
        numeric current_price
        numeric buy_now_price
        timestamp start_time
        timestamp end_time
        string auction_type "ENGLISH or DUTCH"
        bool active
    }
    BIDS {
        int id PK
        int item_id FK
        int bidder_id FK
        numeric amount
        bool automatic
        timestamp created_at
        string prev_hash
        string hash
    }
    ORDERS {
        int id PK
        int item_id FK
        string status "PAID SHIPPED COMPLETED DISPUTED REFUNDED"
        numeric amount
    }
```

Rules that hold everywhere: ids are `Integer`/`SERIAL`; all timestamps are UTC (`main()` forces the JVM zone, the
frontend appends `Z`); deleting a user anonymizes instead of deleting, so auctions and money stay consistent.

## 6. Cross-cutting concerns

| Concern | How |
|---|---|
| **Authentication** | Stateless JWT (24 h) with claim `pv` = fingerprint of the password hash (ADR-005). Optional TOTP 2FA, passkeys, Google sign-in. |
| **Brute force** | Per-IP limits on auth endpoints, plus per-account limits (`LoginGuard`) because `X-Forwarded-For` can be faked. Dummy BCrypt compare for unknown users (no timing oracle). |
| **Input and output** | Bean Validation on DTOs; one error format `{"eroare": "..."}`; emails never in nested user objects. |
| **Browser hardening** | Strict CSP without inline scripts, HSTS, COOP, Permissions-Policy; checked by `SecurityHeadersTest` and OWASP ZAP in CI. |
| **Outbound calls** | Only to allow-listed hosts (push services, Stripe, Google): no SSRF through user-supplied URLs. |
| **Uploads** | Type from magic bytes, 5 MB, decompression-bomb guard on dimensions before decoding; EXIF/GPS, XMP and IPTC removed from every JPEG (in the browser and again on the server), so a photo never reveals where it was taken. |
| **Observability** | Actuator + Prometheus (admin only), per-minute self-checks for the public `/status` page, grouped server and browser errors in the admin, an external ping that opens a GitHub issue on downtime, a meter of the database's monthly transfer, awake hours and size with warnings to the admins (ADR-014). |
| **Testing** | 250 backend tests, 209 of them on a real PostgreSQL (no H2, no mocks of the database), Vitest for pure frontend logic, 9 Playwright journeys incl. axe-core accessibility and WebRTC, a load test, Lighthouse and ZAP in CI. |
| **Delivery** | Push to `main` -> CI -> Render deploys the Docker image. Encrypted weekly backup with a real restore check. |

## 7. Architecture decisions

Each record: the situation, the decision, what else was considered, and the consequences (good and bad).

### ADR-001: One modular monolith

- **Context:** one developer, one free instance, features that share most data (an auction touches bids, wallet,
  orders, notifications and events in one transaction).
- **Decision:** a single Spring Boot application, split by package and service, one database.
- **Alternatives:** microservices (bids, payments, notifications) with a broker. They would turn today's single
  database transaction into a distributed one (sagas, outbox, idempotent consumers) for no user-visible gain at this
  size, and could not run on the free tier.
- **Consequences:** simple transactions and deploys, one place to debug. Scaling out needs the in-memory state moved
  out first (section 8).

### ADR-002: PostgreSQL with Flyway as the owner of the schema

- **Context:** the schema changed 49 times; production data must survive every change.
- **Decision:** every change is a new versioned migration; Hibernate runs with `ddl-auto=validate` and fails the
  start if the entities and the schema disagree. Database features are used where they are the right tool (a trigger
  for the bid chain, `FOR UPDATE`, `ON CONFLICT DO NOTHING`, native queries for statistics).
- **Alternatives:** `ddl-auto=update` (silent, can't rename or migrate data, no history); a document database (the
  data is relational and the money needs transactions).
- **Consequences:** reproducible databases everywhere (CI, local, Neon); migrations are never edited after release.

### ADR-003: Pessimistic row locks for prices and money

- **Context:** popular auctions receive many bids for the same price step at the same moment. A bid is only valid
  against the latest price, and accepting it also changes the end time, the funds reserved and the auto-bids.
- **Decision:** every path that changes an item's price or an order's state first takes `SELECT ... FOR UPDATE` on
  that row, then checks the rules with fresh data. A lock-free price read rejects bids that are already too low
  before they queue for the lock.
- **Alternatives:**
  - *Optimistic locking (`@Version`)*: correct, but under contention most bidders get a retry error at exactly the
    moment that matters, and auto-bid resolution would need retry loops.
  - *A queue or single writer per auction*: strong ordering, but needs a broker and moves the answer out of the
    HTTP request.
  - *Database constraints alone*: can't express "at least current price + increment, with enough free funds".
- **Consequences:** correctness is easy to reason about and proven by tests and the load test. Contention is per
  item, so different auctions don't block each other. Paths that lock both rows take the item first, then the buyer
  (closing an auction, then holding the money), which avoids deadlocks. A new price-changing path must use the locked
  read; that rule is written down in the project notes.

### ADR-004: Server-Sent Events for live updates

- **Context:** the server must push bids, closings and notifications to many open pages; clients send rarely.
- **Decision:** one public SSE stream (`/api/events`); events are published only after the database commit; the
  browser shares one `EventSource` per tab; messages are small hints and the page refetches through a throttle.
- **Alternatives:**
  - *WebSocket (STOMP)*: two-way, but the traffic is one-way here; it needs its own auth handshake, proxy setup and
    reconnect logic, which `EventSource` provides for free.
  - *Polling*: simple but slow (seconds of delay) and costly with many viewers. It is kept only as a 30 s fallback.
- **Consequences:** plain HTTP through Render's proxy, automatic reconnection, easy to test. Sending still goes
  through REST, which keeps validation and auth in one place. The emitters live in memory, so a second instance
  would need a shared channel (Redis or PostgreSQL `LISTEN/NOTIFY`). `EventSource` can't send the JWT, so a
  signed-in tab adds an event ticket from `/api/users/me` (`?me=`, a token that only opens the stream): the personal
  pings (notification, message, typing, read) go only to the tabs of their recipient, the rest to everyone.

### ADR-005: Stateless JWT that dies with the password

- **Context:** a single instance today, but sessions should not tie a user to one server; a password change must log
  out stolen sessions.
- **Decision:** signed JWT (24 h) carrying `pv`, a fingerprint of the current password hash; the filter rejects a
  token whose fingerprint no longer matches. Two-factor login uses a short "ticket" token with `purpose=2fa` that is
  refused everywhere else.
- **Alternatives:** server sessions (simple revocation, but sticky or shared state); a token blacklist (state again).
- **Consequences:** no session store, and revocation on password change without one. A single stolen token stays
  valid until it expires unless the password changes; the token lives in `localStorage`, so the strict CSP (no
  inline scripts, no third-party scripts except Google sign-in) is part of this decision.

### ADR-006: Passkeys and TOTP implemented without libraries

- **Context:** strong login was a goal; the available Java WebAuthn libraries are large for what is used here.
- **Decision:** implement RFC 6238 (TOTP) and the WebAuthn subset needed (CBOR decoding, COSE ES256/RS256 keys,
  client data, origin and RP id, flags, signature and sign counter) in a few small classes, and test them against a
  software authenticator, including a phishing origin, a replayed challenge and a cloned authenticator.
- **Alternatives:** a WebAuthn library (more complete: attestation formats, more algorithms).
- **Consequences:** small, fully understood code and no dependency to update. The cost is responsibility: no
  attestation verification (not needed for a consumer site) and any spec detail is ours to get right, which is why
  the tests cover the attack cases explicitly.

### ADR-007: Wallet and escrow as a ledger in the same transaction

- **Context:** a marketplace needs "the buyer has paid, the seller is not paid yet" and refunds, without real money.
- **Decision:** each user has a balance plus `wallet_transactions` (top-up, purchase, sale, refund). Available funds
  = balance - prices of active auctions the user leads (computed, not stored). Closing an auction moves the buyer's
  money into an escrow order in the same transaction; the seller is paid on completion. Card top-ups use Stripe
  Checkout in test mode through its REST API, credited once (`ON CONFLICT DO NOTHING` on the session id).
- **Alternatives:** charging cards at bid time (real money, KYC, a company); no escrow (trust problems the app wants
  to show it can solve).
- **Consequences:** every money movement is atomic with the auction change that causes it, and auditable. Real
  payouts would need a payment provider's marketplace product.

### ADR-008: A tamper-evident bid history (hash chain in the database)

- **Context:** bidders must trust that the seller or the operator did not insert or edit bids.
- **Decision:** a PostgreSQL trigger sets `hash = SHA-256(id|prev_hash|item|bidder|amount|created_at|automatic)` on
  every insert, chained per item. The server and the browser (WebCrypto) recompute the chain; the browser also keeps
  receipts of the user's own bids.
- **Alternatives:** hashing in Java (a future insert path could forget it); a blockchain (cost and complexity with no
  extra guarantee here).
- **Consequences:** every insert path is covered by construction. It is tamper-*evident*, not tamper-*proof*: someone
  with database access could rewrite the whole chain, but not without the users' saved receipts disagreeing. The
  canonical format is shared by SQL, Java and JS, and a test compares them.

### ADR-009: Images stored in PostgreSQL

- **Context:** Render's free plan has no persistent disk, and no object storage was available for free without
  another account.
- **Decision:** photos as `bytea` rows, at most 5 per item, 5 MB each (camera photos are shrunk to 2048 px at JPEG quality 0.95 in the browser first, ~10x smaller; small upright JPEGs keep their exact pixels); 480 px thumbnails and 1280 px phone copies (`srcset`) generated on first request
  and stored; hashed static assets cached for a year.
- **Alternatives:** object storage (S3, R2) with signed URLs, the standard answer at scale.
- **Consequences:** one backup covers everything and deletes cascade. The database grows with photos and image bytes
  pass through the app; moving to object storage would only change `ImageStorageService`.

### ADR-010: WebRTC peer to peer with signaling over REST and SSE

- **Context:** live shows need video from the seller to a handful of viewers, for free.
- **Decision:** one `RTCPeerConnection` per viewer, Google's public STUN, signaling through small REST endpoints with
  per-peer inboxes, SSE only for "you have mail". At most 8 viewers.
- **Alternatives:** a media server (SFU) such as LiveKit (scales to many viewers but needs hosting); a paid streaming
  API.
- **Consequences:** zero video traffic through the server. The organizer uploads one stream per viewer, which caps the
  audience, and without a TURN server some mobile networks can't connect.

### ADR-011: Scheduled work inside the application

- **Context:** auctions close, Dutch prices drop, campaigns start and end, orders hit deadlines, AI moderation runs.
- **Decision:** Spring `@Scheduled` jobs in the same process. Each job is safe to repeat: it re-reads rows with a lock
  and skips work that is already done. The jobs that touch the database sit behind a gate (`QuietGate`, ADR-014): while
  nobody uses the site they run only when they know work is due (the next auction end, campaign edge or order
  deadline) or after a safety interval, so the free database can sleep.
- **Alternatives:** a job queue (Quartz with a cluster table, a broker, a cloud scheduler).
- **Consequences:** nothing else to run. With two instances every job would run twice; idempotence prevents damage, but
  a lock (ShedLock) or a leader would be needed to avoid duplicate notifications.

### ADR-012: A frontend without UI, chart or animation libraries

- **Context:** the UI is the first thing people see; bundle size matters on phones (Lighthouse runs in CI).
- **Decision:** React + Tailwind and hand-written SVG/CSS/canvas for charts, maps, confetti and animations; dark mode
  by swapping colour scales from one generated stylesheet instead of `dark:` classes; plain JavaScript. The only heavy
  library, transformers.js for in-browser AI, loads on demand.
- **Alternatives:** a component library and Chart.js/Recharts (faster to write, heavier, harder to make look unique);
  TypeScript (safer refactors, extra build step for a solo project).
- **Consequences:** small bundles, CLS 0 and accessibility 100 in Lighthouse, full control of the look. More code to
  maintain, and no compiler to catch type mistakes, so logic modules are unit-tested.

### ADR-013: Free hosting: Render for the app, Neon for the database

- **Context:** zero budget, and the demo must stay online.
- **Decision:** one Docker image on Render (UI inside the jar), PostgreSQL on Neon (free and not time-limited, unlike
  Render's free database), a GitHub Actions ping every 10 minutes, a weekly encrypted `pg_dump` with a restore test.
- **Alternatives:** a VPS (more control, more maintenance); Render's free PostgreSQL (expires after 30 days).
- **Consequences:** the whole stack costs nothing. The free instance has a cold start after idle periods and limited
  CPU; the app and database are in the same region (Frankfurt) to keep queries fast.

### ADR-014: Living inside the free database's monthly limits

- **Context:** Neon's free plan allows 5 GB of network transfer out of the database and 100 CU-hours of compute a month
  (then it stops the database until the next month) and 1 GB of storage (then writes fail); it sleeps after 5 idle
  minutes and only awake time is billed. On 2026-12-13 the transfer ran out and the site was down for the rest of the
  month. The causes were invisible from inside the app: Render's health check read 100 listings every few seconds,
  a Hibernate `SUBSELECT` fetch loaded the photos of every active listing for each paged list, the admin page reloaded
  every item and user on each live event, and 15-second timers kept the database awake around the clock.
- **Decision:** measure, then remove the waste. A socket factory under the JDBC driver counts every byte and an
  observation handler charges it to the HTTP route or job; per-day totals, the awake time and the database size feed
  an admin page, a warning bar and emails at 50/75/90%. Timers wait behind `QuietGate`; the health check judges the
  database from the app's own traffic; the connection pool keeps nothing open when idle. Public lists are kept in
  memory until any listing changes (an entity listener empties them at once and after the commit); open pages patch
  their lists from the live events instead of reloading; polling stops in hidden or untouched tabs. A daily cleanup
  deletes expired tokens, old read notifications and photos no listing uses; the weekly backup leaves out data the app
  can rebuild. As a last line, an economy mode watches the whole site rather than single addresses (a class can share
  one): when the database sent 8 times the month's pace in the last hour, or 90% of the month is used, cached answers
  live longer and the heavy public reads the cache can't answer share 30 a minute for the whole site (429 past it,
  admins never limited), so a scraper or a looping client costs a minute of refused searches instead of weeks offline.
- **Alternatives:** a paid database plan (removes the cliff, costs money every month); Neon's usage API alone (it lags
  and doesn't say which code used the transfer); a CDN in front of the photos (helps the photos only).
- **Consequences:** a scripted visit of the main pages moves ~0.4 MB out of the database, and an idle site lets it
  sleep.
  Caches add rules to remember: every change to a listing must go through the entity (or call
  `SearchCache.listingsChanged()`), and a cache hit must not open a transaction, since taking a connection wakes the
  database. While nobody is on the site, an auction can close up to a minute late when the month's compute runs low
  (never its result: bids after the end are refused).

### ADR-015: Starting without the database

- **Context:** with Neon stopped for the month (ADR-014), every deploy failed at startup: Flyway migrates and
  Hibernate reads the database's metadata and validates the schema while the application is built, so the process
  exited and Render kept the previous version - which still had the waste that used up the month. The site timed out
  instead of saying what was wrong.
- **Decision:** before the application is built, an `EnvironmentPostProcessor` (`DatabaseStartupCheck`) tries one
  plain connection. When it fails, Hibernate starts without JDBC metadata (dialect and PostgreSQL version given, no
  validation) and a `FlywayMigrationStrategy` (`DatabaseStartup`) holds the migrations back. The pages and
  `/api/health` (`"database": false`) work, a filter answers 503 with the reason for the rest of the API and for any
  request with a token, jobs and writers leave the database alone, and a connection is tried every 30 s; when one
  works, the migrations run, a `Ready` event lets the services load what they keep in memory and the API opens. Later
  connection failures also become 503 (never a 401 that would log the browser out), and the frontend shows a bar that
  offers a reload once `/api/health` says the database is back.
- **Alternatives:** exiting and letting Render restart the instance (it never goes live while the database is down);
  restarting the Spring context in-process once the database returns (fragile with the embedded server).
- **Consequences:** an application that started this way keeps running with Hibernate's dialect defaults and without
  schema validation until the next deploy (a test writes and reads listings, bids and photos in that mode). Code that
  reads the database at startup must listen to `DatabaseStartup.Ready`, not `@PostConstruct` or
  `ApplicationReadyEvent`.

## 8. Known limits and how it would scale

What was measured: the [load test](../load-test/README.md) (200 bidders, 5 auctions, 50 live listeners, on a laptop)
kept every result consistent and delivered every live event (bid to other screens: ~0.4-0.5 s p50, under 1 s p95).
Throughput stopped at ~150 requests/s because the laptop's CPU was shared by the clients, the JVM and PostgreSQL.

| Limit today | Why it exists | Next step |
|---|---|---|
| One instance only | In-memory state: SSE emitters, rate limiters, presence, passkey challenges, WebRTC inboxes | Move it to Redis (or PostgreSQL `LISTEN/NOTIFY` for events), then run 2+ instances behind the load balancer |
| Scheduled jobs per instance | `@Scheduled` in-process | ShedLock on a database table |
| Photos in the database | No free disk/object storage | Object storage + CDN, keep thumbnails |
| Hot auction = one locked row | Correctness first (ADR-003) | Fine for human bidding rates; for much more, a single writer per auction behind a queue |
| Video for 8 viewers | Peer to peer from the organizer | An SFU (LiveKit, mediasoup) |
| Cold starts | Free instance sleeps | Paid instance (~7 USD/month) |
| Monthly database budget | Neon free: 5 GB transfer, 100 CU-hours, 1 GB storage (ADR-014) | Metered with warnings; past it a paid plan, photos behind a CDN |
| No staging environment | Free tier limits | A second Render service + a Neon branch, deployed before production |
