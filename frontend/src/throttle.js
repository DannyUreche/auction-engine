// Runs fn at most once per `ms`: the first call goes through at once, the calls that follow within the window are
// folded into a single call at its end (with the latest arguments). Live events can arrive many per second; the
// pages refetch at most this often.
export function throttle(fn, ms) {
  let last = 0
  let timer = null
  let pending = null
  return (...args) => {
    const wait = last + ms - Date.now()
    if (wait <= 0 && !timer) {
      last = Date.now()
      fn(...args)
      return
    }
    pending = args
    if (!timer) {
      timer = setTimeout(() => {
        timer = null
        last = Date.now()
        fn(...pending)
      }, Math.max(0, wait))
    }
  }
}
