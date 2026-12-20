// Number fields take no letters (owner 2026-12-20): one listener for the whole page stops typing, pasting or dropping
// anything but digits into an <input type="number"> or an input with inputmode="decimal" (plus one decimal separator,
// "." or ",") or inputmode="numeric" (digits only). A paste keeps its digits: "1.350 RON" becomes "1.350".
// Mark a new number field with one of these, never a bare type="text".

const SEPARATOR = /[.,]/

export function numberKind(input) {
  if (typeof HTMLInputElement === 'undefined' || !(input instanceof HTMLInputElement)) return null
  const mode = input.getAttribute('inputmode')
  if (mode === 'numeric') return 'digits'
  if (mode === 'decimal' || input.type === 'number') return 'decimal'
  return null
}

// Is this a whole value the field may hold?
export function fitsNumber(kind, text) {
  return kind === 'digits' ? /^\d*$/.test(text) : /^\d*[.,]?\d*$/.test(text)
}

// The digits of a pasted text, with its first decimal separator ("1.350 RON" -> "1.350", "a1b2" -> "12")
export function cleanNumber(kind, text) {
  const kept = String(text).replace(kind === 'digits' ? /\D/g : /[^\d.,]/g, '')
  if (kind === 'digits') return kept
  const first = kept.search(SEPARATOR)
  return first < 0 ? kept : kept.slice(0, first + 1) + kept.slice(first + 1).replace(/[.,]/g, '')
}

// The caret and selection of a field; a number input has none (null)
function selection(input) {
  try {
    return input.selectionStart == null ? null : [input.selectionStart, input.selectionEnd]
  } catch {
    return null
  }
}

export function guardNumberInput(event) {
  const input = event.target
  const kind = numberKind(input)
  if (!kind || typeof event.data !== 'string' || !event.inputType?.startsWith('insert')) return
  // the keyboard of a phone composes words: its digits arrive whole once it is done, so leave it alone
  if (event.inputType === 'insertCompositionText') return
  const range = selection(input)
  const replace = (text) => (range ? input.value.slice(0, range[0]) + text + input.value.slice(range[1]) : null)
  const next = replace(event.data)
  // a number input doesn't say where the caret is: judge the inserted text alone
  const fine = next != null ? fitsNumber(kind, next) : fitsNumber(kind, event.data) && !(SEPARATOR.test(event.data) && SEPARATOR.test(input.value))
  if (fine) return
  event.preventDefault()
  const pasted = event.inputType === 'insertFromPaste' || event.inputType === 'insertFromDrop'
  if (!pasted || !range) return
  const clean = cleanNumber(kind, event.data)
  if (!clean || !fitsNumber(kind, replace(clean))) return
  // write the digits in place and tell React (it listens to "input")
  input.setRangeText(clean, range[0], range[1], 'end')
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

export function installNumberGuard(root = document) {
  root.addEventListener('beforeinput', guardNumberInput, true)
}
