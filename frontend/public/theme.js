// Applies the theme before the page appears (otherwise dark mode would flash white while loading).
// A saved choice wins; otherwise we follow the system setting. A separate file (not inline) so the
// Content-Security-Policy can forbid inline scripts.
try {
  var saved = localStorage.getItem('theme')
  var dark = saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
  if (dark) document.documentElement.classList.add('dark')
} catch (e) {}

try {
  var perf = localStorage.getItem('perf')
  var nav = navigator
  var weak = (nav.deviceMemory && nav.deviceMemory <= 4) || (nav.hardwareConcurrency && nav.hardwareConcurrency <= 4)
    || (nav.connection && nav.connection.saveData) || matchMedia('(prefers-reduced-motion: reduce)').matches
  var auto = perf && perf.indexOf('auto-lite:') === 0 && Date.now() - Number(perf.slice(10)) < 7 * 86400000
  if (perf === 'lite' || auto || (perf !== 'full' && weak)) document.documentElement.classList.add('lite')
} catch (e) {}
