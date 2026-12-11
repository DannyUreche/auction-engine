// The searches typed on /cauta, newest first, kept only in this browser (localStorage): shown under the search field
// together with the saved searches. Words shorter than 2 letters, repeats (ignoring case) and anything past 10 are dropped.
const KEY = 'searchHistory'
export const HISTORY_LIMIT = 10

export function loadHistory(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage?.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((q) => typeof q === 'string').slice(0, HISTORY_LIMIT) : []
  } catch {
    return []
  }
}

function save(list, storage) {
  try {
    storage?.setItem(KEY, JSON.stringify(list))
  } catch {
    // private mode or a full storage: the history just isn't kept
  }
  return list
}

export function rememberSearch(text, storage = globalThis.localStorage) {
  const q = String(text ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  const list = loadHistory(storage)
  if (q.length < 2) return list
  return save([q, ...list.filter((old) => old.toLowerCase() !== q.toLowerCase())].slice(0, HISTORY_LIMIT), storage)
}

export function forgetSearch(text, storage = globalThis.localStorage) {
  return save(
    loadHistory(storage).filter((old) => old !== text),
    storage,
  )
}

export function clearHistory(storage = globalThis.localStorage) {
  return save([], storage)
}
