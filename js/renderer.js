import { chapterLabel } from './sidebar.js'
import { mountWidgets } from './widgets.js'

class Renderer {
  constructor() {
    this._callbacks = {}
    this._glossary = {}
    this._svgCache = new Map()
    this._searchTimeout = null
    // What was picked, and whether it was right — per step, so stepping back
    // and forth does not wipe the answers.
    this._qaChoices = new Map()
    this._qaResults = new Map()
  }

  on(event, fn) {
    this._callbacks[event] = fn
  }

  setGlossary(g) {
    // Normalize: lowercase keys for case-insensitive lookup, drop _meta keys
    this._glossary = Object.fromEntries(
      Object.entries(g || {})
        .filter(([k]) => !k.startsWith('_'))
        .map(([k, v]) => [k.toLowerCase(), v])
    )
  }

  init() {
    this._bindTabs()
    this._bindSidebar()
    this._bindSidebarToggle()
    this._bindSearch()
    this._bindContent()
    this._bindKeyboard()
    this._bindGlossaryToggle()
  }

  _esc(str) {
    const div = document.createElement('div')
    div.textContent = str
    return div.innerHTML
  }

  /** Option text is written as plain text, but the cards put code in
   *  backticks — escape it first, then honour them, so `placeholder`
   *  prints as code instead of as literal `<code>` brackets. */
  _optText(str) {
    return this._esc(str).replace(/`([^`]+)`/g, '<code>$1</code>')
  }

  _bindTabs() {
    const el = document.getElementById('tabs')
    if (!el) return
    el.addEventListener('click', (e) => {
      const tab = e.target.closest('.tab')
      if (!tab || tab.classList.contains('disabled')) return
      this._callbacks.tabSwitch?.(tab.dataset.subject)
    })
  }

  _bindSidebar() {
    const wrap = document.getElementById('step-list-wrap')
    if (!wrap) return
    wrap.addEventListener('click', (e) => {
      const noteIcon = e.target.closest('.note-icon')
      if (noteIcon) {
        e.stopPropagation()
        const item = noteIcon.closest('.step-item')
        if (item) this._callbacks.noteClick?.(parseInt(item.dataset.index, 10))
        return
      }
      const item = e.target.closest('.step-item')
      if (item) {
        this._callbacks.stepClick?.(parseInt(item.dataset.index, 10))
      }
    })
    wrap.addEventListener('change', (e) => {
      if (e.target.id === 'chapter-select') {
        this._callbacks.chapterChange?.(e.target.value)
      }
    })
  }

  _bindSidebarToggle() {
    const toggleBtn = document.getElementById('sidebar-toggle')
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        this._callbacks['sidebar-toggle']?.()
      })
    }
    const backdrop = document.getElementById('sidebar-backdrop')
    if (backdrop) {
      backdrop.addEventListener('click', () => {
        this._callbacks['sidebar-backdrop']?.()
      })
    }
  }

  _bindSearch() {
    const searchInput = document.getElementById('search-input')
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this._callbacks['search-input']?.(e)
      })
      searchInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') e.preventDefault()
      })
    }

    const searchClear = document.getElementById('search-clear')
    if (searchClear) {
      searchClear.addEventListener('click', () => {
        this._callbacks['search-clear']?.()
      })
    }
  }

  _bindContent() {
    const area = document.getElementById('content-area')
    if (!area) return
    area.addEventListener('click', (e) => {
      const copyBtn = e.target.closest('.copy-btn')
      if (copyBtn) {
        const pre = copyBtn.closest('pre')
        if (!pre) return
        navigator.clipboard.writeText(pre.textContent).catch(() => {})
        copyBtn.textContent = 'Copied!'
        setTimeout(() => { copyBtn.textContent = 'Copy' }, 2000)
        return
      }

      const gloss = e.target.closest('.gloss')
      if (gloss) {
        const wasShown = gloss.classList.contains('show')
        area.querySelectorAll('.gloss.show').forEach(g => g.classList.remove('show'))
        if (!wasShown) gloss.classList.add('show')
        e.stopPropagation()
        return
      }

      area.querySelectorAll('.gloss.show').forEach(g => g.classList.remove('show'))

      const opt = e.target.closest('[data-qa-opt]')
      if (opt) {
        const q = opt.closest('.question')
        if (q) this._qaPick(parseInt(q.dataset.qi, 10), parseInt(opt.dataset.qaOpt, 10))
        return
      }

      const q = e.target.closest('.question')
      if (q) {
        this._callbacks.toggleAnswer?.(parseInt(q.dataset.qi, 10))
        return
      }

      const btn = e.target.closest('[data-action]')
      if (!btn) {
        const quizBtn = e.target.closest('[data-quiz]')
        if (quizBtn) this._onQuizAction(quizBtn.dataset.quiz)
        return
      }
      this._callbacks[btn.dataset.action]?.()
    })
  }

  _onQuizAction(action) {
    const quiz = this._quiz
    if (!quiz) return
    if (action === 'reveal') {
      quiz.revealed = true
      this._renderQuizCard()
    } else if (action === 'continue') {
      // End-of-chunk pause dismissed: back to the questions, same idx.
      quiz.atChunk = false
      this._renderQuizCard()
    } else if (action === 'got') {
      this._quizAnswer(true)
    } else if (action === 'missed') {
      this._quizAnswer(false)
    } else if (action === 'restart') {
      const { meta } = this._quiz
      if (meta.reviewMissed) {
        const missed = this._missedLoad()
        if (missed.length) { this.renderQuiz(missed, meta); return }
      }
      this.renderQuiz(this._quiz.qs, meta)
    } else if (action === 'rmissed') {
      const missed = this._missedLoad()
      if (!missed.length) return
      const { meta } = this._quiz
      this.renderQuiz(missed, {
        ...meta,
        reviewMissed: true,
        title: `${this._esc(meta.title || 'Chapter')} — Review missed`,
      })
    } else if (action === 'exit') {
      this._quiz = null
      this._callbacks['quiz-exit']?.()
    }
  }

  _bindGlossaryToggle() {
    const btn = document.getElementById('glossary-toggle')
    if (!btn) return
    btn.addEventListener('click', () => {
      this._callbacks['glossary-toggle']?.()
    })
  }

  _bindKeyboard() {
    document.addEventListener('keydown', (e) => {
      this._callbacks.keydown?.(e)
    })
  }

  renderTabs(activeId, subjects) {
    const html = subjects.map((s) => {
      const classes = [
        'tab', activeId === s.id ? 'active' : '', s.disabled ? 'disabled' : '',
      ].filter(Boolean).join(' ')
      return `<div class="${classes}" data-subject="${s.id}">${s.label}</div>`
    }).join('')
    document.getElementById('tab-list').innerHTML = html
  }

  renderStep(state) {
    const step = state.currentStep
    if (!step) return
    this._state = state
    this._qaChapter = state.chapter
    this._qaStep = state.stepIndex
    const ch = state.currentChapter
    const chLabel = chapterLabel(ch)
    let subTitle = ch ? (ch.label ? this._esc(ch.title) : `${chLabel} · ${this._esc(ch.title)}`) : ''
    // The tally of what was answered on this page. It moves as you
    // work, which is the point: the page is not a document being read.
    const prefix = `${this._qaChapter || ''}|${this._qaStep || ''}|`
    let answered = 0
    let right = 0
    for (const [k, v] of this._qaChoices) {
      if (!k.startsWith(prefix)) continue
      answered++
      if (this._qaResults.get(k)) right++
    }
    if (answered) subTitle += ` · <span class="qa-tally">${answered} answered · ${right} right</span>`

    let html =
      '<div class="content-header">' +
        `<h1>Step ${state.stepIndex + 1} — ${this._esc(step.title)}</h1>` +
        `<div class="subtitle">${subTitle} · ${this._esc(state.title)}</div>` +
      '</div>'

    if (ch && ch.day && state.stepIndex === 0) {
      html += this._buildDayBanner(ch.day, state)
    }

    if (step.content?.length) {
      for (const block of step.content) html += block
    }

    if (step.questions?.length) {
      html += '<div class="section">'
      html +=
        '<div class="section-title s-questions">' +
          '<span class="icon">❓</span> Questions' +
          '<span class="hint">(click to reveal)</span>' +
        '</div>'
      for (let qi = 0; qi < step.questions.length; qi++) {
        html += this.buildQuestion(step.questions[qi], qi)
      }
      html += '</div>'
    }

    html += this._buildNavButtons(state)

    const area = document.getElementById('content-area')
    area.innerHTML = html

    this.postRender(area)
    this._callbacks['step-rendered']?.()
  }

  postRender(area) {
    if (window.renderMathInElement) {
      try {
        window.renderMathInElement(area, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '$', right: '$', display: false },
          ],
          throwOnError: false,
        })
      } catch { /* non-fatal */ }
    }

    if (window.hljs) hljs.highlightAll()

    for (const pre of area.querySelectorAll('pre')) {
      const btn = document.createElement('button')
      btn.className = 'copy-btn'
      btn.textContent = 'Copy'
      pre.appendChild(btn)
    }

    this._inlineSVGs()
    this._applyGlossary(area)
    mountWidgets(area)
  }

  async _inlineSVGs() {
    const containers = document.querySelectorAll('.svg-inline')
    for (const container of containers) {
      const src = container.dataset.src
      if (!src) continue
      try {
        const loc = window.location.href
        const base = loc.startsWith('file://') ? loc.substring(0, loc.lastIndexOf('/') + 1) : ''
        const svgUrl = base + src + '?v=2'
        let svgContent = this._svgCache.get(svgUrl)
        if (svgContent === undefined) {
          const res = await fetch(svgUrl)
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          svgContent = await res.text()
          this._svgCache.set(svgUrl, svgContent)
        }
        container.innerHTML = svgContent
      } catch {
        container.innerHTML = ''
      }
    }
  }

  _applyGlossary(area) {
    const terms = Object.keys(this._glossary)
    if (!terms.length) return
    terms.sort((a, b) => b.length - a.length)
    const escaped = terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    const pattern = new RegExp(
      `(?<![A-Za-z0-9_])(${escaped.join('|')})(?![A-Za-z0-9_])`,
      'gi'
    )
    const SKIP = 'CODE, PRE, A, SCRIPT, STYLE, .gloss, KBD, BUTTON'

    const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT, null)
    const toProcess = []
    let node
    while ((node = walker.nextNode())) {
      if (node.parentElement && node.parentElement.closest(SKIP)) continue
      if (!pattern.test(node.nodeValue)) { pattern.lastIndex = 0; continue }
      pattern.lastIndex = 0
      toProcess.push(node)
    }
    for (const n of toProcess) {
      const text = n.nodeValue
      const frag = document.createDocumentFragment()
      let last = 0
      let m
      pattern.lastIndex = 0
      while ((m = pattern.exec(text)) !== null) {
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)))
        const ar = this._glossary[m[1].toLowerCase()]
        const span = document.createElement('span')
        span.className = 'gloss'
        span.setAttribute('data-ar', ar)
        span.setAttribute('tabindex', '0')
        span.textContent = m[1]
        frag.appendChild(span)
        last = m.index + m[1].length
      }
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)))
      n.parentNode.replaceChild(frag, n)
    }
  }

  // A question in the page is a thing you answer, not a thing you read.
  // Picking an option marks it and shows the material straight away — the
  // explanation arrives exactly when it is needed, which is the whole reason
  // the questions come before the prose.
  buildQuestion(q, qi) {
    const key = this._qaKey(qi)
    const chosen = this._qaChoices.get(key)
    let html = '<div class="qa-pair">'
    html += `<div class="card question" data-qi="${qi}" data-qa-key="${this._esc(key)}" data-ans="${(typeof q.answer === 'number' && q.answer >= 0) ? q.answer : -1}">`
    html += `<div class="tag">Q${qi + 1}</div>`
    html += `<p>${q.q}</p>`
    if (q.options?.length) {
      html += '<ul class="qa-options">'
      for (let oi = 0; oi < q.options.length; oi++) {
        const letter = String.fromCharCode(97 + oi)
        let cls = 'qa-option'
        if (chosen !== undefined) {
          if (oi === chosen) cls += chosen === q.answer ? ' picked-right' : ' picked-wrong'
          else if (oi === q.answer) cls += ' was-right'
        }
        html += `<li class="${cls}" data-qa-opt="${oi}">${letter}) ${q.options[oi]}</li>`
      }
      html += '</ul>'
    }
    html += '</div>'

    html += `<div class="card answer" id="answer-${qi}">`
    html += '<div class="tag">Answer</div>'
    if (chosen !== undefined && typeof q.answer === 'number' && q.options?.length) {
      const letter = String.fromCharCode(97 + q.answer)
      html += chosen === q.answer
        ? '<p class="qa-verdict right">Right.</p>'
        : `<p class="qa-verdict wrong">Not this one — it is ${letter}) ${this._optText(q.options[q.answer])}.</p>`
      if (q.explanation) html += `<p class="qa-explanation">${q.explanation}</p>`
    } else if (typeof q.answer === 'number' && q.answer >= 0 && q.options?.length) {
      const letter = String.fromCharCode(97 + q.answer)
      html += `<p class="correct-indicator">Correct: ${letter}) ${this._optText(q.options[q.answer])}</p>`
      if (q.explanation) html += `<p class="qa-explanation">${q.explanation}</p>`
    } else if (typeof q.answer === 'number') {
      // A negative index means the question was never gradable. Say so
      // plainly — a bare "-1" on the page reads as a broken app.
      html += '<p class="dim">No answer recorded for this question.</p>'
    } else if (q.answer) {
      html += `<p>${q.answer}</p>`
    }
    html += '</div></div>'
    return html
  }

  // Opening card for a study day: what today is, why it was picked, and how
  // much is inside. Rendered on step 1 only — saying it every step would put
  // the preamble in front of the material instead of behind it.
  _buildDayBanner(day, state) {
    // A sliced day lists one source per step range, so the number of *cards*
    // is the number of distinct chapters, not the number of sources.
    const n = new Set(day.sources.map(s => s.chapter)).size
    const steps = state.stepCount
    const qs = (state.steps || []).reduce((t, s) => t + (s.questions?.length || 0), 0)
    return (
      '<aside class="note-tip">' +
        `<p><b>${this._esc(day.dateLabel)}</b> — ${this._esc(day.why)}</p>` +
        `<p>Inside today: ${n} card${n === 1 ? '' : 's'}, ${steps} steps, ${qs} questions. ` +
        'Take the run sheet in order, then the 🎯 Quiz — the quiz is what scores the card, ' +
        'and the card is what moves the marks.</p>' +
      '</aside>'
    )
  }

  _qaKey(qi) {
    return `${this._qaChapter || ''}|${this._qaStep || ''}|${qi}`
  }

  // Pick an option: the verdict and the material appear at once, and the
  // choice is remembered so the page does not forget it on the next step.
  _qaPick(qi, optionIndex) {
    const key = this._qaKey(qi)
    if (this._qaChoices.has(key)) return
    const step = this._state && this._state.currentStep
    const q = step && step.questions ? step.questions[qi] : null
    if (!q || !q.options?.length) return
    this._qaChoices.set(key, optionIndex)
    this._qaResults.set(key, optionIndex === q.answer)
    this._qaRefresh(qi, q)
  }

  // The question in place, plus the tally in the header.
  _qaRefresh(qi, q) {
    if (typeof document === 'undefined' || !document.querySelector) return
    const key = this._qaKey(qi)
    const el = document.querySelector('.question[data-qa-key="' + key + '"]')
    if (!el) return
    const pair = el.closest('.qa-pair')
    if (pair) pair.outerHTML = this.buildQuestion(q, qi)
    const prefix = `${this._qaChapter || ''}|${this._qaStep || ''}|`
    let answered = 0
    let right = 0
    for (const [k, v] of this._qaChoices) {
      if (!k.startsWith(prefix)) continue
      answered++
      if (this._qaResults.get(k)) right++
    }
    const tally = document.querySelector('.qa-tally')
    if (tally) tally.textContent = `${answered} answered · ${right} right`
  }

  _buildNavButtons(state) {
    const idx = state.stepIndex
    const max = state.stepCount - 1
    const prevDisabled = idx <= 0
    const nextDisabled = idx >= max
    const isDone = state.isDone(idx)

    const quizCount = (state.steps || []).reduce((n, s) => n + (s.questions?.length || 0), 0)

    return (
      '<div class="nav-buttons">' +
        `<button class="btn${prevDisabled ? '' : ' btn-primary'}" data-action="nav-prev"${prevDisabled ? ' disabled' : ''}>&larr; Prev</button>` +
        `<button class="btn${nextDisabled ? '' : ' btn-primary'}" data-action="nav-next"${nextDisabled ? ' disabled' : ''}>Next &rarr;</button>` +
        '<span class="spacer"></span>' +
        (quizCount
          ? `<button class="btn" data-action="start-quiz">🎯 Quiz (${quizCount})</button>`
          : '') +
        `<button class="btn btn-success mark-btn${isDone ? ' active' : ''}" data-action="toggle-done">${isDone ? '&#10003; Done' : 'Mark as Done'}</button>` +
      '</div>'
    )
  }

  syncStepList(state) {
    const items = document.querySelectorAll('.step-item')
    if (!items.length) return
    for (let i = 0; i < items.length; i++) {
      items[i].classList.toggle('active', i === state.stepIndex)
    }
  }

  toggleAnswer(index) {
    const el = document.getElementById(`answer-${index}`)
    const show = el ? el.classList.toggle('show') : false
    const qcard = document.querySelector(`.question[data-qi="${index}"]`)
    const ans = qcard ? parseInt(qcard.dataset.ans, 10) : NaN
    if (!qcard || Number.isNaN(ans) || ans < 0) return
    const opt = qcard.querySelectorAll('.qa-option')[ans]
    if (opt) opt.classList.toggle('qa-correct', show)
  }

  /* ─── Quiz mode ─── */

  // Questions per screen-run before a pause. Five is the number the
  // three-model review settled on: a do-question costs 60–90 seconds, so a
  // chunk is one coffee-sip of work and the whole run is finishable standing
  // up. Bigger than this and it becomes the wall the old quiz was.
  static CHUNK = 5

  static quizGrade(answers) {
    const got = answers.filter(Boolean).length
    const total = answers.length
    return { got, total, pct: total ? Math.round((got / total) * 100) : 0 }
  }

  _quizBestKey() {
    const m = this._quiz?.meta || {}
    return `quiz-best-${m.subject || ''}-${m.chapter || ''}`
  }

  _quizGetBest() {
    try {
      return parseInt(localStorage.getItem(this._quizBestKey()), 10) || 0
    } catch { return 0 }
  }

  _quizSetBest(pct) {
    try {
      if (pct > this._quizGetBest()) localStorage.setItem(this._quizBestKey(), String(pct))
    } catch { /* private mode */ }
  }

  _missedKey() {
    const m = this._quiz?.meta || {}
    return `quiz-missed-${m.subject || ''}-${m.chapter || ''}`
  }

  _missedLoad() {
    try {
      const raw = localStorage.getItem(this._missedKey())
      const list = raw ? JSON.parse(raw) : []
      return Array.isArray(list) ? list : []
    } catch { return [] }
  }

  _missedSave(list) {
    try { localStorage.setItem(this._missedKey(), JSON.stringify(list)) } catch { /* private mode */ }
  }

  _qid(q) {
    return String(q?.q || '').trim()
  }

  _missedAdd(q) {
    const id = this._qid(q)
    if (!id) return
    const list = this._missedLoad()
    if (!list.some(x => this._qid(x) === id)) list.push(q)
    this._missedSave(list)
  }

  _missedRemove(q) {
    const id = this._qid(q)
    if (!id) return
    this._missedSave(this._missedLoad().filter(x => this._qid(x) !== id))
  }

  renderQuiz(questions, meta = {}) {
    // A quiz used to dump every question of the card into one randomized run
    // — 38 questions, one screen, one verdict at the end. That is the wall
    // the three-model review called out: nobody starts a 50-minute quiz at
    // 11pm. The run now walks in chunks of Renderer.CHUNK, and only the last
    // chunk earns a score screen.
    this._quiz = { qs: questions, idx: 0, score: 0, revealed: false, atChunk: false, meta }
    this._renderQuizCard()
  }

  _renderQuizCard() {
    const area = document.getElementById('content-area')
    if (!area || !this._quiz) return
    const { qs, idx, score, atChunk } = this._quiz
    const total = qs.length
    const best = this._quizGetBest()
    const prog = total ? Math.round((idx / total) * 100) : 0

    let html =
      '<div class="content-header">' +
        `<h1>🎯 Quiz — ${this._esc(this._quiz.meta.title || 'Chapter')}</h1>` +
        `<div class="subtitle">Q ${Math.min(idx + 1, total)}/${total} · Score ${score} · Best ${best}%</div>` +
      '</div>' +
      `<div class="quiz-progress"><div class="quiz-progress-fill" style="width:${prog}%"></div></div>`

    if (idx >= total) {
      const { pct } = Renderer.quizGrade(this._quiz.answers)
      this._quizSetBest(pct)
      // The result is evidence, not a score to brag about: it is written to
      // the card's own record, per day, and a card is only "solid" after it
      // has been passed on two different days.
      this._callbacks['quiz-finished']?.({
        answers: this._quiz.answers || [],
        questions: qs,
        score,
        total,
        pct,
        meta: this._quiz.meta,
      })
      const missed = this._missedLoad().length
      // No score-shaming. You are studying, not being graded (R27), and the
      // old "<70% → Hit the chapters again" was the same exam register the
      // cards just dropped. A miss is information, not a verdict.
      const msg = pct === 100 ? 'Every one. Nice. 🏆' : pct >= 70 ? 'Solid. The misses are the map. 💪' : 'Start here — these are the ones to keep. 📚'
      html +=
        '<div class="card quiz-final">' +
          `<div class="quiz-score">${score}/${total} (${pct}%)</div>` +
          `<p>${msg}</p>` +
          '<div class="quiz-actions">' +
            `<button class="btn btn-primary" data-quiz="restart">↻ ${this._quiz.meta.reviewMissed ? 'Retry missed' : 'Retry'}</button>` +
            (missed > 0 ? `<button class="btn btn-warn" data-quiz="rmissed">🔁 Review missed (${missed})</button>` : '') +
            '<button class="btn" data-quiz="exit">← Back to chapter</button>' +
          '</div></div>'
    } else if (atChunk) {
      // End of a chunk: a pause, not a verdict. No percentage, no grade —
      // just proof that a block is behind you and one button to the next.
      const done = idx
      const left = total - idx
      const got = (this._quiz.answers || []).filter(Boolean).length
      html +=
        '<div class="card quiz-final">' +
          `<div class="quiz-score">${done} down · ${left} to go</div>` +
          `<p>${got} of ${done} so far. Next block of ${Math.min(Renderer.CHUNK, left)}. 🧩</p>` +
          '<div class="quiz-actions">' +
            '<button class="btn btn-primary" data-quiz="continue">Continue →</button>' +
            '<button class="btn" data-quiz="exit">← Exit</button>' +
          '</div></div>'
    } else {
      html += this.buildQuizCard(qs[idx], idx, total)
    }

    area.innerHTML = html
    this.postRender(area)
  }

  buildQuizCard(q, idx, total) {
    let html = '<div class="card question quiz-q">'
    html += `<div class="tag">Q${idx + 1}/${total}</div>`
    html += `<p>${q.q}</p>`
    if (q.options?.length) {
      html += '<ul class="qa-options">'
      for (let oi = 0; oi < q.options.length; oi++) {
        const letter = String.fromCharCode(97 + oi)
        html += `<li class="qa-option" data-quiz-opt="${oi}">${letter}) ${q.options[oi]}</li>`
      }
      html += '</ul>'
    }
    html += '</div>'

    const revealed = this._quiz?.revealed
    html += '<div class="card answer show quiz-a">'
    html += '<div class="tag">Answer</div>'
    if (!revealed) {
      html += '<p class="dim">Think first, then reveal 👇</p>'
    } else if (typeof q.answer === 'number' && q.answer >= 0 && q.options?.length) {
      const letter = String.fromCharCode(97 + q.answer)
      html += `<p class="correct-indicator">Correct: ${letter}) ${this._optText(q.options[q.answer])}</p>`
      if (q.explanation) html += `<p class="qa-explanation">${q.explanation}</p>`
    } else if (q.answer || q.answer === '') {
      html += `<p>${q.answer || '(open answer — compare with the chapter)'}</p>`
    }
    html += '</div>'

    html += '<div class="quiz-actions">'
    if (!revealed) {
      html += '<button class="btn btn-primary" data-quiz="reveal">👁 Reveal</button>'
    } else {
      html += '<button class="btn btn-success" data-quiz="got">✓ Got it</button>'
      html += '<button class="btn btn-danger" data-quiz="missed">✗ Missed</button>'
    }
    html += '<button class="btn" data-quiz="exit">← Exit</button>'
    html += '</div>'
    return html
  }

  _quizAnswer(ok) {
    const quiz = this._quiz
    if (!quiz || quiz.idx >= quiz.qs.length) return
    const q = quiz.qs[quiz.idx]
    quiz.answers = quiz.answers || []
    quiz.answers.push(!!ok)
    if (ok) {
      quiz.score++
      this._missedRemove(q)
    } else {
      this._missedAdd(q)
    }
    quiz.idx++
    quiz.revealed = false
    // Landing exactly on a chunk boundary earns a pause — but only while
    // questions remain, or the score screen would be skipped.
    quiz.atChunk = quiz.idx % Renderer.CHUNK === 0 && quiz.idx < quiz.qs.length
    this._renderQuizCard()
  }

  renderLoading() {
    const area = document.getElementById('content-area')
    area.innerHTML = '<div class="content-header"><h1>Loading...</h1></div>'
  }

  renderError(msg, retryCallback = null) {
    const area = document.getElementById('content-area')
    const retryHtml = retryCallback
      ? '<button class="btn btn-primary" data-action="retry" style="margin-top: 12px;">↻ Retry</button>'
      : ''
    area.innerHTML =
      '<div class="content-header">' +
        '<h1>Failed to load</h1>' +
        `<p style="color: var(--red); margin-top: 8px;">${this._esc(msg)}</p>` +
        retryHtml +
      '</div>'
    if (retryCallback) {
      const btn = area.querySelector('[data-action="retry"]')
      if (btn) btn.addEventListener('click', retryCallback)
    }
  }

  _trapFocus(modal) {
    const focusable = modal.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    )
    const first = /** @type {HTMLElement} */ (focusable[0])
    const last = /** @type {HTMLElement} */ (focusable[focusable.length - 1])

    function onKey(e) {
      if (e.key !== 'Tab') return
      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault()
          last.focus()
        }
      } else {
        if (document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    modal.addEventListener('keydown', onKey)
    setTimeout(() => first?.focus(), 50)
    return onKey
  }

  renderGlossaryModal(glossary) {
    const terms = Object.entries(glossary).sort((a, b) => a[0].localeCompare(b[0]))
    let existing = document.getElementById('glossary-modal')
    if (existing) existing.remove()

    const modal = document.createElement('div')
    modal.id = 'glossary-modal'
    modal.className = 'modal-backdrop'
    modal.innerHTML = `
      <div class="modal glossary-modal" role="dialog" aria-label="Glossary">
        <div class="modal-header">
          <h2>Glossary <small>· ${terms.length} terms</small></h2>
          <button class="modal-close" aria-label="Close">&times;</button>
        </div>
        <input id="glossary-search" type="search" placeholder="Search terms…" autofocus>
        <div class="glossary-list" id="glossary-list">
          ${terms.map(([en, ar]) =>
            `<div class="glossary-row" data-en="${this._esc(en.toLowerCase())}" data-ar="${this._esc(ar)}">
               <span class="glossary-en">${this._esc(en)}</span>
               <span class="glossary-ar" dir="rtl">${this._esc(ar)}</span>
             </div>`
          ).join('')}
        </div>
      </div>
    `
    document.body.appendChild(modal)
    const search = modal.querySelector('#glossary-search')
    const list = modal.querySelector('#glossary-list')
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase()
      list.querySelectorAll('.glossary-row').forEach(row => {
        const en = row.dataset.en
        const ar = row.dataset.ar
        const match = !q || en.includes(q) || ar.includes(q)
        row.style.display = match ? '' : 'none'
      })
    })
    const close = () => {
      modal.remove()
      document.removeEventListener('keydown', onEscKey)
      modal.removeEventListener('keydown', trapHandler)
      if (this._lastFocused) this._lastFocused.focus()
    }
    const onEscKey = (e) => { if (e.key === 'Escape') close() }
    const trapHandler = this._trapFocus(modal)
    this._lastFocused = /** @type {HTMLElement} */ (document.activeElement)
    document.addEventListener('keydown', onEscKey)
    modal.addEventListener('click', (e) => { if (e.target === modal) close() })
    modal.querySelector('.modal-close').addEventListener('click', close)
  }
}

export { Renderer }
