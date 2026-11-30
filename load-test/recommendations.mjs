// Recommendation simulation (Node 18+, no dependencies): a brand-new user keeps opening listings about one interest
// (default: sport clothing) and after every round we look at the top of their "Pentru tine" feed. The share of
// listings about that interest should grow round after round, while some variety stays (exploration places).
//
//   node load-test/recommendations.mjs                       # sport clothing, 6 rounds x 4 listings
//   node load-test/recommendations.mjs --interest "chitara,pian,vinil" --rounds 8
//   node load-test/recommendations.mjs --dwell 30            # also stay ~30 s on each page (real heartbeats, slower)
//
// Needs the backend on localhost:8080 with a big catalog: Admin -> Date demo -> "Adauga 1000 de produse" (or
// POST /api/admin/demo-data/bulk). Creates one account (reco_*). A report is written to load-test/reports/.

import { mkdirSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, arg, i, all) => {
    if (arg.startsWith('--')) pairs.push([arg.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true])
    return pairs
  }, []),
)
const BASE = String(args.base ?? 'http://localhost:8080').replace(/\/$/, '')
const WORDS = String(args.interest ?? 'hanorac,colanti,trening,alergare,sport').split(',').map((w) => w.trim().toLowerCase())
const ROUNDS = Number(args.rounds ?? 6)
const PER_ROUND = Number(args.per ?? 4)
const DWELL = Number(args.dwell ?? 0)
const TOP = 12

if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE) && !args['allow-remote']) {
  console.error(`Refusing to run against ${BASE}: it creates an account and fake page views. Pass --allow-remote if you really mean it.`)
  process.exit(1)
}

async function call(path, { method = 'GET', body, token } = {}) {
  const response = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status} ${text.slice(0, 200)}`)
  return text ? JSON.parse(text) : null
}

const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const matches = (item) => WORDS.some((word) => plain(item.name).includes(word))
const bar = (share) => '#'.repeat(Math.round(share * 30)).padEnd(30, '.')

// 1. A fresh user
const username = `reco_${randomUUID().slice(0, 8)}`
const password = 'simulare-123'
const registered = await call('/api/auth/register', { method: 'POST', body: { username, email: `${username}@example.com`, password } })
const token = registered.token ?? (await call('/api/auth/login', { method: 'POST', body: { username, password } })).token

// 2. The listings about the interest (from the normal search), in random order
const pool = new Map()
for (const word of WORDS) {
  for (let page = 0; page < 3; page++) {
    const result = await call(`/api/items/search?q=${encodeURIComponent(word)}&size=48&page=${page}`)
    result.items.filter(matches).forEach((item) => pool.set(item.id, item))
    if (page + 1 >= result.totalPages) break
  }
}
const targets = [...pool.values()].sort(() => Math.random() - 0.5)
if (targets.length < ROUNDS * PER_ROUND) {
  console.error(`Only ${targets.length} listings match "${WORDS.join(', ')}". Generate the big demo catalog first (Admin -> Date demo).`)
  process.exit(1)
}

async function snapshot(label) {
  const feed = await call(`/api/feed?size=${TOP}`, { token })
  const share = feed.items.filter((entry) => matches(entry.item)).length / feed.items.length
  const explore = feed.items.filter((entry) => entry.kind === 'EXPLORE').length
  const interests = feed.categories.map((c) => `${c.label} ${Math.round(c.share)}%`).join(', ')
  console.log(`${label.padEnd(12)} ${bar(share)} ${String(Math.round(share * 100)).padStart(3)}%  explorare: ${explore}  ${interests}`)
  return { label, share, explore, interests, top: feed.items.slice(0, 5).map((e) => `${e.item.name} - ${e.reason}`) }
}

// 3. Rounds: open PER_ROUND listings (a new tab = a visit, optional real heartbeats every 15 s), then look at the feed
console.log(`Interes: ${WORDS.join(', ')} | ${targets.length} anunturi potrivite | utilizator ${username}\n`)
const rows = [await snapshot('inainte')]
for (let round = 1; round <= ROUNDS; round++) {
  for (const item of targets.slice((round - 1) * PER_ROUND, round * PER_ROUND)) {
    const session = randomUUID()
    await call(`/api/items/${item.id}/presence`, { method: 'POST', token, body: { session } })
    for (let waited = 0; waited < DWELL; waited += 15) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(15, DWELL - waited) * 1000))
      await call(`/api/items/${item.id}/presence`, { method: 'POST', token, body: { session } })
    }
    await call(`/api/items/${item.id}/presence/leave`, { method: 'POST', body: { session } })
  }
  rows.push(await snapshot(`runda ${round}`))
}

// 4. Report
const last = rows.at(-1)
console.log(`\nPrimele recomandari la final:\n${last.top.map((line) => `  - ${line}`).join('\n')}`)
mkdirSync(new URL('./reports/', import.meta.url), { recursive: true })
const file = new URL(`./reports/recommendations-${new Date().toISOString().replace(/[:.]/g, '-')}.md`, import.meta.url)
writeFileSync(
  file,
  `# Simulare recomandari\n\nInteres: ${WORDS.join(', ')} · ${ROUNDS} runde x ${PER_ROUND} anunturi · dwell ${DWELL} s · top ${TOP}\n\n` +
    `| Moment | Potrivite in top ${TOP} | Locuri de explorare | Interese detectate |\n|---|---|---|---|\n` +
    rows.map((r) => `| ${r.label} | ${Math.round(r.share * 100)}% | ${r.explore} | ${r.interests || '-'} |`).join('\n') +
    `\n\nPrimele recomandari la final:\n\n${last.top.map((line) => `- ${line}`).join('\n')}\n`,
)
console.log(`\nRaport: ${file.pathname}`)
