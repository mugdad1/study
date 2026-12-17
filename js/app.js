import { SUBJECTS, CHAPTERS, DAYS, DEFAULTS, DAY_SUBJECT } from './config.js'
import { DataService } from './data.js'
import { AppState } from './state.js'
import { Renderer } from './renderer.js'
import { initTheme } from './theme.js'
import { renderSearchResults } from './search.js'
import { renderSidebar, chapterOptionText, groupChapters, dayAsChapter, tabEntries } from './sidebar.js'
import { initSounds } from './sounds.js'
import { initPomodoro } from './pomodoro.js'

const state = new AppState()
const data = new DataService()
const renderer = new Renderer()

function esc(str) {
  const div = document.createElement('div')
  div.textContent = str
  return div.innerHTML
}

function getUrlParams() {
  const params = new URLSearchParams(window.location.search)
  return {
    subject: params.get('subject'),
    chapter: params.get('chapter'),
    search: params.get('search'),
  }
}

function updateUrlParams(subject, chapter, search = null) {
  const params = new URLSearchParams()
  if (subject) params.set('subject', subject)
  if (chapter) params.set('chapter', chapter)
  if (search) params.set('search', search)
  const newSearch = params.toString()
  window.history.replaceState(
    { subject, chapter, search }, '',
    `${window.location.pathname}${newSearch ? '?' + newSearch : ''}`
  )
}

function isValidSubject(subject) {
  return subject && SUBJECTS.some(s => s.id === subject)
}

function dayEntry(dayId) {
  return DAYS.find(d => d.id === dayId) || null
}

function isDayId(id) {
  return !!dayEntry(id)
}

// Which subject tab a day opens on — the first one. A day composes cards
// from any subject, so the day names its own tab (`subject` in config); a
// day that mixes courses falls back to the first tab.
function dayTab(day) {
  return day?.subject ?? DAY_SUBJECT
}

function daySubject(dayId) {
  const day = dayEntry(dayId)
  return day ? dayTab(day) : DEFAULTS.subject
}

function isValidChapter(subject, chapter) {
  if (!chapter) return false
  // Days are id-valid anywhere: their subject comes from the day itself, so
  // `?subject=os&chapter=d01` still resolves rather than silently dropping.
  if (isDayId(chapter)) return true
  return !!(CHAPTERS[subject] && CHAPTERS[subject].some(c => c.id === chapter))
}

async function switchSubject(id, chapterId = null) {
  if (!id || !isValidSubject(id)) {
    const fallback = SUBJECTS[0]?.id
    if (!fallback) {
      renderer.renderError('No subjects configured. Edit js/config.js to add SUBJECTS.')
      return
    }
    id = fallback
  }
  state.setSubject(id)
  state.setChapter(chapterId)
  renderer.renderTabs(id, SUBJECTS)
  // A tab lists its own days first, then its cards. A day opens on the tab it
  // names (its `subject`), at the front under a "Days" group, and the tab's
  // real cards stay listed below it. Listing only the days hid the tab's own
  // entries (2026-11-28); the OS quiz belongs under OS, not PR.
  //
  // `hidden` (2026-11-01) keeps a finished subject off the screen without
  // deleting it: the SEC cards and days stay in config, they just stop being
  // listed, so nothing has to be rewritten to bring them back.
  const days = DAYS.filter(d => !d.hidden && dayTab(d) === id)
  const chapters = tabEntries(days, CHAPTERS[id])
  state.loadIndex({ title: id.toUpperCase(), chapters })

  if (chapterId) {
    await loadChapter(chapterId)
  } else {
    renderer.renderLoading()
    renderSidebar(state)
    const area = document.getElementById('content-area')
    if (!area) return

    if (!state.chapters.length) {
      area.innerHTML = `
        <div class="content-header">
          <h1>${state.title}</h1>
          <div class="subtitle">No entries yet — add a card and a day in js/config.js.</div>
        </div>
      `
      return
    }

    area.innerHTML = `
      <div class="content-header">
        <h1>${state.title}</h1>
        <div class="subtitle">Select a chapter to begin</div>
      </div>
      ${groupChapters(state.chapters).map(g => `
        ${g.group ? `<h2 class="chapter-group-title">${esc(g.group)}</h2>` : ''}
        <div class="chapter-home">
          ${g.chapters.map(ch => `
            <div class="chapter-item" data-chapter="${esc(ch.id)}">
              <h3>${esc(chapterOptionText(ch))}</h3>
            </div>`).join('')}
        </div>
      `).join('')}
    `
    area.querySelectorAll('.chapter-item').forEach(item => {
      item.addEventListener('click', () => {
        switchSubject(state.subject, item.dataset.chapter)
        updateUrlParams(state.subject, item.dataset.chapter)
      })
    })
  }
}

async function loadChapter(chapterId) {
  // A day id routes to loadDay — same entry point for every caller (sidebar
  // change, URL restore, search jump, retry), so there is one load path.
  if (isDayId(chapterId)) return loadDay(chapterId)

  state.setChapter(chapterId)
  renderer.renderLoading()

  try {
    const steps = await data.loadChapter(state.subject, chapterId)
    state.loadSteps(steps)
  } catch {
    const subj = state.subject
    const ch = chapterId
    state.loadSteps([])
    renderer.renderError(`Failed to load ${subj}/${ch}.md`, () => {
      loadChapter(ch)
    })
    return
  }

  renderSidebar(state)
  loadStep(0)
}

// Load a study day: every chapter in `sources`, concatenated into one page.
// Nothing is copied — the steps come straight from the chapter files — so
// editing a chapter changes both places at once.
async function loadDay(dayId) {
  const day = dayEntry(dayId)
  if (!day) {
    renderer.renderError(`Unknown day: ${dayId}`)
    return
  }

  const subj = daySubject(dayId)
  state.setSubject(subj)
  renderer.renderTabs(subj, SUBJECTS)
  state.loadIndex({
    title: subj.toUpperCase(),
    chapters: [dayAsChapter(day), ...(CHAPTERS[subj] || []).filter(c => !c.hidden)],
  })
  state.setChapter(day.id)
  renderer.renderLoading()

  try {
    const steps = await data.loadDay(day)
    state.loadSteps(steps.map(titleStepWithCard))
  } catch {
    state.loadSteps([])
    renderer.renderError(`Failed to load ${day.id}`, () => {
      loadDay(day.id)
    })
    return
  }

  renderSidebar(state)
  loadStep(0)
}

// A day can compose cards from any subject, so look across all of them.
function cardById(id) {
  for (const cards of Object.values(CHAPTERS)) {
    const card = cards.find(c => c.id === id)
    if (card) return card
  }
  return null
}

// A step inside a day reads as part of a card, not as a document: "SEC L1 ·
// The ask" instead of a second "The ask" further down the page.
function titleStepWithCard(step) {
  const card = cardById(step.card)
  if (!card) return step
  return { ...step, title: `${card.name} · ${step.title}` }
}

function loadStep(index) {
  state.setStepIndex(index)
  renderer.renderStep(state)
}

function toggleDone() {
  state.toggleDone(state.stepIndex)
  const btn = document.querySelector('.mark-btn')
  if (btn) {
    const isDone = state.isDone(state.stepIndex)
    btn.classList.toggle('active', isDone)
    btn.innerHTML = isDone ? '&#10003; Done' : 'Mark as Done'
  }
  const items = document.querySelectorAll('.step-item')
  if (items[state.stepIndex]) {
    items[state.stepIndex].classList.toggle('done', state.isDone(state.stepIndex))
    items[state.stepIndex].querySelector('.num').textContent = state.stepIndex + 1
  }
}

// ─── Events ───
renderer.on('tabSwitch', (id) => {
  switchSubject(id)
  updateUrlParams(id, null)
})

renderer.on('chapterChange', (chapterId) => {
  loadChapter(chapterId)
  updateUrlParams(state.subject, chapterId)
})

renderer.on('stepClick', (index) => {
  if (index === state.stepIndex) return
  loadStep(index)
})

renderer.on('noteClick', (index) => {
  openNoteEditor(state.subject, state.chapter, index)
})

renderer.on('toggleAnswer', (index) => {
  renderer.toggleAnswer(index)
})

renderer.on('nav-prev', () => {
  if (state.stepIndex > 0) loadStep(state.stepIndex - 1)
})

renderer.on('nav-next', () => {
  if (state.stepIndex < state.stepCount - 1) loadStep(state.stepIndex + 1)
})

renderer.on('toggle-done', toggleDone)

renderer.on('start-quiz', () => {
  const qs = []
  // Each question carries the card it came from, so the result can be scored
  // per card: that is what turns a quiz into evidence of mastery.
  for (const s of state.steps) for (const q of (s.questions || [])) qs.push({ ...q, card: q.card || s.card })
  if (!qs.length) return
  for (let i = qs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[qs[i], qs[j]] = [qs[j], qs[i]]
  }
  const ch = state.currentChapter
  renderer.renderQuiz(qs, { subject: state.subject, chapter: state.chapter, title: ch ? ch.title : '' })
})

// A finished quiz is evidence. It is written to the card's own record, per
// day, and a card becomes solid only after it has been passed on two
// different days — so the number on the run sheet means something.
renderer.on('quiz-finished', (result) => {
  const today = result.date || new Date().toISOString().slice(0, 10)
  const byCard = new Map()
  for (let i = 0; i < result.questions.length; i++) {
    const card = result.questions[i]?.card
    if (!card) continue
    const entry = byCard.get(card) || { right: 0, total: 0 }
    entry.total++
    if (result.answers[i]) entry.right++
    byCard.set(card, entry)
  }
  for (const [card, entry] of byCard) AppState.recordAttempt(card, entry.right, entry.total, today)
})

renderer.on('quiz-exit', () => {
  loadStep(state.stepIndex)
})

renderer.on('step-rendered', () => {
  renderer.syncStepList(state)
})

renderer.on('search-input', (e) => {
  const query = e.target.value
  updateUrlParams(state.subject, state.chapter, query)

  clearTimeout(renderer._searchTimeout)
  renderer._searchTimeout = setTimeout(async () => {
    if (query.trim()) {
      await renderSearchResults(query, async (subjectId, chapterId, stepIndex) => {
        // A card is not a page of its own: it is part of a day. Opening the
        // day that holds it keeps the session intact, and the step is found
        // inside the composed page rather than inside the bare card.
        const day = DAYS.find(d => d.sources.some(s => s.chapter === chapterId))
        if (day) {
          await loadDay(day.id)
          const steps = state.steps
          // The search index counts steps inside the card; the day composes
          // several cards, so the same step sits at a different index there.
          const inCard = steps.filter(s => s.card === chapterId)
          const target = inCard[stepIndex]
          const idx = target ? steps.indexOf(target) : steps.findIndex(s => s.card === chapterId)
          loadStep(idx >= 0 ? idx : 0)
          updateUrlParams(daySubject(day.id), day.id, query)
          return
        }
        await switchSubject(subjectId, chapterId)
        loadStep(stepIndex)
        updateUrlParams(subjectId, chapterId, query)
      })
    } else {
      if (state.chapter) {
        loadChapter(state.chapter)
      } else {
        switchSubject(state.subject)
      }
      updateUrlParams(state.subject, state.chapter, null)
    }
  }, 300)
})

renderer.on('search-clear', () => {
  clearTimeout(renderer._searchTimeout)
  const searchInput = document.getElementById('search-input')
  if (searchInput) searchInput.value = ''
  updateUrlParams(state.subject, state.chapter, null)
  if (state.chapter) loadChapter(state.chapter)
  else switchSubject(state.subject)
})

renderer.on('keydown', (e) => {
  const key = e.key
  if (key === 'ArrowRight' || key === 'n') {
    if (state.stepIndex < state.stepCount - 1) loadStep(state.stepIndex + 1)
  }
  if (key === 'ArrowLeft' || key === 'p') {
    if (state.stepIndex > 0) loadStep(state.stepIndex - 1)
  }
  if (key === 'd' || key === 'D') toggleDone()
  const n = parseInt(key, 10)
  if (n >= 0 && n < state.stepCount && n <= 9) loadStep(n)
})


renderer.on('sidebar-toggle', () => {
  const sidebar = document.querySelector('.sidebar')
  const backdrop = document.getElementById('sidebar-backdrop')
  sidebar?.classList.toggle('open')
  backdrop?.classList.toggle('open', sidebar?.classList.contains('open'))
})

renderer.on('sidebar-backdrop', () => {
  document.querySelector('.sidebar')?.classList.remove('open')
  document.getElementById('sidebar-backdrop')?.classList.remove('open')
})

// Auto-close sidebar when clicking outside
document.addEventListener('click', (e) => {
  const sidebar = document.querySelector('.sidebar')
  const toggleBtn = document.getElementById('sidebar-toggle')
  const backdrop = document.getElementById('sidebar-backdrop')
  if (sidebar?.classList.contains('open') && 
      !sidebar.contains(e.target) && 
      !toggleBtn?.contains(e.target) &&
      !backdrop?.contains(e.target)) {
    sidebar.classList.remove('open')
    backdrop?.classList.remove('open')
  }
})

// ─── Init ───
const urlParams = getUrlParams()
let initialSubject = DEFAULTS.subject
let initialChapter = null

if (urlParams.chapter && isDayId(urlParams.chapter)) {
  initialSubject = daySubject(urlParams.chapter)
  initialChapter = urlParams.chapter
} else if (urlParams.subject && isValidSubject(urlParams.subject)) {
  initialSubject = urlParams.subject
  if (urlParams.chapter && isValidChapter(initialSubject, urlParams.chapter)) {
    initialChapter = urlParams.chapter
  }
} else if (DEFAULTS.day && isDayId(DEFAULTS.day)) {
  // A bare visit opens today's entry. Starting is the whole barrier, so the
  // landing page is already the work — an explicit ?subject= / ?chapter=
  // still wins, and search results navigate on their own.
  initialSubject = daySubject(DEFAULTS.day)
  initialChapter = DEFAULTS.day
}

initTheme()
initSounds()
initPomodoro()
renderer.init()

// Register service worker for offline study (no-op if unsupported)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  })
}

switchSubject(initialSubject)

if (urlParams.search) {
  setTimeout(() => {
    const input = document.getElementById('search-input')
    if (input) {
      input.value = urlParams.search
      input.dispatchEvent(new Event('input'))
    }
  }, 200)
} else if (initialChapter) {
  setTimeout(() => {
    loadChapter(initialChapter)
    updateUrlParams(initialSubject, initialChapter)
  }, 100)
}

window.addEventListener('popstate', (e) => {
  if (e.state?.subject && e.state?.chapter &&
      isValidSubject(e.state.subject) && isValidChapter(e.state.subject, e.state.chapter)) {
    switchSubject(e.state.subject)
    setTimeout(() => loadChapter(e.state.chapter), 100)
  }
})

// ─── Mobile bottom nav ───
const mobilePrev = document.getElementById('mobile-prev')
const mobileNext = document.getElementById('mobile-next')
const mobileHome = document.getElementById('mobile-home')
const mobileMenu = document.getElementById('mobile-menu')

if (mobilePrev) {
  mobilePrev.addEventListener('click', () => {
    if (state.stepIndex > 0) loadStep(state.stepIndex - 1)
  })
}
if (mobileNext) {
  mobileNext.addEventListener('click', () => {
    if (state.steps && state.stepIndex < state.steps.length - 1) loadStep(state.stepIndex + 1)
  })
}
if (mobileHome) {
  mobileHome.addEventListener('click', () => {
    switchSubject(state.subject)
    updateUrlParams(state.subject, null)
  })
}
if (mobileMenu) {
  mobileMenu.addEventListener('click', () => {
    const sidebar = document.querySelector('.sidebar')
    const backdrop = document.getElementById('sidebar-backdrop')
    sidebar.classList.toggle('open')
    backdrop.classList.toggle('open')
  })
}

// ─── Swipe gestures ───
let touchStartX = 0
let touchStartY = 0
document.addEventListener('touchstart', (e) => {
  touchStartX = e.changedTouches[0].screenX
  touchStartY = e.changedTouches[0].screenY
})
document.addEventListener('touchend', (e) => {
  if (!state.chapter) return
  const dx = e.changedTouches[0].screenX - touchStartX
  const dy = e.changedTouches[0].screenY - touchStartY
  if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx)) return
  if (dx < 0 && state.stepIndex < state.stepCount - 1) loadStep(state.stepIndex + 1)
  if (dx > 0 && state.stepIndex > 0) loadStep(state.stepIndex - 1)
})

// ─── Note editor ───
const noteOverlay = document.getElementById('note-overlay')
const noteText = document.getElementById('note-text')
const noteClose = document.getElementById('note-close')
const noteSave = document.getElementById('note-save')
const noteDelete = document.getElementById('note-delete')
let noteTarget = null

function openNoteEditor(subject, chapter, step) {
  noteTarget = { subject, chapter, step }
  noteText.value = AppState.getNote(subject, chapter, step)
  noteOverlay.classList.add('open')
  noteText.focus()
}

function closeNoteEditor() {
  noteOverlay.classList.remove('open')
  noteTarget = null
}

if (noteClose) noteClose.addEventListener('click', closeNoteEditor)
if (noteOverlay) noteOverlay.addEventListener('click', (e) => {
  if (e.target === noteOverlay) closeNoteEditor()
})
if (noteSave) noteSave.addEventListener('click', () => {
  if (noteTarget) {
    AppState.setNote(noteTarget.subject, noteTarget.chapter, noteTarget.step, noteText.value)
    closeNoteEditor()
  }
})
if (noteDelete) noteDelete.addEventListener('click', () => {
  if (noteTarget) {
    AppState.setNote(noteTarget.subject, noteTarget.chapter, noteTarget.step, '')
    closeNoteEditor()
  }
})
