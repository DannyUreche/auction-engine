// Applies the theme before the page appears (otherwise dark mode would flash white while loading).
// A saved choice wins; otherwise we follow the system setting. A separate file (not inline) so the
// Content-Security-Policy can forbid inline scripts.
try {
  var saved = localStorage.getItem('theme')
  var dark = saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
  if (dark) document.documentElement.classList.add('dark')
} catch (e) {}
