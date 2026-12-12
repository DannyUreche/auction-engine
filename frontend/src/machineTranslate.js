// Text that no dictionary can hold - listing titles and descriptions written by sellers, questions, server messages -
// goes to the browser's own translator when English is on (owner, 2026-12-11: the item title stayed Romanian).
// Chrome's Translator API runs on the device: free, no key, nothing leaves the browser. Browsers without it keep
// that text Romanian. The language model is downloaded once, which the browser allows only after a click, so the
// RO/EN button calls prepareMachineTranslation(); later visits find it already there.

const LANGUAGES = { sourceLanguage: 'ro', targetLanguage: 'en' }
const done = new Map() // Romanian text -> English text
const pending = new Map() // Romanian text -> Promise
let translator = null // Promise<Translator | null>
const listeners = new Set() // called once a translator is ready, so the page can translate what it showed before

const api = () => globalThis.Translator ?? null

async function open() {
  const Translator = api()
  if (!Translator) return null
  // 'downloadable' needs a click: prepareMachineTranslation() starts it from the RO/EN button
  if ((await Translator.availability(LANGUAGES)) !== 'available') return null
  return Translator.create(LANGUAGES)
}

// call from a click handler (user activation), before switching to English
export function prepareMachineTranslation() {
  const Translator = api()
  if (!Translator) return
  pending.clear()
  translator = Translator.create(LANGUAGES).then(
    (engine) => {
      listeners.forEach((listener) => listener())
      return engine
    },
    () => null,
  )
}

// English already chosen on an earlier visit but the model is missing: the next click anywhere starts the download
export function prepareOnNextClick() {
  const Translator = api()
  if (!Translator) return () => {}
  let armed = true
  const click = () => {
    if (armed) prepareMachineTranslation()
    armed = false
  }
  Translator.availability(LANGUAGES).then((state) => {
    if (armed && (state === 'downloadable' || state === 'downloading')) document.addEventListener('pointerdown', click, { capture: true, once: true })
  }, () => {})
  return () => {
    armed = false
    document.removeEventListener('pointerdown', click, { capture: true })
  }
}

export function onMachineReady(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// worth sending: some words, not a username, a number or a code
export function worthTranslating(text) {
  if (text.length < 4 || text.length > 3000) return false
  const words = text.match(/[A-Za-zĂÂÎȘȚăâîșț]{2,}/g) ?? []
  return words.length >= 2 && words.some((word) => word.length >= 3)
}

// -> the English text (already known), a Promise of it (or of null), or null when there is nothing to do
export function machineTranslate(text) {
  const key = text.replace(/\s+/g, ' ').trim()
  if (!worthTranslating(key) || !api()) return null
  if (done.has(key)) return done.get(key)
  if (pending.has(key)) return pending.get(key)
  translator ??= open().catch(() => null)
  const job = translator
    .then((engine) => engine?.translate(key) ?? null)
    .then(
      (english) => {
        pending.delete(key)
        if (english) done.set(key, english)
        else translator = null // not ready yet (model downloading): ask again next time
        return english || null
      },
      () => {
        pending.delete(key)
        return null
      },
    )
  pending.set(key, job)
  return job
}
