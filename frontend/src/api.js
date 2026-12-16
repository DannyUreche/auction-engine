// Comunicarea cu backend-ul Spring. Toate cererile merg la /api (vezi proxy-ul din vite.config.js).

const TOKEN_KEY = 'auction_token'

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (token) => localStorage.setItem(TOKEN_KEY, token)
export const clearToken = () => localStorage.removeItem(TOKEN_KEY)

// The server answers 503 while its database doesn't answer (the free database is stopped until next month once its
// allowance is used up; the site keeps running without it): remembered here and announced with 'api:unavailable' for
// OutageBanner, which explains why nothing loads
let unavailable = false
export const apiUnavailable = () => unavailable

export async function api(path, { method = 'GET', body, auth = true } = {}) {
  const headers = {}
  // FormData (fisiere) se trimite asa cum e: browserul seteaza singur Content-Type cu "boundary"
  const isFormData = body instanceof FormData
  if (body !== undefined && !isFormData) headers['Content-Type'] = 'application/json'

  const token = getToken()
  if (auth && token) headers.Authorization = `Bearer ${token}`

  // While the page loads, each request starts in a task of its own: a call to fetch() costs about a millisecond of
  // main thread, and the dozen requests of the first effects added up to one long task blocking the page
  if (typeof document !== 'undefined' && document.readyState !== 'complete') await new Promise((resolve) => setTimeout(resolve))

  const response = await fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  })

  // Unele rute intorc text simplu (ex: inregistrarea), altele JSON
  const text = await response.text()
  let data = text
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    // raspunsul nu e JSON, il pastram ca text
  }

  if (!response.ok) {
    // Token expirat sau invalid: anuntam aplicatia sa deconecteze utilizatorul
    if (response.status === 401 && auth) {
      window.dispatchEvent(new Event('auth:expired'))
    }
    // our server's 503 carries the reason; a proxy's error page (Render while it restarts) doesn't
    if (response.status === 503 && data?.eroare) {
      unavailable = true
      window.dispatchEvent(new Event('api:unavailable'))
    }
    const error = new Error(data?.eroare || `A aparut o eroare (${response.status})`)
    error.status = response.status
    throw error
  }

  return data
}

// ---------- Pozele unui obiect (doar vanzatorul are voie); fiecare intoarce obiectul actualizat ----------

export const MAX_IMAGES = 5

// Adauga o poza la sfarsitul listei. Big or sideways photos are shrunk/turned upright in the browser first and
// the GPS position is cut out (photoPrep.js, loaded only when a photo is uploaded), so the server gets ~300 KB
// instead of a 5 MB camera file.
export async function uploadItemImage(itemId, file) {
  const { preparePhoto } = await import('./photoPrep.js')
  const form = new FormData()
  form.append('image', await preparePhoto(file))
  return api(`/items/${itemId}/images`, { method: 'POST', body: form })
}

// imageUrl arata ca /api/images/<nume-fisier>; serverul are nevoie doar de numele fisierului
const imageName = (imageUrl) => imageUrl.split('/').pop()

export const deleteItemImage = (itemId, imageUrl) =>
  api(`/items/${itemId}/images/${imageName(imageUrl)}`, { method: 'DELETE' })

export const setMainItemImage = (itemId, imageUrl) =>
  api(`/items/${itemId}/images/${imageName(imageUrl)}/main`, { method: 'POST' })

// Aceleasi reguli ca pe server, ca utilizatorul sa afle imediat daca fisierul nu e bun
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
// Photos are shrunk before the upload (photoPrep.js), so a camera file may be bigger; GIFs are sent as they are
export const MAX_PHOTO_BYTES = 30 * 1024 * 1024

export function checkImage(file) {
  if (!IMAGE_TYPES.includes(file.type)) return 'Fisierul trebuie sa fie o imagine JPG, PNG, WebP sau GIF!'
  if (file.type === 'image/gif' && file.size > MAX_IMAGE_BYTES) return 'O imagine GIF poate avea maxim 5 MB!'
  if (file.size > MAX_PHOTO_BYTES) return 'Imaginea poate avea maxim 30 MB!'
  return null
}

// Site statistics (/stats): the hero counters and "Cum functioneaza" both need them; one request per 5 s and tab
let statsRequest = null
let statsAt = 0
export function fetchStats() {
  if (!statsRequest || Date.now() - statsAt > 5000) {
    statsAt = Date.now()
    statsRequest = api('/stats', { auth: false }).catch(() => null)
  }
  return statsRequest
}

// One formatter each, built once: creating an Intl formatter is slow and prices are formatted on every countdown tick
const priceFormat = new Intl.NumberFormat('ro-RO', { style: 'currency', currency: 'RON' })
const wholePriceFormat = new Intl.NumberFormat('ro-RO', { style: 'currency', currency: 'RON', maximumFractionDigits: 0 })
const dateFormat = new Intl.DateTimeFormat('ro-RO', { dateStyle: 'medium', timeStyle: 'short' })

// Whole amounts without ",00" (3.100 RON, not 3.100,00 RON); bani only when there are some
export const formatPrice = (value) =>
  Number.isInteger(Math.round(Number(value) * 100) / 100) ? wholePriceFormat.format(value) : priceFormat.format(value)

// Serverul trimite orele in UTC, dar fara fus orar (ex: "2026-11-23T22:05:00").
// Fara "Z" la final, browserul le-ar citi ca ora locala si ar gresi cu cateva ore.
export function parseDate(value) {
  if (!value) return null
  return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`)
}

export const formatDate = (value) =>
  dateFormat.format(parseDate(value))

// "acum 12s", "acum 3 min"...
// Current interface language (set on <html lang> by i18n.jsx), for plain helpers that are not components
export const isEnglish = () => document.documentElement.lang === 'en'

export function timeAgo(value, now) {
  const seconds = Math.max(0, Math.round((now - parseDate(value).getTime()) / 1000))
  const text =
    seconds < 60 ? `${seconds}s`
    : seconds < 3600 ? `${Math.floor(seconds / 60)} min`
    : seconds < 86400 ? `${Math.floor(seconds / 3600)} h`
    : isEnglish() ? `${Math.floor(seconds / 86400)} d`
    : `${Math.floor(seconds / 86400)} z`
  return isEnglish() ? `${text} ago` : `acum ${text}`
}

// Current price of a Dutch auction (same formula as Item.dutchPriceAt on the server):
// start price minus one drop per full minute since the start, never below the floor price
export function dutchPrice(item, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - parseDate(item.startTime).getTime()) / 60000))
  return Math.max(Number(item.floorPrice), Number(item.startPrice) - Number(item.priceDrop) * minutes)
}
