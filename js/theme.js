// @ts-check
// Odyssey Dark theme — static, fully offline (hljs CSS vendored in index.html).
// Colour source: noctalia custom palette "Odyssey" (surface #141312,
// accent #e8192c). Set THEME to 'gruvbox' to switch back.

const THEME = 'gruvbox'
const THEME_META = { odyssey: '#141312', gruvbox: '#282828' }

function initTheme() {
  document.body.setAttribute('data-theme', THEME)
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.content = THEME_META[THEME]
  requestAnimationFrame(() => { if (window.hljs) hljs.highlightAll() })
}

export { initTheme }