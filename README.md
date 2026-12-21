<div align="center">

# Licitatii.live

**A real-time auction marketplace, built from scratch: every bid reaches every open screen in the same second.**

[![CI](https://github.com/DannyUreche/auction-engine/actions/workflows/ci.yml/badge.svg)](https://github.com/DannyUreche/auction-engine/actions/workflows/ci.yml)
[![CodeQL](https://github.com/DannyUreche/auction-engine/actions/workflows/codeql.yml/badge.svg)](https://github.com/DannyUreche/auction-engine/actions/workflows/codeql.yml)
![Java 21](https://img.shields.io/badge/Java-21-orange)
![Spring Boot 4](https://img.shields.io/badge/Spring%20Boot-4-6DB33F)
![React 19](https://img.shields.io/badge/React-19-61DAFB)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791)

[**Live demo**](https://auction-engine.onrender.com) · [API docs](https://auction-engine.onrender.com/swagger-ui.html) · [Architecture and decisions](docs/ARCHITECTURE.md) · [Status page](https://auction-engine.onrender.com/status)

<img src="docs/screenshots/live-bid.gif" width="640" alt="Two phones on the same auction: a bid placed on one appears on the other within a second">

<sub>Recorded on the real app, no edits: Ana bids on her phone and Radu's screen shows it within a second, then Radu answers.<br>
The interface is in Romanian, with an English toggle. Free hosting: the first visit can take a minute while the server wakes up.</sub>

[Tour for reviewers](#a-10-minute-tour-for-reviewers) · [Screen by screen](#the-whole-app-screen-by-screen) · [How a bid travels](#how-a-bid-travels) · [Problems I ran into](#problems-i-ran-into) · [Features](#features) · [Architecture](#architecture) · [Run it](#running-locally)

</div>

Licitatii.live is a full-stack auction site: classic, Dutch, scheduled and live-video auctions, proxy bidding with
anti-sniping, a wallet with escrow, seasonal sales, a recommendation feed that learns, passkeys, and an interface that
installs as an app on phones and laptops. Auctions close by themselves, pick the winner and open the order; buyers
and sellers hear about it in the app, by email and by push notification.

I built it alone, in about a month, and ran it in production on free hosting the whole time. The free limits
shaped a large part of the engineering, and the most useful lessons came from them (see
[Problems I ran into](#problems-i-ran-into)).

## At a glance

| | |
|---|---|
| **197** REST endpoints, all documented in Swagger | **61** Flyway migrations, 15 architecture decision records |
| **301** backend tests, 224 of them against a real PostgreSQL | **147** frontend unit tests + **9** browser tests (Playwright) |
| ~**24k** lines of Java, ~**28k** lines of React | **380** commits since 22 November 2026 |
| **0** chart, animation or 3D libraries: plain SVG, CSS, canvas and a Web Worker | OWASP ZAP, CodeQL, axe-core and Lighthouse on every push |

## How a bid travels

What happens between Ana's tap and Radu's screen in the animation above:

```mermaid
sequenceDiagram
    autonumber
    participant A as Ana's phone
    participant API as Spring Boot
    participant DB as PostgreSQL
    participant R as Radu and every other tab
    A->>API: POST /api/bids {itemId, amount} with her JWT
    API->>DB: SELECT ... FOR UPDATE on the item row
    Note over API,DB: under the lock: minimum increment, free money in her wallet,<br/>anti-sniping (a bid in the last 2 minutes adds 2 minutes)
    API->>DB: INSERT the bid (a trigger chains its SHA-256 hash)
    API->>DB: proxy bids answer while someone's maximum can still beat her
    API->>DB: COMMIT
    API-->>R: SSE "bid" event, sent only after the commit
    API-->>A: 200 with the bid and its hash, kept by her browser as a receipt
    R->>R: price rolls, "+25 RON · ana" chip
    API--)R: Radu was outbid: bell, email and push, in the background
```

Nothing reaches other screens before the database has committed it, so a bid that fails never flashes on anyone's
screen, and two identical bids sent at the same moment are serialized by the row lock: exactly one is accepted.

## A 10-minute tour for reviewers

The places in the code where the interesting decisions live:

| What | Where | Why it is worth a look |
|---|---|---|
| Placing a bid | [`BidService`](src/main/java/com/DannyU/auction_engine/service/BidService.java), [`ConcurrentBidTest`](src/test/java/com/DannyU/auction_engine/service/ConcurrentBidTest.java) | Row locks on the price and the wallet, proxy bidding, anti-sniping. The test fires 8 identical bids from 8 threads and expects exactly one to win |
| Tamper-evident bid history | [`V39__bid_hash_chain.sql`](src/main/resources/db/migration/V39__bid_hash_chain.sql), [`BidChainService`](src/main/java/com/DannyU/auction_engine/service/BidChainService.java), [`bidChain.js`](frontend/src/bidChain.js) | A PostgreSQL trigger chains every bid with SHA-256; Java and the browser (WebCrypto) recompute the same chain |
| Passkeys and 2FA without libraries | [`WebAuthn`](src/main/java/com/DannyU/auction_engine/service/WebAuthn.java), [`Cbor`](src/main/java/com/DannyU/auction_engine/service/Cbor.java), [`Totp`](src/main/java/com/DannyU/auction_engine/service/Totp.java) | WebAuthn and RFC 6238 written from the specs; tests cover phishing origins, replayed challenges and cloned authenticators |
| Live updates | [`AuctionEventService`](src/main/java/com/DannyU/auction_engine/service/AuctionEventService.java), [`events.jsx`](frontend/src/events.jsx) | Events leave only after the commit; one SSE connection per tab carries bids, chat, typing and WebRTC signaling |
| Search that forgives | [`SmartSearch`](src/main/java/com/DannyU/auction_engine/service/SmartSearch.java) | Typos, Romanian word forms, synonyms and "did you mean", with an in-memory vocabulary instead of per-row fuzzy SQL (about 30x faster) |
| Recommendations | [`RecommendationService`](src/main/java/com/DannyU/auction_engine/service/RecommendationService.java) | A profile from views, watches, bids and purchases that fades over a week, mixed with popularity by confidence, with a reason for every pick |
| Living within a free database | [`CountingSocketFactory`](src/main/java/com/DannyU/auction_engine/config/CountingSocketFactory.java), [`QuietGate`](src/main/java/com/DannyU/auction_engine/service/QuietGate.java), [`DbEconomy`](src/main/java/com/DannyU/auction_engine/service/DbEconomy.java) | Every byte read from the database is counted per route; timers let the database sleep; an economy mode kicks in before the monthly quota runs out |
| Starting without a database | [`DatabaseStartupCheck`](src/main/java/com/DannyU/auction_engine/config/DatabaseStartupCheck.java) | The app boots, serves the UI and answers 503 with a reason, then migrates and opens by itself when the database is back |
| Brute-force protection | [`LoginGuard`](src/main/java/com/DannyU/auction_engine/service/LoginGuard.java) | Limits per IP and per target account, a constant-time code check, bounded memory under a flood |
| Animated background off the main thread | [`dotGridEngine.js`](frontend/src/backgrounds/dotGridEngine.js), [`dotGrid.worker.js`](frontend/src/backgrounds/dotGrid.worker.js) | A canvas drawn in a Web Worker on an OffscreenCanvas, so an idle page costs the main thread almost nothing |

For the reasoning behind each choice (why SSE and not WebSockets, why row locks, why photos live in PostgreSQL,
...), read the 15 decision records in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Problems I ran into

Real incidents from running the site, and what changed because of them.

- **The database ran out of its monthly transfer and the site went down.** Neon's free plan allows 5 GB of data
  out per month. On 13 December the site used it up and Neon suspended the database until the next month. Nobody
  could tell where the bytes had gone, so I added a socket factory that counts every byte read from the database
  and charges it to the HTTP route or background job that caused it. That found four causes: the host's health check
  was loading the full list of active auctions every few seconds; a Hibernate `SUBSELECT` fetch loaded the photos of
  every active item for each page of results; a job reloaded every Dutch auction every 15 seconds; and the admin
  page reloaded everything on each live event. After the fixes, the admin page shows usage per route with the
  month's projection, emails at 50/75/90%, and switches the site to an economy mode on its own.
- **A deploy could not start while the database was suspended.** Spring, Hibernate and Flyway all expect a database
  at startup, so every deploy failed and the old version kept running. Now a check before the context is built
  detects a missing database, starts Hibernate without metadata access, holds Flyway back and answers 503 with the
  reason. Then it retries every 30 seconds, migrates and opens the API on its own.
- **Two rivals could spend the same money twice.** An auto-bidder outbid on two listings at the same moment could
  reserve its free balance twice. The fix locks the bidder's wallet row and counts its free money again under the
  lock; [`ConcurrentFundsTest`](src/test/java/com/DannyU/auction_engine/service/ConcurrentFundsTest.java) races
  real threads against it.
- **Private notifications reached every visitor.** "You have a message" pings went out on the shared live stream
  with the recipient's username. Each tab now opens the stream with a short-lived ticket (a JWT that is never
  accepted as a login token), and personal events go only to that user's tabs.
- **Slow phones ran at 100% CPU on an idle page.** On a phone CPU slowed down 4 times, the decorative animations kept the main
  thread busy all the time. Moving the background into a Web Worker, keeping endless animations on `transform` and
  `opacity`, pausing them off screen and adding an automatic economy mode brought it to about 8% CPU.
- **The home page was slow to respond while loading (Lighthouse total blocking time ~820 ms).** Startup work was
  split into small pieces: React renders in a transition, requests made before `load` start in their own tasks, and
  sections that are not visible yet load later.

## Screenshots

| Home page | The same page in the yellow-and-black look |
|---|---|
| ![Home page](docs/screenshots/home.png) | ![Yellow look](docs/screenshots/home-galben.png) |

| Item page with a live Black Friday discount | Dark mode |
|---|---|
| ![Item page](docs/screenshots/item.png) | ![Dark mode](docs/screenshots/home-dark.png) |

| Seasonal campaign | "For you" feed with the reason for every pick |
|---|---|
| ![Campaign](docs/screenshots/campaigns.png) | ![For you](docs/screenshots/for-you.png) |

| Wide screens: live bids and the discount calendar in the margins | Phones: search in the yellow look, home in the purple one |
|---|---|
| ![Wide screen](docs/screenshots/wide.png) | <img src="docs/screenshots/mobile-galben.png" alt="Phone, search page at night" width="200"> <img src="docs/screenshots/mobile.png" alt="Phone, home page" width="200"> |

## The whole app, screen by screen

Everything below is the real app in its default look ("Galben noapte", yellow on black), captured with Playwright
on my machine with the demo catalog. The chat with the seller and the checkout after it are the in-browser preview of
the next feature ([docs/IDEI.md](docs/IDEI.md)): the seller answers automatically and nothing is paid.

### Buying something on a phone, from login to a confirmed parcel

<table>
<tr>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-01-login.png" width="200" alt="Sign in with a username or email (or a passkey, Google, a code by email)"><br><sub><b>1.</b> Sign in with a username or email (or a passkey, Google, a code by email)</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-02-home.png" width="200" alt="Home after signing in: live counters and the latest bid"><br><sub><b>2.</b> Home after signing in: live counters and the latest bid</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-03-listings.png" width="200" alt="Listings, two per row. The dots on a photo say what you can do now: offer, bid, buy"><br><sub><b>3.</b> Listings, two per row. The dots on a photo say what you can do now: offer, bid, buy</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-04-listing.png" width="200" alt="The listing: photos, condition and size tags, price, and the three actions at the bottom"><br><sub><b>4.</b> The listing: photos, condition and size tags, price, and the three actions at the bottom</sub></td>
</tr>
<tr>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-05-listing-more.png" width="200" alt="Price estimate, bid history, public questions, live room, the seller with &quot;Intreaba&quot;"><br><sub><b>5.</b> Price estimate, bid history, public questions, live room, the seller with &quot;Intreaba&quot;</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-06-bid.png" width="200" alt="Liciteaza: quick amounts above the minimum increment, or an automatic bid up to a maximum"><br><sub><b>6.</b> Liciteaza: quick amounts above the minimum increment, or an automatic bid up to a maximum</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-07-offer.png" width="200" alt="Fa o oferta: a private offer to the seller while nobody else has bid"><br><sub><b>7.</b> Fa o oferta: a private offer to the seller while nobody else has bid</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-08-chat.png" width="200" alt="Intreaba opens a chat with the seller (simulated: the seller answers automatically)"><br><sub><b>8.</b> Intreaba opens a chat with the seller (simulated: the seller answers automatically)</sub></td>
</tr>
<tr>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-09-available.png" width="200" alt="&quot;Mai e disponibil?&quot; - and the answer a moment later"><br><sub><b>9.</b> &quot;Mai e disponibil?&quot; - and the answer a moment later</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-10-offer-panel.png" width="200" alt="An offer from the chat: suggested amounts or any sum"><br><sub><b>10.</b> An offer from the chat: suggested amounts or any sum</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-11-refused.png" width="200" alt="Too low: the offer is refused and the seller says how low they would go"><br><sub><b>11.</b> Too low: the offer is refused and the seller says how low they would go</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-12-accepted.png" width="200" alt="A fair offer is accepted - now Cumpara buys at that price"><br><sub><b>12.</b> A fair offer is accepted - now Cumpara buys at that price</sub></td>
</tr>
<tr>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-13-checkout.png" width="200" alt="Cumpara: the agreed price, delivery by courier, locker or in person, the address"><br><sub><b>13.</b> Cumpara: the agreed price, delivery by courier, locker or in person, the address</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-14-checkout-pay.png" width="200" alt="Payment by card, from the balance or both, and the summary with buyer protection"><br><sub><b>14.</b> Payment by card, from the balance or both, and the summary with buyer protection</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-15-paid.png" width="200" alt="Paid: the money waits with the site until the buyer confirms the parcel"><br><sub><b>15.</b> Paid: the money waits with the site until the buyer confirms the parcel</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-16-order.png" width="200" alt="The order: paid, and the seller sees the amount &quot;In asteptare&quot;"><br><sub><b>16.</b> The order: paid, and the seller sees the amount &quot;In asteptare&quot;</sub></td>
</tr>
<tr>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-17-shipped.png" width="200" alt="Shipped: courier and AWB number"><br><sub><b>17.</b> Shipped: courier and AWB number</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-18-problem.png" width="200" alt="The 48 h check: &quot;Am o problema&quot; keeps the money blocked until it is solved"><br><sub><b>18.</b> The 48 h check: &quot;Am o problema&quot; keeps the money blocked until it is solved</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-19-check.png" width="200" alt="Or the check runs out: 48 hours to look at the parcel"><br><sub><b>19.</b> Or the check runs out: 48 hours to look at the parcel</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-20-done.png" width="200" alt="Totul e in regula: the order is finished and the seller can use the money"><br><sub><b>20.</b> Totul e in regula: the order is finished and the seller can use the money</sub></td>
</tr>
<tr>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-21-my-offers.png" width="200" alt="Ofertele mele: every auction I bid on or made an offer for, leading or outbid"><br><sub><b>21.</b> Ofertele mele: every auction I bid on or made an offer for, leading or outbid</sub></td>
<td align="center" valign="top" width="25%"><img src="docs/screenshots/tour/phone-22-menu.png" width="200" alt="The Profil menu: account, settings, listings, orders, wallet, collections"><br><sub><b>22.</b> The Profil menu: account, settings, listings, orders, wallet, collections</sub></td>
</tr>
</table>

### Every page, on a laptop and on a phone

<table>
<tr><td colspan="2"><b>Home: live counters, the carousel of running auctions, the latest bid</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-home.png" alt="Home: live counters, the carousel of running auctions, the latest bid (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-home.png" width="170" alt="Home: live counters, the carousel of running auctions, the latest bid (phone)"></td></tr>
<tr><td colspan="2"><b>The filter panel and the listings</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-home-listings.png" alt="The filter panel and the listings (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-home-listings.png" width="170" alt="The filter panel and the listings (phone)"></td></tr>
<tr><td colspan="2"><b>Search: categories, filters per subcategory, list or grid, prices in any currency</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-search.png" alt="Search: categories, filters per subcategory, list or grid, prices in any currency (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-search.png" width="170" alt="Search: categories, filters per subcategory, list or grid, prices in any currency (phone)"></td></tr>
<tr><td colspan="2"><b>A listing</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-listing.png" alt="A listing (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-listing.png" width="170" alt="A listing (phone)"></td></tr>
<tr><td colspan="2"><b>Live shows: a seller auctions several lots one after another, with video</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-live.png" alt="Live shows: a seller auctions several lots one after another, with video (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-live.png" width="170" alt="Live shows: a seller auctions several lots one after another, with video (phone)"></td></tr>
<tr><td colspan="2"><b>Seasonal discount campaigns</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-campaigns.png" alt="Seasonal discount campaigns (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-campaigns.png" width="170" alt="Seasonal discount campaigns (phone)"></td></tr>
<tr><td colspan="2"><b>One campaign with its discounted listings</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-campaign.png" alt="One campaign with its discounted listings (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-campaign.png" width="170" alt="One campaign with its discounted listings (phone)"></td></tr>
<tr><td colspan="2"><b>Monthly leaderboard and challenges</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-leaderboard.png" alt="Monthly leaderboard and challenges (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-leaderboard.png" width="170" alt="Monthly leaderboard and challenges (phone)"></td></tr>
<tr><td colspan="2"><b>A seller's public profile: rating, badges, listings</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-profile.png" alt="A seller's public profile: rating, badges, listings (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-profile.png" width="170" alt="A seller's public profile: rating, badges, listings (phone)"></td></tr>
<tr><td colspan="2"><b>My account</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-account.png" alt="My account (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-account.png" width="170" alt="My account (phone)"></td></tr>
<tr><td colspan="2"><b>Wallet: available money, money held by leading bids, escrow</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-wallet.png" alt="Wallet: available money, money held by leading bids, escrow (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-wallet.png" width="170" alt="Wallet: available money, money held by leading bids, escrow (phone)"></td></tr>
<tr><td colspan="2"><b>Settings: two-factor authentication, passkeys, language and country, data export</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-settings.png" alt="Settings: two-factor authentication, passkeys, language and country, data export (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-settings.png" width="170" alt="Settings: two-factor authentication, passkeys, language and country, data export (phone)"></td></tr>
<tr><td colspan="2"><b>Selling: photos with in-browser AI tools, category, characteristics, auction type</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-sell.png" alt="Selling: photos with in-browser AI tools, category, characteristics, auction type (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-sell.png" width="170" alt="Selling: photos with in-browser AI tools, category, characteristics, auction type (phone)"></td></tr>
<tr><td colspan="2"><b>Compare up to three listings</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-compare.png" alt="Compare up to three listings (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-compare.png" width="170" alt="Compare up to three listings (phone)"></td></tr>
<tr><td colspan="2"><b>How it is built: the architecture page</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-about.png" alt="How it is built: the architecture page (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-about.png" width="170" alt="How it is built: the architecture page (phone)"></td></tr>
<tr><td colspan="2"><b>Contact and help</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-help.png" alt="Contact and help (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-help.png" width="170" alt="Contact and help (phone)"></td></tr>
<tr><td colspan="2"><b>Frequently asked questions</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-faq.png" alt="Frequently asked questions (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-faq.png" width="170" alt="Frequently asked questions (phone)"></td></tr>
<tr><td colspan="2"><b>Install the app: steps per phone, QR code</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-install.png" alt="Install the app: steps per phone, QR code (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-install.png" width="170" alt="Install the app: steps per phone, QR code (phone)"></td></tr>
<tr><td colspan="2"><b>Moderation transparency report (EU Digital Services Act)</b></td></tr>
<tr><td width="76%"><img src="docs/screenshots/tour/desktop-transparency.png" alt="Moderation transparency report (EU Digital Services Act) (laptop)"></td><td width="24%" align="center"><img src="docs/screenshots/tour/mobile-transparency.png" width="170" alt="Moderation transparency report (EU Digital Services Act) (phone)"></td></tr>
</table>

## Engineering highlights

- **Bids can't get lost or doubled.** Every path that changes a price locks the item row (`SELECT ... FOR UPDATE`).
  A test fires 8 identical bids at once and expects exactly one, and a load test with 200 bidders, 5 auctions and
  50 live listeners checks the totals afterwards ([`load-test/`](load-test/README.md)).
- **Verifiable history.** A PostgreSQL trigger chains every bid with SHA-256. The server and the browser (WebCrypto)
  both recompute the chain, and the browser keeps receipts of your own bids, so a changed history would show.
- **Real-time without polling.** Changes are published after the database commit and pushed over Server-Sent Events.
  Each browser tab shares a single connection, which carries bids, closings, chat, typing indicators, read receipts
  and WebRTC signaling for live video.
- **Passkeys and 2FA without libraries.** WebAuthn (CBOR, COSE keys, signature and counter checks) and TOTP
  (RFC 6238) are implemented and tested by hand, including phishing-origin and cloned-authenticator cases.
- **A feed that learns.** Views (and time on the page), watches, bids and purchases form a profile that fades over a
  week. Items are scored on category, shared name words and price level, then mixed with popularity by how sure the
  profile is. The feed also spreads categories, keeps places for exploration and explains every pick. Tested on 1000+
  generated products: sport clothing goes from 17% to 92% of the feed as a user keeps looking at it.
- **Money flows like a marketplace.** Bids are limited to available funds, the winner pays into escrow, and the
  seller is paid on delivery confirmation. Disputes, automatic deadlines and Stripe test top-ups are included.
- **Fits a free database.** The free PostgreSQL (Neon) allows 5 GB of transfer and 100 compute hours a month and
  sleeps when nobody uses it. The app counts every byte on its own database sockets per route and job, shows the
  month's projection on the admin page (with a warning bar and emails at 50/75/90%), keeps its timers off the database
  until work is due, serves the public lists from memory until a listing changes and patches open pages from live
  events instead of reloading them. Tabs that are hidden or untouched for 20 minutes stop asking the server.
- **Built to be run.** A public status page with uptime from per-minute self-checks and an external monitor that
  opens a GitHub issue on downtime. Errors from the server and from browsers are grouped for the admins.
  Prometheus metrics, strict security headers (CSP without inline scripts), an OWASP ZAP baseline scan and a
  Lighthouse audit in CI (accessibility, best practices and SEO at 100, layout shift 0) complete it.

### After the hammer falls

The winner's money moves into escrow when the auction closes and reaches the seller only after delivery:

```mermaid
stateDiagram-v2
    direction LR
    [*] --> PAID: auction won, money held
    PAID --> SHIPPED: seller ships (courier, AWB)
    PAID --> REFUNDED: not shipped in 5 days
    PAID --> COMPLETED: buyer confirms
    SHIPPED --> COMPLETED: buyer confirms or 7 days pass
    PAID --> DISPUTED: buyer opens a dispute
    SHIPPED --> DISPUTED: buyer opens a dispute
    DISPUTED --> REFUNDED: admin refunds
    DISPUTED --> COMPLETED: admin releases
    COMPLETED --> [*]: seller is paid
    REFUNDED --> [*]
```

## Features

<details>
<summary><b>Auctions and payments</b></summary>

- Classic auctions with tiered minimum increments, anti-sniping (a bid in the last 2 minutes extends the auction)
  and an optional "Buy now" price.
- Dutch auctions (the price drops every minute until someone buys) and scheduled auctions that open at a set time.
- Proxy bidding: you set a maximum and the server bids for you, only as much as needed.
- Private offers with one counter offer; seasonal sales on a yearly calendar (Black Friday, Christmas, Orthodox
  Easter, Valentine's/Dragobete, 8 March, 1 June, back to school) plus admin campaigns. Discounts apply and revert by
  themselves.
- Live shows: a seller puts several lots on stage one after another, with browser-to-browser video (WebRTC).
- Wallet with escrow orders, courier and AWB, buyer confirmation, disputes settled by an admin, automatic refunds and
  completions; optional card top-ups through Stripe Checkout (test mode).

</details>

<details>
<summary><b>Live and social</b></summary>

- Prices roll like an odometer on every new bid, urgency rings and a red glow in the last minute, bidder chips, and an
  "extended" badge when anti-sniping kicks in.
- A live room per item (viewer count, public chat, floating bids), and a private chat between seller and winner with
  typing indicator and read receipts.
- Notifications in the bell, by email and as Web Push, even with the site closed.
- Following sellers, public profiles with ratings, reviews and reputation badges, a monthly leaderboard with
  challenges, the auction of the week, public questions and answers.
- Sharing with link previews (Open Graph rendered by the server) and QR codes.

</details>

<details>
<summary><b>Discovery</b></summary>

- Smart search that forgives diacritics, typos (swapped letters too) and other word forms, understands synonyms, English words, brand names and the category tree, offers "did you mean" and shows the closest listings when none has every word.
- Server-side search with filters (category, county, price, type), saved searches (every filter, a name, optional notifications), an interactive map of Romania with
  auctions per county.
- "For you" recommendations with explanations and a clearable view history; comparison of up to three items.
- Price estimates from similar sales and a forecast of the final price of a running auction.
- "Piata in cifre" (admins only): market statistics (median prices, weekly sales, most contested auctions, bidding heatmap)
  and a live market strip on the home page.

</details>

<details>
<summary><b>Selling tools</b></summary>

- Up to 5 photos per item with thumbnails; free in-browser AI (transformers.js on WebGPU/WebAssembly, the photo
  never leaves the device): studio photos without background and a category guess.
- AI listing assistant and AI search with Claude (optional, needs an API key).
- Price history and selling tips in the sell form; seller statistics (views, bids, watchers, revenue).

</details>

<details>
<summary><b>Accounts, safety and compliance</b></summary>

- JWT sessions, passkeys, two-factor authentication with backup codes, sign-in with Google, email confirmation with a 6-digit code (no account works before its address is confirmed), login with a code sent by email,
  password reset, rate limiting on authentication.
- Reports, AI pre-moderation of new listings, shill-bidding detection with explained risk scores, an audit log of
  every admin action.
- Digital Services Act: statements of reasons for every removal or block, appeals (even from a blocked account) and
  a public transparency report.
- GDPR: export all your data as JSON and delete your account; privacy policy, terms, an accessibility statement and a searchable FAQ.
- Accessible (WCAG 2.2 AA): axe-core checks the public pages in light and dark mode on every push.

</details>

<details>
<summary><b>Interface</b></summary>

- React 19 and Tailwind CSS v4, dark mode, Romanian and English.
- Animated background (a magnetic dot grid with constellations, shooting stars, aurora), an auction-room hero with a
  3D carousel, holographic 3D cards, page transitions where the photo flies into the item page (View Transitions),
  scroll storytelling and micro-interactions. Every animation stops for visitors who prefer reduced motion.
- Installable as an app (PWA) with an offline page, push notifications, shortcuts and an install guide for every
  device (`/aplicatie`).

</details>

<details>
<summary><b>Admin and operations</b></summary>

- Admin panel: items, users, reports, disputes, risk, appeals, campaigns, pilot metrics with user feedback, errors
  and the audit log; demo data and a generator of up to 3000 products.
- Public status page, Prometheus metrics, self-hosted error monitoring for server and browser errors, keep-alive and
  outage alerts through GitHub issues.

</details>

## Architecture

The full design, with the main flows, the data model and 15 decision records (why SSE and not WebSocket, why row
locks, why escrow, ...), is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```mermaid
flowchart LR
    subgraph Browser
        UI["React 19 app<br/>(PWA, service worker)"]
    end
    subgraph Server["Spring Boot 4 (one Docker image on Render)"]
        API["REST controllers<br/>+ Spring Security / JWT"]
        Services["Services<br/>bids, wallet, orders, feed..."]
        Jobs["Schedulers<br/>closing, Dutch prices,<br/>campaigns, status checks"]
        SSE["SSE stream<br/>/api/events"]
    end
    DB[("PostgreSQL on Neon<br/>61 Flyway migrations")]
    UI -- "REST + JWT" --> API --> Services --> DB
    Jobs --> Services
    Services -- "events after commit" --> SSE -- "live updates" --> UI
    Services -. "async" .-> Mail["Email (SMTP)"]
    Services -. "async" .-> Push["Web Push"]
    Services -. "optional" .-> Ext["Stripe · Google sign-in · Claude"]
```

| Layer | Technology |
|---|---|
| Backend | Java 21, Spring Boot 4 (Web MVC, Security, Data JPA, Mail, Actuator), Flyway, Lombok, springdoc OpenAPI |
| Database | PostgreSQL (Neon in production, Docker locally) |
| Frontend | React 19, React Router, Vite, Tailwind CSS v4, plain JavaScript |
| Real time | Server-Sent Events, WebRTC (peer-to-peer video), Web Push (VAPID) |
| Tests | JUnit + MockMvc on a real database, Vitest, Playwright, axe-core, JaCoCo coverage |
| Delivery | GitHub Actions (tests, ZAP, CodeQL, Lighthouse, Dependabot), Docker, Render |

<details>
<summary><b>Project structure</b></summary>

```
src/main/java/.../auction_engine
  controller/        REST endpoints (Swagger groups in Romanian)
  service/           business logic: bids, wallet, orders, campaigns, feed, moderation...
  entity/ repository/ JPA model and queries
  config/            security, CSP, OpenAPI
src/main/resources/db/migration   Flyway migrations V1..V61
src/test/java/                     integration tests (real PostgreSQL)
frontend/src/
  pages/             one file per route
  components/        UI pieces (cards, panels, charts drawn in SVG)
  backgrounds/ hero/ map/          canvas and 3D effects
  api.js auth.jsx events.jsx       HTTP client, session, shared SSE connection
frontend/e2e/                      Playwright tests
load-test/                         bid storm and recommendation simulation
```

</details>

## Running locally

Requirements: JDK 21+, Node.js 22, Docker.

**One click (Windows):** double-click `start.cmd` (or press `Ctrl+Shift+B` in VS Code, or run `.\start.ps1`).
It starts Docker Desktop if needed, the database, the API and the UI in their own windows, and opens
http://localhost:5173 once the API answers; `stop.cmd` (`.\start.ps1 -Stop`) stops all three.
The first time, create `local.properties` as below.

Step by step:

```bash
docker compose up -d                          # PostgreSQL on port 5433
cp local.properties.example local.properties  # then set jwt.secret
./mvnw spring-boot:run                        # API on http://localhost:8080

cd frontend
npm install
npm run dev                                   # UI on http://localhost:5173
```

Sign up in the UI, then add your username to `app.admin-usernames` in `local.properties` to open the admin panel,
where "Genereaza date demo" fills the site with demo items and "Catalog pe o luna" adds 1000 more, 50 at a time: one in every subcategory and county, ending evenly over the next 30 days (~33 a day, 20:00-21:00 Romanian time; press it once a month).

| Task | Command |
|---|---|
| Backend tests (needs the Docker database) | `./mvnw test` |
| Backend coverage report | `./mvnw test -Pcoverage` → `target/site/jacoco/index.html` |
| Frontend unit tests | `cd frontend && npm test` (`npm run test:coverage`) |
| Browser tests (needs the backend) | `cd frontend && npm run test:e2e` |
| Load test (local only) | `node load-test/bid-storm.mjs` |
| Recommendation simulation | `node load-test/recommendations.mjs` |
| API documentation | http://localhost:8080/swagger-ui.html |

## Configuration

Everything optional has a safe default: without these variables the app still runs (emails are only logged, the
Google button and the AI tools are hidden).

| Variable | Purpose |
|---|---|
| `JWT_SECRET` | Token signing key (required; locally from `local.properties`) |
| `DATABASE_URL`, `DATABASE_USERNAME`, `DATABASE_PASSWORD` | Production database (defaults to the Docker one) |
| `ADMIN_USERNAMES` | Comma-separated admin accounts |
| `APP_BASE_URL` | Public URL for links in emails, previews and passkeys |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM` | SMTP for emails and email verification |
| `GOOGLE_CLIENT_ID` | Sign-in with Google |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Card top-ups (test mode) |
| `ANTHROPIC_API_KEY` | AI listing assistant, AI search and AI moderation |
| `DB_TRANSFER_BUDGET_MB`, `DB_COMPUTE_BUDGET_CU_HOURS` | Monthly database budgets for the warnings (default 5000 MB and 100 CU-hours, Neon's free plan) |
| `NEON_API_KEY`, `NEON_PROJECT_ID` | Neon's own usage numbers next to the app's on the admin page "Baza de date" |

<details>
<summary><b>Free email with Brevo (300 emails/day)</b></summary>

Create an account at brevo.com, generate an SMTP key in *SMTP & API → SMTP* and verify a sender address. Then set
`MAIL_HOST=smtp-relay.brevo.com`, `MAIL_PORT=587`, `MAIL_USERNAME` (the SMTP login shown by Brevo), `MAIL_PASSWORD`
(the SMTP key) and `MAIL_FROM` (the verified sender). The admin page then shows "Email: Configurat" and a button to
send a test email.

</details>

## Deployment

`render.yaml` describes one Docker web service. The `Dockerfile` builds the React app, puts it inside the Spring Boot
jar and runs that; Spring serves the UI and forwards app routes to `index.html`. Render deploys every push to
`main`, the database runs on Neon, and a GitHub Actions job pings the site every 10 minutes (keeping the free instance
awake and opening an issue if it stops answering). Render's health check must point at `/api/health`, which answers
without waking the database. The app also starts when the database can't be reached (Neon stops it for the rest of the
month once the free allowance is used up): pages and `/api/health` work, the API answers 503 with the reason and the
site shows a bar, and it migrates and opens the API by itself within 30 s of the database answering again.

### Backups

[`backup.yml`](.github/workflows/backup.yml) runs every Sunday night (and on demand from the Actions tab). Each dump
counts against Neon's 5 GB monthly transfer, so the data the app can rebuild is left out: photo thumbnails and medium
copies (made again on first request), the status checks and the database usage counters. The photos themselves are
most of the database and rarely change, so only the first Sunday of the month (and a manual run, unless "Copiaza si
pozele" is unticked) copies them: that `complet` copy is kept 40 days, the weekly `fara-poze` copies 30 days. It dumps the Neon
database with the server's own PostgreSQL version, restores the dump into a throwaway PostgreSQL and compares the
Flyway version and row counts with production, then encrypts it with AES-256 and keeps it as a workflow artifact for
30 days. The repository is public, so only the encrypted file leaves the runner. Secrets needed:
`NEON_DATABASE_URL` (`postgres://user:password@<direct host>/neondb?sslmode=require`) and `BACKUP_PASSPHRASE`.

To restore, download the artifact from the run, then:

```bash
gpg --decrypt --output db.dump auction-db-YYYY-MM-DD.dump.gpg       # asks for BACKUP_PASSPHRASE
pg_restore --clean --if-exists --no-owner --no-privileges -d "<target postgres:// URL>" db.dump
```

A weekly `fara-poze` copy has every row except the photos' bytes. Restore it into an empty database in sections and
take the photos from the latest `complet` copy (photos uploaded after it are lost and drop out of their listings):

```bash
pg_restore --no-owner --no-privileges -d "$TARGET" --section=pre-data  weekly.dump
pg_restore --no-owner --no-privileges -d "$TARGET" --section=data      weekly.dump
pg_restore --no-owner --no-privileges -d "$TARGET" --data-only --table=item_images complete.dump
psql "$TARGET" -c "DELETE FROM item_photos p WHERE NOT EXISTS (SELECT 1 FROM item_images i WHERE i.filename = p.image_filename)"
pg_restore --no-owner --no-privileges -d "$TARGET" --section=post-data weekly.dump
```

Restore into a new Neon branch or database first and point `DATABASE_URL` at it only after checking it; Neon's own
point-in-time restore covers the last hours as well.

## Limits and what I would do next

Measured with the [load test](load-test/README.md) on a laptop (200 bidders, 5 auctions, 50 live listeners): every
total stayed consistent and a bid reached the other screens in ~0.4-0.5 s (p50), under 1 s (p95). The laptop's CPU,
shared by the clients, the JVM and PostgreSQL, capped it at ~150 requests/s.

- **One instance.** Live connections, rate limiters and presence live in memory. Next: PostgreSQL `LISTEN/NOTIFY`
  (or Redis) for events and limits, ShedLock for the scheduled jobs, then two instances behind the load balancer.
- **Photos in the database**, because the free host has no disk. Next: object storage behind a CDN.
- **Live video for 8 viewers**, peer to peer from the organizer. Next: a media server (SFU).
- **Payments are a test wallet** (with real Stripe test-mode top-ups). Next: real payouts to sellers through Stripe
  Connect, and a buyer-seller chat with an offers tab ([docs/IDEI.md](docs/IDEI.md)).
- **No staging environment.** Next: a second service on a Neon branch, deployed before production.

## Credits

County outlines of Romania from [@svg-maps/romania](https://github.com/VictorCazanave/svg-maps) by Popa Ioan Alexandru,
licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). In-browser AI models from the Hugging Face hub
(`onnx-community/ormbg-ONNX`, Apache-2.0; MobileNetV4).

## License

Copyright (c) 2026 DannyUreche. All rights reserved. The code is public so it can be read; copying, modifying,
running or redistributing it needs written permission. See [LICENSE](LICENSE). Third-party components keep their
own licenses (see Credits).
