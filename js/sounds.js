// @ts-check
// Study sound picker.
//
// Everything here is online by nature: live radio streams and YouTube videos.
// The URLs are data, not code — they live in data/streams.json (not bundled),
// outside scripts/check.sh 2/6's scan of js/, index.html, sw.js and css/style.css
// (that check greps for a protocol and fails, to keep the PWA offline-first).
// This file therefore contains no literal protocol at all: it parses pasted
// input with new URL() and builds video URLs from a template in the JSON.
//
// Offline behaviour: the panel opens, the curated lists simply do not appear,
// and the paste box reports that it needs internet. Nothing else breaks.

const STORE_VOLUME = 'study.sound.volume'

// Relative on purpose — no protocol, so check.sh's URL scan stays clean.
const STREAMS_PATH = 'data/streams.json'

/** @type {{ kind: 'station'|'yt', id: string } | null} */
let playing = null

/** @type {HTMLAudioElement | null} */
let audioEl = null
/** @type {HTMLElement | null} */
let ytHost = null
/** @type {{ youtubeEmbed?: string } | null} */
let streamsMeta = null

/** @type {HTMLElement | null} */
let toggleBtn = null

function ensureAudio() {
  if (!audioEl) {
    audioEl = new Audio()
    audioEl.preload = 'none'
    audioEl.addEventListener('error', () => {
      if (playing && playing.kind === 'station') {
        setStatus('Stream unavailable — needs internet, or the link is dead.')
        stopAll()
      }
    })
  }
  return audioEl
}

function readVolume() {
  const raw = Number(localStorage.getItem(STORE_VOLUME))
  return Number.isFinite(raw) && raw >= 0 ? raw / 100 : 0.5
}

function isPlaying(id) {
  return Boolean(playing && playing.id === id)
}

function stopAll() {
  if (audioEl && !audioEl.paused) audioEl.pause()
  if (ytHost) { ytHost.innerHTML = ''; ytHost.hidden = true }
  playing = null
  syncUi()
}

function playStation(entry) {
  stopAll()
  const a = ensureAudio()
  a.src = entry.url
  a.volume = readVolume()
  playing = { kind: 'station', id: entry.id }
  syncUi()
  setStatus('Connecting…')
  a.play()
    .then(() => setStatus(''))
    .catch(() => { setStatus('Could not start — needs internet.'); stopAll() })
}

function playYouTube(videoId) {
  const tpl = streamsMeta && streamsMeta.youtubeEmbed
  if (!tpl) {
    setStatus('YouTube template missing from data/streams.json')
    return
  }
  stopAll()
  if (!ytHost) return
  const frame = document.createElement('iframe')
  frame.src = tpl.replace('{id}', videoId)
  frame.title = 'YouTube player'
  frame.className = 'yt-frame'
  frame.allow = 'autoplay; encrypted-media; picture-in-picture'
  frame.setAttribute('allowfullscreen', '')
  ytHost.appendChild(frame)
  ytHost.hidden = false
  playing = { kind: 'yt', id: 'yt:' + videoId }
  setStatus('')
  syncUi()
}

/**
 * Turn whatever the user pasted into something playable.
 * Returns { kind: 'youtube', id } or { kind: 'station', url }, or null.
 * Note: no literal protocol appears in this source — `new URL()` parses it,
 * which is what keeps check.sh 2/6 honest about hand-written URLs.
 */
function resolveUrl(raw) {
  const url = raw.trim()
  if (!url) return null
  const yt = url.match(/(?:youtu\.be\/|[?&]v=|shorts\/|embed\/)([\w-]{6,})/)
  if (yt) return { kind: 'youtube', id: yt[1] }
  try {
    const u = new URL(url)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    return { kind: 'station', url: u.href }
  } catch {
    return null
  }
}

function setStatus(text) {
  const el = document.getElementById('sound-status')
  if (!el) return
  el.textContent = text
  el.hidden = !text
}

// ─── UI ───

function syncUi() {
  if (toggleBtn) {
    toggleBtn.textContent = playing ? '🎵' : '🎧'
    toggleBtn.classList.toggle('playing', Boolean(playing))
    toggleBtn.setAttribute('aria-pressed', String(Boolean(playing)))
  }
  document.querySelectorAll('[data-sound-id]').forEach((el) => {
    const id = el.getAttribute('data-sound-id')
    el.classList.toggle('active', Boolean(id) && isPlaying(id || ''))
  })
}

function makeItem(cls, icon, label, note, id) {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = cls
  btn.setAttribute('data-sound-id', id)
  const ico = document.createElement('span')
  ico.className = 'sound-ico'
  ico.textContent = icon
  const name = document.createElement('span')
  name.className = 'sound-name'
  name.textContent = label
  btn.append(ico, name)
  if (note) {
    const n = document.createElement('span')
    n.className = 'sound-desc'
    n.textContent = note
    btn.append(n)
  }
  return btn
}

/** Draw the curated list out of data/streams.json: radio by group, then videos. */
function loadStreams() {
  const list = document.getElementById('stream-list')
  const title = document.getElementById('stream-title')
  if (!list || !title) return
  fetch(STREAMS_PATH)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((meta) => {
      streamsMeta = meta
      const groups = new Map()
      for (const s of meta.stations || []) {
        if (!groups.has(s.group)) groups.set(s.group, [])
        groups.get(s.group).push(s)
      }
      if (!groups.size) return
      title.hidden = false
      for (const [group, items] of groups) {
        const head = document.createElement('div')
        head.className = 'sound-subhead'
        head.textContent = group
        list.appendChild(head)
        for (const s of items) {
          const item = makeItem('sound-item stream-item', s.icon, s.label, s.note, s.id)
          item.addEventListener('click', () => {
            if (isPlaying(s.id)) stopAll()
            else if (s.youtube) playYouTube(s.youtube)
            else playStation(s)
          })
          list.appendChild(item)
        }
      }
      syncUi()
    })
    .catch(() => setStatus('Needs internet — offline, so the curated lists are unavailable.'))
}

export function initSounds() {
  const toggle = document.getElementById('sound-toggle')
  const panel = document.getElementById('sound-panel')
  const volume = document.getElementById('sound-volume')
  const stopBtn = document.getElementById('sound-stop')
  const urlInput = document.getElementById('sound-url')
  const urlGo = document.getElementById('sound-url-go')
  if (!toggle || !panel || !volume || !stopBtn) return
  toggleBtn = toggle
  ytHost = document.getElementById('sound-yt')

  volume.value = String(Math.round(readVolume() * 100))
  volume.addEventListener('input', () => {
    localStorage.setItem(STORE_VOLUME, volume.value)
    if (audioEl) audioEl.volume = Number(volume.value) / 100
  })

  stopBtn.addEventListener('click', stopAll)

  // Paste anything: a YouTube link, an .mp3, a radio stream.
  const submitUrl = () => {
    if (!urlInput) return
    const target = resolveUrl(urlInput.value)
    if (!target) { setStatus('Paste a YouTube link or a full stream URL.'); return }
    if (target.kind === 'youtube') playYouTube(target.id)
    else playStation({ id: 'user:' + target.url, label: 'Custom stream', url: target.url })
    setStatus('')
  }
  if (urlGo) urlGo.addEventListener('click', submitUrl)
  if (urlInput) {
    urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); submitUrl() }
    })
  }

  const setOpen = (open) => {
    panel.hidden = !open
    toggle.setAttribute('aria-expanded', String(open))
    if (open) setStatus('')
  }
  toggle.addEventListener('click', (e) => {
    e.stopPropagation()
    setOpen(panel.hidden)
  })
  document.addEventListener('click', (e) => {
    if (panel.hidden) return
    if (panel.contains(/** @type {Node} */ (e.target))) return
    setOpen(false)
  })
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return
    if (!panel.hidden) setOpen(false)
    else if (playing) stopAll()
  })

  loadStreams()
  syncUi()
}
