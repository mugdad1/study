import { AppState } from './state.js'

function esc(str) {
  const div = document.createElement('div')
  div.textContent = str
  return div.innerHTML
}

function chapterLabel(c) {
  if (!c) return '?'
  // Only real textbook chapters get a "ChN" number; everything else keeps its own label.
  if (c.label) return c.label
  return c.id.startsWith('ch') ? `Ch${c.num}` : c.title
}

// Collapse a chapter list into runs of consecutive chapters sharing a `group`.
// Order is preserved, so a subject lays its groups out in config order. Chapters
// with no group land in a group named '' — rendered inline, without a heading.
function groupChapters(chapters) {
  const groups = []
  for (const c of chapters) {
    const group = c.group || ''
    const last = groups[groups.length - 1]
    if (last && last.group === group) last.chapters.push(c)
    else groups.push({ group, chapters: [c] })
  }
  return groups
}

// The day as the sidebar understands it: an entry injected at the front of its
// subject's list under a "Days" group, so the dropdown opens on today while
// every real card stays one pick away.
function dayAsChapter(day) {
  return {
    id: day.id,
    num: 0,
    group: 'Days',
    title: day.title,
    label: day.shortLabel || day.dateLabel || 'Today',
    day,
  }
}

// The entries a tab lists: its days first, then its own cards. A day opens on
// the tab it names, at the front, and that tab's real cards stay listed below
// it. Listing *only* the days hid the tab's own entries (2026-11-28).
function tabEntries(days, cards) {
  const listed = (cards || []).filter(c => !c.hidden)
  const shownDays = (days || []).filter(d => !d.hidden)
  return [...shownDays.map(dayAsChapter), ...listed]
}

// Text for a chapter <option> / chapter-home card. A labelled entry (quiz, lab,
// Ch5&7) speaks for itself; a real textbook chapter gets "ChN — Title"; anything
// else is just its title. Deriving this from chapterLabel() instead would repeat
// the title for ids that don't start with "ch" — the web subject's html-* ones.
function chapterOptionText(c) {
  if (c.label) return c.title
  return c.id.startsWith('ch') && c.num != null ? `Ch${c.num} — ${c.title}` : c.title
}

function _optionHtml(c, selectedId) {
  const sel = c.id === selectedId ? ' selected' : ''
  return `<option value="${c.id}"${sel}>${esc(chapterOptionText(c))}</option>`
}

function _chapterSelectHtml(chapters, selectedId) {
  let html = ''
  for (const g of groupChapters(chapters)) {
    if (g.group) html += `<optgroup label="${esc(g.group)}">`
    for (const c of g.chapters) html += _optionHtml(c, selectedId)
    if (g.group) html += '</optgroup>'
  }
  return html
}

function _buildStepItem(state, index) {
  const s = state.steps[index]
  const isDone = state.isDone(index)
  const classes = [
    'step-item',
    index === state.stepIndex ? 'active' : '',
    isDone ? 'done' : '',
  ].filter(Boolean).join(' ')

  const hasNote = AppState.hasNote(state.subject, state.chapter, index)
    ? '<span class="note-icon has-note" title="Has note">📝</span>'
    : ''

  return (
    `<div class="${classes}" data-index="${index}">` +
      `<span class="num">${index + 1}</span>` +
      `<span class="title">${esc(s.title)}</span>` +
      hasNote +
    '</div>'
  )
}

function renderSidebar(state) {
  const ch = state.currentChapter
  if (!ch) return

  document.getElementById('sidebar-title').textContent = ch.title
  _updateSubtitle(state)

  let html = '<div class="chapter-select-wrap">'
  html += '<select id="chapter-select" class="chapter-select">'
  html += _chapterSelectHtml(state.chapters, state.chapter)
  html += '</select></div>'

  html += '<div class="step-list" id="step-list">'
  for (let i = 0; i < state.steps.length; i++) {
    html += _buildStepItem(state, i)
  }
  html += '</div>'

  document.getElementById('step-list-wrap').innerHTML = html
}

function _updateSubtitle(state) {
  const ch = state.currentChapter
  const sub = document.getElementById('sidebar-subtitle')
  if (!ch || !sub) return
  sub.textContent = `${state.title} — ${chapterLabel(ch)} · ${state.stepCount} steps`
}

export { renderSidebar, chapterLabel, chapterOptionText, groupChapters, _chapterSelectHtml, dayAsChapter, tabEntries }
