import { SUBJECTS, CHAPTERS } from './config.js'
import { DataService } from './data.js'

const _chapterCache = new Map()

// Monotonic id of the most recent searchChapters() call, used to drop stale
// in-flight sweeps.
let _searchGeneration = 0
let _dataService = new DataService()

// Test seam. searchChapters() reads chapters through DataService, which is
// constructed at import time; tests swap in a stub to drive load timing
// without touching the filesystem.
export function _setDataService(service) {
  _dataService = service
}

/**
 * Test seam, continued. Drops the memoised chapters and invalidates any
 * in-flight sweep, so each test starts from a cold cache instead of inheriting
 * whatever the previous one happened to load.
 */
export function _resetSearchCache() {
  _chapterCache.clear()
  _searchGeneration++
}

function _esc(str) {
  const div = document.createElement('div')
  div.textContent = str
  return div.innerHTML
}

function _escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function _stripHtml(html) {
  const tmp = document.createElement('div')
  tmp.innerHTML = html
  return tmp.textContent || ''
}

function _makeSnippet(text, query, contextLen = 80) {
  const qLower = query.toLowerCase()
  const idx = text.toLowerCase().indexOf(qLower)
  if (idx === -1) return _esc(text.slice(0, contextLen))

  const start = Math.max(0, idx - Math.floor(contextLen / 2))
  const end = Math.min(text.length, idx + qLower.length + Math.floor(contextLen / 2))

  let snippet = ''
  if (start > 0) snippet += '…'
  snippet += text.slice(start, end)
  if (end < text.length) snippet += '…'

  snippet = _esc(snippet)

  const re = new RegExp(`(${_escapeRegex(query)})`, 'gi')
  snippet = snippet.replace(re, '<mark>$1</mark>')

  return snippet
}

function _highlightText(text, query) {
  const escaped = _esc(text)
  const re = new RegExp(`(${_escapeRegex(query)})`, 'gi')
  return escaped.replace(re, '<mark>$1</mark>')
}

async function _loadChapter(subjectId, chapterId) {
  const key = `${subjectId}/${chapterId}`
  if (_chapterCache.has(key)) return _chapterCache.get(key)

  try {
    const steps = await _dataService.loadChapter(subjectId, chapterId)
    _chapterCache.set(key, steps)
    return steps
  } catch {
    _chapterCache.set(key, [])
    return []
  }
}

function _searchSteps(steps, query) {
  const queryLower = query.toLowerCase()
  const results = []
  const seen = new Set()

  for (let stepIndex = 0; stepIndex < steps.length; stepIndex++) {
    const step = steps[stepIndex]

    const match = { matchTypes: [], snippets: [] }

    // Search title
    if (step.title.toLowerCase().includes(queryLower)) {
      match.matchTypes.push('title')
      match.snippets.push(_highlightText(step.title, query))
    }

    // Search content
    for (const block of step.content) {
      const text = _stripHtml(block)
      if (text.toLowerCase().includes(queryLower)) {
        match.matchTypes.push('content')
        match.snippets.push(_makeSnippet(text, query))
        break
      }
    }

    // Search questions
    if (step.questions) {
      for (const q of step.questions) {
        const qText = q.q
        const answerText = typeof q.answer === 'string' ? q.answer : ''
        if (qText.toLowerCase().includes(queryLower) || answerText.toLowerCase().includes(queryLower)) {
          match.matchTypes.push('question')
          const combined = qText + (answerText ? ' — ' + answerText : '')
          match.snippets.push(_makeSnippet(combined, query))
          break
        }
      }
    }

    if (match.matchTypes.length === 0) continue

    const key = `${stepIndex}`
    if (seen.has(key)) continue
    seen.add(key)

    match.matchType = match.matchTypes.join(',')
    match.snippet = match.snippets[0]
    match.stepIndex = stepIndex
    match.stepTitle = step.title

    if (match.matchTypes.includes('title')) match._rank = 0
    else if (match.matchTypes.includes('content')) match._rank = 1
    else match._rank = 2

    results.push(match)
  }

  results.sort((a, b) => a._rank - b._rank || a.stepIndex - b.stepIndex)
  return results
}

export async function searchChapters(query, onProgress = null) {
  if (!query.trim()) return []

  // Every call supersedes the previous one. A slow sweep that finishes after a
  // newer query has started must not write its results over the top.
  const generation = ++_searchGeneration
  const queryTrimmed = query.trim()
  const allResults = []

  const targets = []
  for (const subject of SUBJECTS) {
    for (const chapter of CHAPTERS[subject.id] || []) {
      targets.push({ subject, chapter })
    }
  }
  const total = targets.length

  // Load every chapter at once instead of one after another. _loadChapter
  // memoises, so repeat searches are instant either way — the difference is
  // only felt on a cold cache, where this used to take 48 serial round-trips.
  let done = 0
  const settled = await Promise.all(
    targets.map(({ subject, chapter }) =>
      _loadChapter(subject.id, chapter.id).then(steps => {
        done++
        if (onProgress) onProgress(subject.id, chapter.id, done, total)
        return { subject, chapter, steps }
      })
    )
  )

  // Superseded while loading. null, not [], so callers can tell "no matches"
  // apart from "your query was replaced" and leave the newer render alone.
  if (generation !== _searchGeneration) return null

  for (const { subject, chapter, steps } of settled) {
    if (steps.length === 0) continue

    const results = _searchSteps(steps, queryTrimmed)
    for (const r of results) {
      r.subject = subject.id
      r.chapter = chapter.id
      r.subjectLabel = subject.label
      r.chapterNum = chapter.num
      r.chapterTitle = chapter.title
      allResults.push(r)
    }
  }

  return allResults
}

export async function renderSearchResults(query, onResultClick) {
  const area = document.getElementById('content-area')
  if (!area) return

  area.innerHTML = `
    <div class="content-header">
      <h1>Search Results</h1>
      <div class="subtitle">Searching for "${_esc(query)}"…</div>
    </div>
    <div class="search-loading" id="search-loading-msg"><p>Searching across all chapters…</p></div>
  `

  const loadingMsg = document.getElementById('search-loading-msg')
  const results = await searchChapters(query, (subject, chapter, done, total) => {
    if (loadingMsg) {
      loadingMsg.innerHTML = `<p>Searching <b>${_esc(subject)}/${_esc(chapter)}</b> (${done}/${total})…</p>`
    }
  })

  // null means a newer search replaced this one — leave the newer render alone
  // instead of overwriting it with "no results".
  if (results === null) return

  if (results.length === 0) {
    area.innerHTML = `
      <div class="content-header">
        <h1>Search Results</h1>
        <div class="subtitle">No results for "${_esc(query)}"</div>
      </div>
      <div class="search-empty"><p>Try a different search term</p></div>
    `
    return
  }

  const groups = {}
  for (const r of results) {
    const key = `${r.subject}/${r.chapter}`
    if (!groups[key]) {
      groups[key] = {
        subjectLabel: r.subjectLabel, chapterTitle: r.chapterTitle,
        chapterNum: r.chapterNum, subject: r.subject, chapter: r.chapter, items: [],
      }
    }
    groups[key].items.push(r)
  }

  let html = `
    <div class="content-header">
      <h1>Search Results</h1>
      <div class="subtitle">${results.length} results for "${_esc(query)}"</div>
    </div>
    <div class="search-results">
  `

  for (const key of Object.keys(groups)) {
    const group = groups[key]
    html += `<div class="search-subject"><h2>${_esc(group.subjectLabel)} — Ch${group.chapterNum}: ${_esc(group.chapterTitle)}</h2><div class="search-chapters">`

    for (const item of group.items) {
      const matchLabel = item.matchType.replace(/,/g, ', ')
      html += `
        <div class="search-chapter-item" data-subject="${item.subject}" data-chapter="${item.chapter}" data-step="${item.stepIndex}">
          <h3>Step ${item.stepIndex + 1}: ${_esc(item.stepTitle)}</h3>
          <div class="search-match-type">${_esc(matchLabel)}</div>
          <div class="search-snippet">${item.snippet}</div>
        </div>
      `
    }

    html += '</div></div>'
  }

  html += '</div>'
  area.innerHTML = html

  area.querySelectorAll('.search-chapter-item').forEach(el => {
    el.addEventListener('click', () => {
      onResultClick(el.dataset.subject, el.dataset.chapter, parseInt(el.dataset.step, 10))
    })
  })
}
