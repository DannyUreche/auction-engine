// Generates src/galben-palette.css, the colours of the yellow-and-black look (html.galben, chosen in ThemeToggle).
// Run: npm run gen:galben. The look itself (page, cards, header...) is the hand-written src/galben.css.
//
// The neon look draws its accents with the indigo/violet/fuchsia/pink/sky/blue scales; here they all become one
// brand scale, and slate becomes a plain neutral gray. Three versions of the brand scale:
//   DAY   (html.galben)          - on a yellow page and white surfaces: pale yellows for tints, black from 400 up
//   ON_DARK (.stay-dark areas)   - the hero, login panel...: yellow accents on black
//   NIGHT (html.galben.dark body) - black page: dark grays for tints, yellow from 400 up
// dark.css then reads the day values as --orig-* (they are set on <html>, where --orig-* is computed), so its
// night swap of slate gives a neutral dark scale by itself; the brand scale is set explicitly for the night.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const BRAND = ['indigo', 'violet', 'fuchsia', 'pink', 'sky', 'blue']
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]
const YELLOW = '#ffd100'

const DAY = ['#fff6cc', '#ffef99', '#ffe466', '#ffd633', '#3d3d3d', '#1f1f1f', '#000000', '#262626', '#171717', '#0a0a0a', '#000000']
const ON_DARK = ['#fffbe5', '#fff4c2', '#ffe98a', '#ffdc4d', '#ffd61f', YELLOW, '#f0c400', '#141414', '#2b2b2b', '#1f1f1f', '#121212']
const NIGHT = ['#1f1f1f', '#2b2b2b', '#3d3d3d', '#5c5c5c', '#ffdc4d', '#ffd61f', YELLOW, '#ffdc4d', '#ffe98a', '#fff4c2', '#fffbe5']
const SLATE = ['#fafafa', '#f2f2f2', '#e5e5e5', '#d4d4d4', '#a3a3a3', '#737373', '#525252', '#404040', '#262626', '#171717', '#000000']

const scale = (hues, values) => hues.flatMap((hue) => SHADES.map((shade, i) => `  --color-${hue}-${shade}: ${values[i]};`))

// Item cards stay dark by day too (owner 2026-12-20: the same cards as at night, black with a white contour): inside
// them the night swap of every scale applies. It is read from dark.css, so run gen:dark first when that changes.
const darkCss = readFileSync(new URL('../src/dark.css', import.meta.url), 'utf8')
const nightSwap = darkCss.match(/html\.dark body \{\n([^}]*)\}/)[1].trimEnd().split('\n')
const SURFACES = [['bg-white', 1], ...[50, 60, 70, 80, 85, 90, 95].map((p) => [String.raw`bg-white\/` + p, p / 100])]

// Text on a filled accent (bg-indigo-600 text-white...): the fill is black by day, so the text turns yellow;
// on the night page, in item cards and in the dark areas the fill is yellow, so the text turns black (in the dark
// areas only 400-600 are yellow: 700 and up stay dark there, e.g. text-indigo-700 on a white button)
const onFill = (prefix, shades, suffix = '') =>
  BRAND.flatMap((hue) => shades.flatMap((shade) => [`bg-${hue}-${shade}`, `from-${hue}-${shade}`]))
    .map((cls) => `${prefix}.${cls}.text-white${suffix}`)
    .join(',\n')
const ALL_FILLS = [400, 500, 600, 700]
const DARK_AREA_FILLS = [400, 500, 600]

// ---------- Light text on a fill that turned yellow ----------
// The neon look puts white and pale tints on its dark purple fills; here many of those fills are yellow, so that
// text could not be read (owner 2026-12-20: "change the white text on a yellow background everywhere"). Inside a
// fill that is yellow where it stands, "white" is black: Tailwind's text-white, text-white/70, bg-white/20,
// border-white/10... all read --color-white. Any other opaque fill inside it sets white back, so the nearest fill
// decides. In the dark areas the pale tints (text-indigo-100, text-slate-300, text-emerald-300...) turn dark inside
// a yellow fill as well; at night and in item cards they are dark there already (the night swap), and by day only
// amber is yellow (the brand fills are black). An element that only inherits a light colour gets black from the
// yellow fill, and a dark fill inside a yellow one gets white back; both in the components layer, so an element's
// own text class still wins.
// The fill classes are read from the sources (like Tailwind does): run gen:galben again after adding a new one.
const SOURCES = new URL('../src/', import.meta.url)
const sourceText = readdirSync(SOURCES, { recursive: true })
  .filter((file) => /\.jsx?$/.test(file) && !/__tests__/.test(file))
  .map((file) => readFileSync(new URL(file.replaceAll('\\', '/'), SOURCES), 'utf8'))
  .join('\n')
const FILL_CLASS = /(?<![\w:/-])(hover:)?(bg|from)-(white|black|([a-z]+)-(\d{2,3}))(?:\/(\d{1,3}))?(?![\w/[-])/g
const fills = new Map()
for (const [, hover = '', kind, color, hue = color, shade = '0', alpha = '100'] of sourceText.matchAll(FILL_CLASS)) {
  const name = `${hover}${kind}-${color}${alpha === '100' ? '' : '/' + alpha}`
  fills.set(name, { name, hover: Boolean(hover), hue, shade: Number(shade), alpha: Number(alpha) })
}
// translucent fills keep the colour under them: from half opacity on a fill counts as one
const opaqueFills = [...fills.values()].filter((fill) => fill.alpha >= 50).sort((a, b) => a.name.localeCompare(b.name))
const selector = (fill) => '.' + fill.name.replace(/[:/]/g, (c) => '\\' + c) + (fill.hover ? ':hover' : '')
const between = (shade, low, high) => shade >= low && shade <= high
// is a fill dark where it stands: at night (and in item cards) the scales swap like in dark.css and white surfaces
// are dark gray; the brand scale is DAY / NIGHT / ON_DARK above
const NIGHT_SHADE = { 50: 950, 100: 900, 200: 800, 300: 700, 700: 300, 800: 200, 900: 100, 950: 50 }
const NIGHT_SLATE = { ...NIGHT_SHADE, 600: 300, 700: 200, 800: 100, 900: 50 }
const darkFill = (f, night) => {
  if (f.hue === 'black') return true
  if (f.hue === 'white') return night
  const swap = night ? (f.hue === 'slate' ? NIGHT_SLATE : NIGHT_SHADE) : {}
  return (swap[f.shade] ?? f.shade) >= 500
}
// where each fill is yellow: the brand 400 and up wherever it is yellow (its pale 50-300 never had white text) and
// amber, which looks the same as the brand yellow here (at night its 50-300 and 700-950 swap)
const nightYellow = (f) => (BRAND.includes(f.hue) ? f.shade >= 400 : f.hue === 'amber' && (between(f.shade, 400, 500) || between(f.shade, 700, 800)))
// the night page and the item cards by day use the same scales
const CONTEXTS = {
  day: {
    yellow: (f) => f.hue === 'amber' && between(f.shade, 300, 500),
    dark: (f) => (BRAND.includes(f.hue) ? f.shade >= 400 : darkFill(f, false)),
    at: (s) => [`html.galben:not(.dark) ${s}:not(.stay-dark, .stay-dark *, .item-card *)`],
    surfaces: true,
  },
  night: {
    yellow: nightYellow,
    dark: (f) => (BRAND.includes(f.hue) ? f.shade <= 300 : darkFill(f, true)),
    at: (s) => [`:is(html.galben.dark, html.galben:not(.dark) .item-card) ${s}:not(.stay-dark, .stay-dark *)`],
    surfaces: true,
  },
  dark: {
    yellow: (f) => (BRAND.includes(f.hue) ? between(f.shade, 400, 600) : f.hue === 'amber' && between(f.shade, 300, 500)),
    dark: (f) => (BRAND.includes(f.hue) ? f.shade >= 700 : darkFill(f, false)),
    at: (s) => [`html.galben ${s}:is(.stay-dark, .stay-dark *)`],
  },
}
// one selector per context for each kind (plain / hover) with the classes in an :is() list; the hover ones apart,
// since :is() takes the specificity of its most specific entry
const listed = (list, at, suffix = '', hoverSuffix = suffix) =>
  [list.filter((f) => !f.hover), list.filter((f) => f.hover)]
    .map((group, hover) => [group, hover ? hoverSuffix : suffix])
    .filter(([group]) => group.length)
    .flatMap(([group, end]) => {
      const names = group.map(selector)
      const rows = Array.from({ length: Math.ceil(names.length / 6) }, (_, i) => names.slice(i * 6, i * 6 + 6).join(', '))
      return at(`:is(\n    ${rows.join(',\n    ')}\n  )${end}`)
    })
// outside the dark areas galben.css paints the white surfaces itself (white by day, dark gray at night and in item
// cards), above the hover classes: a hover fill never shows on them, so it must not turn their text black
const SURFACES_KEPT = `:not(${['', 50, 60, 70, 80, 85, 90, 95].map((a) => '.bg-white' + (a ? '\\/' + a : '')).join(', ')})`
const yellowIn = (context) =>
  listed(
    opaqueFills.filter((f) => f.alpha >= 70 && context.yellow(f)),
    context.at,
    ':not(.bg-clip-text)',
    ':not(.bg-clip-text)' + (context.surfaces ? SURFACES_KEPT : ''),
  )
const yellowFills = Object.values(CONTEXTS).flatMap(yellowIn)
const yellowInDarkAreas = yellowIn(CONTEXTS.dark)
const darkInside = Object.values(CONTEXTS).flatMap((context) =>
  listed(opaqueFills.filter((f) => !context.yellow(f) && context.dark(f)), context.at),
)
// (white and the other pale fills there keep the dark tints: light tints are not read on them either)
const darkAreaRest = listed(opaqueFills.filter((f) => !CONTEXTS.dark.yellow(f) && CONTEXTS.dark.dark(f)), CONTEXTS.dark.at)
const everyFill = listed(opaqueFills, (s) => [`html.galben ${s}`])
// the pale tints of the dark areas, dark inside a yellow fill there (and back to themselves in a fill inside that)
const TINTS = [50, 100, 200, 300]
const SEMANTIC = ['amber', 'emerald', 'orange', 'red', 'rose', 'teal']
// a shade darker than the night swap, for small text on yellow
const SWAPPED = { 50: 950, 100: 950, 200: 900, 300: 800 }
const INK = ['#000000', '#1a1a1a', '#333333', '#4d4d4d', '#4d4d4d']
const darkTints = [
  ...BRAND.flatMap((hue) => TINTS.map((shade, i) => `  --color-${hue}-${shade}: ${INK[i]};`)),
  ...[...TINTS, 400].map((shade, i) => `  --color-slate-${shade}: ${INK[i]};`),
  ...SEMANTIC.flatMap((hue) => TINTS.map((shade) => `  --color-${hue}-${shade}: var(--orig-${hue}-${SWAPPED[shade]});`)),
]
const ownTints = [
  ...BRAND.flatMap((hue) => TINTS.map((shade, i) => `  --color-${hue}-${shade}: ${ON_DARK[i]};`)),
  ...[...TINTS, 400].map((shade, i) => `  --color-slate-${shade}: ${SLATE[i]};`),
  ...SEMANTIC.flatMap((hue) => TINTS.map((shade) => `  --color-${hue}-${shade}: var(--orig-${hue}-${shade});`)),
]

const lines = [
  '/* GENERATED by scripts/generate-galben-css.mjs (npm run gen:galben) - do not edit by hand. */',
  'html.galben {',
  ...scale(BRAND, DAY),
  ...scale(['slate'], SLATE),
  '}',
  '',
  'html.galben.dark body {',
  ...scale(BRAND, NIGHT),
  '}',
  '',
  'html.galben .stay-dark {',
  ...scale(BRAND, ON_DARK),
  '}',
  '',
  'html.galben:not(.dark) .item-card {',
  ...nightSwap,
  ...scale(BRAND, NIGHT),
  '}',
  ...SURFACES.map(([cls, alpha]) => `html.galben:not(.dark) .item-card .${cls} { background-color: rgb(23 23 23 / ${alpha}); }`),
  '',
  `${onFill('html.galben:not(.dark) ', ALL_FILLS, ':not(.stay-dark, .stay-dark *, .item-card *)')} {`,
  `  color: ${YELLOW};`,
  '}',
  '',
  [
    onFill('html.galben.dark ', ALL_FILLS, ':not(.stay-dark, .stay-dark *)'),
    onFill('html.galben .item-card ', ALL_FILLS),
    onFill('html.galben .stay-dark ', DARK_AREA_FILLS),
    onFill('html.galben ', DARK_AREA_FILLS, '.stay-dark'),
  ].join(',\n') + ' {',
  '  color: #000;',
  '}',
  '',
  '/* Light text on a fill that is yellow where it stands: white turns black there (see the generator) */',
  `${everyFill.join(',\n')} {`,
  '  --color-white: #fff;',
  '}',
  '',
  `${yellowFills.join(',\n')} {`,
  '  --color-white: #000;',
  '  --fill-text-inside: #fff;',
  '}',
  '',
  `${darkAreaRest.join(',\n')} {`,
  ...ownTints,
  '}',
  '',
  `${yellowInDarkAreas.join(',\n')} {`,
  ...darkTints,
  '}',
  '',
  '@layer components {',
  `${yellowFills.join(',\n')} {`,
  '  color: #000;',
  '}',
  '',
  `${darkInside.join(',\n')} {`,
  '  color: var(--fill-text-inside);',
  '}',
  '}',
]

writeFileSync(new URL('../src/galben-palette.css', import.meta.url), lines.join('\n') + '\n')
console.log('src/galben-palette.css written:', lines.length, 'lines')
