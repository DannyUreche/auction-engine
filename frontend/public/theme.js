// Applies the theme before the page appears (otherwise dark mode would flash white while loading).
// A saved choice wins; otherwise the site starts in night mode (owner's choice, 2026-12-12) and in the yellow-and-black
// palette (owner's choice, 2026-12-21: only a saved palette 'mov' keeps the neon one). A separate file
// (not inline) so the Content-Security-Policy can forbid inline scripts.
try {
  var saved = localStorage.getItem('theme')
  var dark = saved !== 'light'
  if (dark) document.documentElement.classList.add('dark')
  var galben = localStorage.getItem('palette') !== 'mov'
  if (galben) document.documentElement.classList.add('galben')
  var bar = document.querySelector('meta[name="theme-color"]')
  if (bar) bar.setAttribute('content', !galben ? '#4f46e5' : dark ? '#000000' : '#ffd100')
} catch (e) {}

try {
  var perf = localStorage.getItem('perf')
  var nav = navigator
  var weak = (nav.deviceMemory && nav.deviceMemory <= 2) || (nav.hardwareConcurrency && nav.hardwareConcurrency <= 2)
    || (nav.connection && nav.connection.saveData) || matchMedia('(prefers-reduced-motion: reduce)').matches
  var auto = perf && perf.indexOf('slow:') === 0 && Date.now() - Number(perf.slice(5)) < 7 * 86400000
  if (perf === 'lite' || auto || (perf !== 'full' && weak)) document.documentElement.classList.add('lite')
} catch (e) {}
