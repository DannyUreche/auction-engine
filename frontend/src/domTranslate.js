// Switches the whole page to English (owner, 2026-12-11: "RO/EN must change everything"). Instead of a t() call in every
// component, a MutationObserver looks at every text node and the text attributes (placeholder, title, aria-label, alt)
// that React writes, and swaps the ones the dictionary knows. Keys with {0}, {1}... are patterns, so texts with numbers,
// prices or names inside ("{0} rezultate") are found too. Going back to Romanian restores the original texts.
// React keeps working: it only ever compares with its own copy of the text, and when it writes a new Romanian text,
// the observer sees it and translates it again before the browser paints.

const ATTRIBUTES = ['placeholder', 'title', 'aria-label', 'alt']
// never touched: code, what the user is typing and anything marked translate="no"
const SKIP = 'script,style,textarea,code,pre,[translate="no"],[contenteditable="true"]'

// the words a placeholder may contain that are translated with it (units of countdowns and counters)
const WORDS = new Set(['zile', 'zi', 'ore', 'ora', 'obiect', 'obiecte', 'oferta', 'oferte', 'licitatie', 'licitatii'])
// dates written by Intl with Romanian month names: "3 mai", "23 aprilie - 3 mai", "26 noiembrie 2026, 14:30"
const MONTHS = {
  ianuarie: 'January', februarie: 'February', martie: 'March', aprilie: 'April', mai: 'May', iunie: 'June', iulie: 'July',
  august: 'August', septembrie: 'September', octombrie: 'October', noiembrie: 'November', decembrie: 'December',
  ian: 'Jan', feb: 'Feb', mar: 'Mar', apr: 'Apr', iun: 'Jun', iul: 'Jul', aug: 'Aug', sept: 'Sept', oct: 'Oct', nov: 'Nov', dec: 'Dec',
}
const MONTH = new RegExp(`\\b(?:${Object.keys(MONTHS).join('|')})\\b\\.?`, 'gi')
const DATE = new RegExp(`^[\\d\\s.,:–·-]*(?:(?:${Object.keys(MONTHS).join('|')})\\.?[\\d\\s.,:–·-]*)+$`, 'i')

const normalize = (text) => text.replace(/\s+/g, ' ').trim()
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// lookup(text) -> English text, or null when the dictionary has nothing for it
export function createLookup(dictionary) {
  const exact = new Map()
  const patterns = []
  for (const [ro, en] of Object.entries(dictionary)) {
    const key = normalize(ro)
    if (!/\{\w+\}/.test(key)) {
      exact.set(key, en)
      continue
    }
    const parts = key.split(/(\{\w+\})/)
    const literal = parts.filter((part) => !/^\{\w+\}$/.test(part)).join('')
    // "{0} {1}" would match any text: a pattern needs some words of its own, and one with only a short word
    // ("{0} din {1}") only takes numbers, so it never catches a sentence that happens to contain " din "
    const letters = (literal.match(/[A-Za-z]/g) ?? []).length
    if (letters < 2) continue
    const names = []
    const source = parts
      .map((part) => {
        const name = part.match(/^\{(\w+)\}$/)?.[1]
        if (!name) return escapeRegex(part)
        names.push(name)
        return '(.+?)'
      })
      .join('')
    // the longest fixed piece: a cheap test before the regular expression
    const anchor = parts.filter((part) => !/^\{\w+\}$/.test(part)).sort((x, y) => y.length - x.length)[0]
    patterns.push({ regex: new RegExp(`^${source}$`), en, names, anchor, size: literal.length, numeric: letters < 4 })
  }
  patterns.sort((a, b) => b.size - a.size) // most specific first

  // a placeholder holds a number, a price, a name or a few words ("13 zile 4 ore"): its known words are translated too
  const fill = (value) => (exact.has(value) ? exact.get(value) : value.replace(/[A-Za-z]+/g, (word) => (WORDS.has(word) ? exact.get(word) ?? word : word)))

  return (text) => {
    const key = normalize(text)
    if (!key || !/[A-Za-z]/.test(key)) return null
    const hit = exact.get(key)
    if (hit != null) return hit
    if (DATE.test(key)) return key.replace(MONTH, (month) => MONTHS[month.toLowerCase().replace('.', '')])
    for (const pattern of patterns) {
      if (!key.includes(pattern.anchor)) continue
      const match = pattern.regex.exec(key)
      // placeholders are short; a whole sentence caught by " din " is not a match
      const values = match?.slice(1) ?? []
      if (!match || values.some((value) => value.length > 40)) continue
      if (pattern.numeric && !values.every((value) => /^[\d\s.,%:+-]*\d[\d\s.,%:+-]*(?:[A-Z]{3})?$/.test(value))) continue
      return pattern.en.replace(/\{(\w+)\}/g, (all, name) => (pattern.names.includes(name) ? fill(match[pattern.names.indexOf(name) + 1]) : all))
    }
    return null
  }
}

// keeps the spaces around the text: "Pret " + <b> must stay "Price " + <b>
function withSpaces(original, translated) {
  const lead = original.match(/^\s*/)[0]
  const trail = original.match(/\s*$/)[0]
  return lead + translated + trail
}

// Starts translating everything under `root`; returns stop(), which puts the Romanian texts back.
// machine(text) (optional) handles what the dictionary doesn't know: English text, a Promise of it, or null.
export function translatePage(root, lookup, machine) {
  const texts = new Map() // text node -> { original, shown }
  const attributes = new Map() // element -> { attribute: { original, shown } }
  const skipped = (element) => !element || element.closest(SKIP)
  let stopped = false

  // the dictionary first, then the machine; a late machine answer is used only if the text is still the same
  function translateThen(current, show, still) {
    const en = lookup(current)
    if (en != null) return show(en)
    const later = machine?.(current)
    if (typeof later === 'string') return show(later)
    later?.then((result) => {
      if (result && !stopped && still()) show(result)
    })
  }

  function text(node) {
    const current = node.nodeValue
    const known = texts.get(node)
    if (known && known.shown === current) return // our own translation, still there
    texts.delete(node)
    if (!/[A-Za-z]/.test(current) || skipped(node.parentElement)) return
    translateThen(
      current,
      (en) => {
        const shown = withSpaces(current, en)
        texts.set(node, { original: current, shown })
        if (shown !== current) node.nodeValue = shown
      },
      () => node.isConnected && node.nodeValue === current,
    )
  }

  function attribute(element, name) {
    const current = element.getAttribute(name)
    const known = attributes.get(element)?.[name]
    if (current == null || (known && known.shown === current)) return
    if (skipped(element)) return
    translateThen(
      current,
      (en) => setAttribute(element, name, current, en),
      () => element.isConnected && element.getAttribute(name) === current,
    )
  }

  function setAttribute(element, name, current, en) {
    const record = attributes.get(element) ?? {}
    record[name] = { original: current, shown: en }
    attributes.set(element, record)
    if (en !== current) element.setAttribute(name, en)
  }

  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) return text(node)
    if (node.nodeType !== Node.ELEMENT_NODE) return
    for (const name of ATTRIBUTES) if (node.hasAttribute(name)) attribute(node, name)
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
    for (let current = walker.nextNode(); current; current = walker.nextNode()) {
      if (current.nodeType === Node.TEXT_NODE) text(current)
      else for (const name of ATTRIBUTES) if (current.hasAttribute(name)) attribute(current, name)
    }
  }

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'characterData') text(record.target)
      else if (record.type === 'attributes') attribute(record.target, record.attributeName)
      else record.addedNodes.forEach(walk)
    }
  })
  walk(root)
  observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES })

  // forget the nodes React has thrown away
  const prune = setInterval(() => {
    for (const node of texts.keys()) if (!node.isConnected) texts.delete(node)
    for (const element of attributes.keys()) if (!element.isConnected) attributes.delete(element)
  }, 30000)

  return function stop() {
    stopped = true
    observer.disconnect()
    clearInterval(prune)
    for (const [node, { original, shown }] of texts) if (node.nodeValue === shown) node.nodeValue = original
    for (const [element, record] of attributes)
      for (const [name, { original, shown }] of Object.entries(record)) if (element.getAttribute(name) === shown) element.setAttribute(name, original)
    texts.clear()
    attributes.clear()
  }
}
