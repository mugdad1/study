// @ts-check
// The pomodoro strip — one 30-minute timer under the toolbar, and a flip.
//
// Deliberately small. This file used to carry a streak, a steps-today count
// and a best-day record, all counted by polling the URL once a second and
// treating a changed `?step=` as work done. That counted clicks, not study:
// bouncing between two steps inflated it, twenty minutes and two seconds
// scored the same, and `state.js` already tracked real completion anyway.
// A counter standing in the corner keeping score is a supervisor, not a gift.
// 2026-09-28 — the counting is gone.
//
// What is left is the part that was worth keeping: press it, get thirty
// minutes, and when the thirty ends the strip turns over and says something
// plain, then turns back by itself.
//
// It was fifty minutes until 2026-09-29, three days in. Fifty was borrowed
// from the study-with-me videos and proved too long to stay on the material.
// Thirty is the chosen block — the day totals are unchanged, only the block
// they are cut into.
//
// Nothing here measures anything. There is no history, no score to lose, no
// day to break, nothing stored except the end timestamp of a running timer —
// one key, removed the moment the timer stops.

const STORE_TIMER = 'study.pomodoro'  // { end: epochMs, len: ms } | absent
const POMODORO_MS = 30 * 60 * 1000

/** Lines are deliberately plain. No hype, no "crush it" — the house style. */
const LINES = [
  'One pomodoro. That is the whole ask.',
  'Thirty minutes, and then you are free until the next one.',
  'You opened it. That was the hard part.',
  'Two weeks decides a grade. You just spent one of them.',
  'Start ugly — momentum is the scarce thing here, not time.',
  'The exam will not ask how you felt at the start.',
  'Bad day? One step counts. Close it afterwards.',
  'Done. Note what was hard, then go eat something.',
]

/** @type {number | null} end timestamp of the running timer, or null */
let timerEnd = null
/** @type {number | null} */
let interval = null

let lineIdx = 0

function load() {
  try {
    const raw = localStorage.getItem(STORE_TIMER)
    if (!raw) return
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed.end !== 'number') return
    if (parsed.end > Date.now()) {
      timerEnd = parsed.end
    } else {
      // It ran out while the page was closed. Nothing was being counted, so
      // there is nothing to credit and no line to deliver — clear the key so
      // it cannot sit there forever, and start idle.
      localStorage.removeItem(STORE_TIMER)
    }
  } catch { /* corrupt storage must not break the app */ }
}

function saveTimer() {
  try {
    if (timerEnd) localStorage.setItem(STORE_TIMER, JSON.stringify({ end: timerEnd, len: POMODORO_MS }))
    else localStorage.removeItem(STORE_TIMER)
  } catch { /* quota */ }
}

function nextLine() {
  lineIdx = (lineIdx + 1) % LINES.length
  return LINES[lineIdx]
}

/** Flip the strip over, show `text` for a beat, then flip back by itself. */
function reveal(text) {
  const strip = document.getElementById('pomodoro')
  const back = document.getElementById('pomodoro-back')
  if (!strip || !back) return
  back.textContent = text
  strip.classList.add('flipped')
  window.setTimeout(() => strip.classList.remove('flipped'), 4600)
}

function fmt(msLeft) {
  const total = Math.max(0, Math.ceil(msLeft / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function paintTimer() {
  const btn = document.getElementById('pomodoro-start')
  if (!btn) return
  if (timerEnd) {
    const left = timerEnd - Date.now()
    if (left <= 0) { finish(); return }
    btn.textContent = `⏸ ${fmt(left)}`
    btn.classList.add('running')
    btn.title = 'Pomodoro running — click to stop'
  } else {
    btn.textContent = '▶ 30:00'
    btn.classList.remove('running')
    btn.title = 'One 30-minute pomodoro'
  }
}

function finish() {
  timerEnd = null
  saveTimer()
  paintTimer()
  reveal(nextLine())
}

function stopTimer() {
  timerEnd = null
  saveTimer()
  paintTimer()
}

function tick() {
  if (timerEnd) paintTimer()
}

export function initPomodoro() {
  const strip = document.getElementById('pomodoro')
  const btn = document.getElementById('pomodoro-start')
  if (!strip || !btn) return
  load()
  strip.hidden = false
  paintTimer()

  btn.addEventListener('click', () => {
    if (timerEnd) stopTimer()
    else {
      timerEnd = Date.now() + POMODORO_MS
      saveTimer()
      paintTimer()
      reveal('Thirty minutes. Nothing else is asked of you until it ends.')
    }
  })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') paintTimer()
  })

  interval = window.setInterval(tick, 1000)
}
