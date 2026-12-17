import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

// Minimal DOM shim for testing string-based renderer methods
const _docElems = new Map()
let _docId = 0

let _idCounter = 0
const _allElems = new Map()

function _escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

class MockElement {
  constructor(tag) {
    this.tag = tag
    this._children = []
    this._attrs = {}
    this._cls = []
    this._html = ''
    this._style = {}
    this._events = {}
    this._parent = null
    this._id = ''
    const id = _idCounter++
    _allElems.set(id, this)
    _allElems.set(this, id)
  }
  get className() { return this._cls.join(' ') }
  set className(v) { this._cls = v ? v.split(' ').filter(Boolean) : [] }
  get innerHTML() { return this._html }
  set innerHTML(v) { this._html = String(v) }
  get textContent() {
    // Simple strip-tags approximation
    return this._html.replace(/<[^>]*>/g, '')
  }
  set textContent(v) {
    this._html = _escHtml(String(v))
  }
  get id() { return this._id }
  set id(v) { this._id = v }
  get classList() {
    const self = this
    return {
      add: (...c) => { for (const x of c) if (!self._cls.includes(x)) self._cls.push(x) },
      remove: (...c) => { for (const x of c) { const i = self._cls.indexOf(x); if (i >= 0) self._cls.splice(i, 1) } },
      toggle: (c) => { const i = self._cls.indexOf(c); if (i >= 0) { self._cls.splice(i, 1); return false } else { self._cls.push(c); return true } },
      contains: (c) => self._cls.includes(c),
    }
  }
  setAttribute(k, v) { this._attrs[k] = String(v) }
  getAttribute(k) { return this._attrs[k] ?? null }
  removeAttribute(k) { delete this._attrs[k] }
  get dataset() {
    const self = this
    return new Proxy({}, {
      get(_, key) { return self._attrs[`data-${String(key).replace(/([A-Z])/g, '-$1').toLowerCase()}`] ?? '' },
      set(_, key, v) { self._attrs[`data-${String(key).replace(/([A-Z])/g, '-$1').toLowerCase()}`] = String(v); return true },
    })
  }
  appendChild(c) {
    this._children.push(c)
    if (c._parent) {
      c._parent._children = c._parent._children.filter(x => x !== c)
    }
    c._parent = this
    if (c._id) _allElems.set(c._id, c)
  }
  insertBefore(c, ref) {
    const idx = ref ? this._children.indexOf(ref) : this._children.length
    if (idx >= 0) { this._children.splice(idx, 0, c); c._parent = this }
  }
  remove() {
    if (this._parent) {
      this._parent._children = this._parent._children.filter(x => x !== this)
      this._parent = null
    }
  }
  closest(s) {
    const tag = s.replace('.', '')
    if (s.startsWith('.')) {
      let el = this
      while (el) {
        if (el._cls && el._cls.includes(tag)) return el
        el = el._parent
      }
    }
    return null
  }
  querySelector(s) {
    if (s.startsWith('#')) {
      return _allElems.get(s.slice(1)) || null
    }
    return null
  }
  querySelectorAll(s) { return [] }
  addEventListener(e, fn) { if (!this._events[e]) this._events[e] = []; this._events[e].push(fn) }
  removeEventListener(e, fn) { if (this._events[e]) this._events[e] = this._events[e].filter(x => x !== fn) }
  focus() {}
  get firstChild() { return this._children[0] ?? null }
  get parentElement() { return this._parent }
  get nextSibling() {
    if (!this._parent) return null
    const idx = this._parent._children.indexOf(this)
    return idx >= 0 && idx < this._parent._children.length - 1 ? this._parent._children[idx + 1] : null
  }
}

class MockTextNode {
  constructor(text) { this.nodeValue = text; this._parent = null }
  get parentElement() { return this._parent }
}

class MockDocumentFragment {
  constructor() { this._children = []; _docId++; this._id = _docId }
  appendChild(c) { this._children.push(c); if (c._parent) c._parent._children = c._parent._children.filter(x => x !== c); c._parent = this }
  get firstChild() { return this._children[0] ?? null }
}

if (typeof globalThis.document?.createElement !== 'function') {
  globalThis.document = {
    createElement: (tag) => new MockElement(tag),
    createTextNode: (text) => new MockTextNode(text),
    createDocumentFragment: () => new MockDocumentFragment(),
    getElementById: (id) => _allElems.get(id) || null,
    querySelector: (s) => null,
    createTreeWalker: () => ({ nextNode: () => null }),
    body: new MockElement('body'),
    activeElement: null,
  }
  globalThis.NodeFilter = { SHOW_TEXT: 1 }
}

import { Renderer } from '../js/renderer.js'
import { parseChapter } from '../js/parser.js'

describe('Renderer._esc', () => {
  it('escapes HTML special chars', () => {
    const r = new Renderer()
    assert.equal(r._esc('<script>alert("x&y")</script>'), '&lt;script&gt;alert(&quot;x&amp;y&quot;)&lt;/script&gt;')
  })

  it('passes through plain text', () => {
    const r = new Renderer()
    assert.equal(r._esc('Hello World'), 'Hello World')
  })

  it('escapes ampersands first', () => {
    const r = new Renderer()
    assert.equal(r._esc('a & b < c'), 'a &amp; b &lt; c')
  })
})

describe('Renderer.buildQuestion', () => {
  it('builds MCQ question with options', () => {
    const r = new Renderer()
    const q = { q: 'What is 2+2?', options: ['3', '4', '5'], answer: 1 }
    const html = r.buildQuestion(q, 0)
    assert.match(html, /Q1/)
    assert.match(html, /What is 2\+2/)
    assert.match(html, /a\) 3/)
    assert.match(html, /b\) 4/)
    assert.match(html, /c\) 5/)
    assert.match(html, /data-qi="0"/)
  })

  it('builds open-ended question', () => {
    const r = new Renderer()
    const q = { q: 'Explain paging?', options: [], answer: 'A memory management scheme' }
    const html = r.buildQuestion(q, 0)
    assert.match(html, /Explain paging/)
    assert.match(html, /A memory management scheme/)
  })

  it('uses letter labels for MCQ options', () => {
    const r = new Renderer()
    const q = { q: 'Pick?', options: ['Option A', 'Option B', 'Option C', 'Option D'], answer: 2 }
    const html = r.buildQuestion(q, 0)
    assert.match(html, /a\) Option A/)
    assert.match(html, /d\) Option D/)
  })

  it('shows correct indicator for MCQ', () => {
    const r = new Renderer()
    const q = { q: 'Pick?', options: ['X', 'Y'], answer: 1 }
    const html = r.buildQuestion(q, 0)
    assert.match(html, /correct-indicator/)
    assert.match(html, /b\) Y/)
  })

  it('hides correct option until revealed', () => {
    const r = new Renderer()
    const q = { q: 'Pick?', options: ['X', 'Y'], answer: 1 }
    const html = r.buildQuestion(q, 0)
    assert.doesNotMatch(html, /qa-correct/)
    assert.match(html, /data-ans="1"/)
  })

  it('handles q with no options and no answer gracefully', () => {
    const r = new Renderer()
    const q = { q: 'What?', options: [], answer: -1 }
    const html = r.buildQuestion(q, 0)
    assert.match(html, /What\?/)
    assert.doesNotMatch(html, /correct-indicator/)
  })
})

describe('Renderer._buildNavButtons', () => {
  it('shows prev/next enabled when not at boundaries', () => {
    const r = new Renderer()
    const state = {
      stepIndex: 1,
      stepCount: 3,
      isDone: () => false,
    }
    const html = r._buildNavButtons(state)
    assert.match(html, /data-action="nav-prev"/)
    assert.match(html, /data-action="nav-next"/)
  })

  it('disables prev on first step', () => {
    const r = new Renderer()
    const state = {
      stepIndex: 0,
      stepCount: 3,
      isDone: () => false,
    }
    const html = r._buildNavButtons(state)
    assert.match(html, /disabled/)
    assert.match(html, /nav-prev/)
  })

  it('disables next on last step', () => {
    const r = new Renderer()
    const state = {
      stepIndex: 2,
      stepCount: 3,
      isDone: () => false,
    }
    const html = r._buildNavButtons(state)
    assert.match(html, /disabled/)
    assert.match(html, /nav-next/)
  })

  it('shows done state when step is done', () => {
    const r = new Renderer()
    const state = {
      stepIndex: 0,
      stepCount: 3,
      isDone: () => true,
    }
    const html = r._buildNavButtons(state)
    assert.match(html, /Done/)
    assert.match(html, /btn-success/)
    assert.match(html, /mark-btn active/)
  })

  it("shows an unmarked 'Mark as Done' button when the step is not done", () => {
    const r = new Renderer()
    const state = {
      stepIndex: 0,
      stepCount: 3,
      isDone: () => false,
    }
    const html = r._buildNavButtons(state)
    assert.match(html, /Mark as Done/)
    assert.doesNotMatch(html, /mark-btn active/)
  })

  it('adds a quiz button when the step has questions', () => {
    const r = new Renderer()
    const state = {
      stepIndex: 0,
      stepCount: 3,
      isDone: () => false,
      steps: [{ questions: [{}, {}] }, { questions: [] }],
    }
    const html = r._buildNavButtons(state)
    assert.match(html, /Quiz \(2\)/)
  })
})

describe('Renderer.renderTabs', () => {
  it('renders tab list with active state', () => {
    const r = new Renderer()
    const el = document.createElement('div')
    el.id = 'tab-list'
    document.body.appendChild(el)
    r.renderTabs('os', [{ id: 'os', label: 'OS' }])
    assert.match(el.innerHTML, /data-subject="os"/)
    assert.match(el.innerHTML, /class=".*tab.*active.*"/)
  })

  it('marks non-active tabs', () => {
    const r = new Renderer()
    const el = document.createElement('div')
    el.id = 'tab-list'
    document.body.appendChild(el)
    r.renderTabs('ds', [
      { id: 'os', label: 'OS' },
      { id: 'ds', label: 'DS' },
    ])
    assert.match(el.innerHTML, /class=".*tab.*active.*".*data-subject="ds"/)
  })

  it('renders tab without badge when provided', () => {
    const r = new Renderer()
    const el = document.createElement('div')
    el.id = 'tab-list'
    document.body.appendChild(el)
    r.renderTabs('os', [{ id: 'os', label: 'OS', badge: 'NEW' }])
    assert.match(el.innerHTML, /data-subject="os"/)
    assert.match(el.innerHTML, /class=".*tab.*active.*"/)
  })
})

describe('Renderer.quizGrade', () => {
  it('scores all-correct as 100', () => {
    assert.deepEqual(Renderer.quizGrade([true, true, true]), { got: 3, total: 3, pct: 100 })
  })

  it('scores mixed answers', () => {
    assert.deepEqual(Renderer.quizGrade([true, false, true, false]), { got: 2, total: 4, pct: 50 })
  })

  it('handles empty quiz', () => {
    assert.deepEqual(Renderer.quizGrade([]), { got: 0, total: 0, pct: 0 })
  })
})

describe('Renderer.buildQuizCard', () => {
  it('hides answer until revealed', () => {
    const r = new Renderer()
    r._quiz = { revealed: false }
    const html = r.buildQuizCard({ q: 'What?', options: [], answer: 'Because' }, 0, 5)
    assert.match(html, /What\?/)
    assert.match(html, /data-quiz="reveal"/)
    assert.doesNotMatch(html, /Because/)
  })

  it('shows grade buttons after reveal', () => {
    const r = new Renderer()
    r._quiz = { revealed: true }
    const html = r.buildQuizCard({ q: 'What?', options: [], answer: 'Because' }, 0, 5)
    assert.match(html, /Because/)
    assert.match(html, /data-quiz="got"/)
    assert.match(html, /data-quiz="missed"/)
  })

  it('shows MCQ options without correct mark', () => {
    const r = new Renderer()
    r._quiz = { revealed: true }
    const html = r.buildQuizCard({ q: 'Pick?', options: ['X', 'Y'], answer: 1 }, 2, 5)
    assert.match(html, /Q3\/5/)
    assert.match(html, /a\) X/)
    assert.match(html, /Correct: b\) Y/)
  })
})

// The page is not a document you read — it is a page you answer in. Picking
// an option marks it and brings the material with it, and the tally in the
// header moves as you answer.
describe('answering a question on the page', () => {
  const md = '## Step\n**Q:** Which one?\n- wrong\n- right\n**Answer:** B — because.'

  it('marks the chosen option and shows the right one', () => {
    const r = new Renderer()
    const step = parseChapter(md).steps[0]
    r._state = { currentStep: step, chapter: 'c', stepIndex: 0 }
    r._qaChapter = 'c'
    r._qaStep = 0
    r._qaPick(0, 1)
    const html = r.buildQuestion(step.questions[0], 0)
    assert.match(html, /picked-right/)
    assert.match(html, /qa-verdict right/)
    assert.match(html, /because/)
  })

  it('marks a wrong choice and names the right one', () => {
    const r = new Renderer()
    const step = parseChapter(md).steps[0]
    r._state = { currentStep: step, chapter: 'c', stepIndex: 0 }
    r._qaChapter = 'c'
    r._qaStep = 0
    r._qaPick(0, 0)
    const html = r.buildQuestion(step.questions[0], 0)
    assert.match(html, /picked-wrong/)
    assert.match(html, /qa-verdict wrong/)
    assert.match(html, /was-right/)
  })

  it('remembers the choice, and ignores a second pick', () => {
    const r = new Renderer()
    const step = parseChapter(md).steps[0]
    r._state = { currentStep: step, chapter: 'c', stepIndex: 0 }
    r._qaChapter = 'c'
    r._qaStep = 0
    r._qaPick(0, 1)
    r._qaPick(0, 0)
    const html = r.buildQuestion(step.questions[0], 0)
    assert.match(html, /picked-right/)
    assert.doesNotMatch(html, /picked-wrong/)
  })
})

// The quiz used to dump every question of a card into one run and end with
// "Hit the chapters again. 📚" for anything under 70%. The three-model review
// (2026-11-12) called both out: a 38-question wall is what a tired student
// does not start, and a score-shaming line is exam register (R27) in a repo
// that has no exams. The run now walks in chunks of Renderer.CHUNK, and only
// the last chunk earns a score screen.
describe('Renderer quiz chunks', () => {
  const mkQuiz = () => {
    const r = new Renderer()
    r.postRender = () => {} // postRender touches window; not what this tests
    const area = document.createElement('div')
    area.id = 'content-area'
    document.body.appendChild(area)
    const qs = Array.from({ length: 7 }, (_, i) => ({ q: `Q${i}`, options: [], answer: 'a' }))
    let finished = null
    r.on('quiz-finished', res => { finished = res })
    r.renderQuiz(qs, { title: 'Chunky', subject: 'web', chapter: 'c' })
    return { r, area, finished: () => finished }
  }
  const answer = (r, ok) => { r._onQuizAction('reveal'); r._onQuizAction(ok ? 'got' : 'missed') }

  it('pauses after a chunk instead of scoring', () => {
    const { r, area, finished } = mkQuiz()
    for (let i = 0; i < Renderer.CHUNK; i++) answer(r, true)
    assert.match(area.innerHTML, /5 down · 2 to go/)
    assert.equal(finished(), null, 'a chunk break must not fire quiz-finished')
    r._onQuizAction('continue')
    assert.match(area.innerHTML, /Q6\/7/, 'continue resumes at the next question')
  })

  it('scores only at the end, and never shames', () => {
    const { r, area, finished } = mkQuiz()
    for (let i = 0; i < 7; i++) answer(r, false)
    const res = finished()
    assert.ok(res, 'the last chunk must fire quiz-finished')
    assert.equal(res.pct, 0)
    assert.doesNotMatch(area.innerHTML, /Hit the chapters/)
    assert.match(area.innerHTML, /Start here/)
  })

  it('a quiz shorter than one chunk runs straight through', () => {
    const r = new Renderer()
    r.postRender = () => {}
    const area = document.createElement('div')
    area.id = 'content-area'
    document.body.appendChild(area)
    r.renderQuiz([{ q: 'only one', options: [], answer: 'a' }], { title: 'Short' })
    answer(r, true)
    assert.doesNotMatch(area.innerHTML, /down · /)
    assert.match(area.innerHTML, /1\/1/)
  })
})
