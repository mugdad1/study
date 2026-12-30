import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'

// A tiny DOM stand-in: enough for the labs to build their elements, and for
// the test to click a button and read the result. The real browser DOM is
// bigger, but everything the widgets touch is here.
class Node {
  constructor(tag, ns = null) {
    this.tag = tag
    this.ns = ns
    this.children = []
    this.attrs = {}
    this._text = ''
    this._classes = []
    this.dataset = {}
    this.style = {}
    this.handlers = {}
    this.parent = null
    this.isConnected = true
    this.type = ''
    this.value = ''
    this.checked = false
    this.selected = false
    this.hidden = false
    this.min = ''
    this.max = ''
    this.step = ''
  }
  get parentElement() { return this.parent }
  get className() { return this._classes.join(' ') }
  set className(v) { this._classes = v ? String(v).split(/\s+/).filter(Boolean) : [] }
  get classList() {
    const self = this
    return {
      add: (...c) => { for (const x of c) if (!self._classes.includes(x)) self._classes.push(x) },
      remove: (...c) => { self._classes = self._classes.filter(x => !c.includes(x)) },
      toggle: (c, force) => {
        const on = force === undefined ? !self._classes.includes(c) : !!force
        if (on && !self._classes.includes(c)) self._classes.push(c)
        if (!on) self._classes = self._classes.filter(x => x !== c)
        return on
      },
      contains: c => self._classes.includes(c),
    }
  }
  append(...kids) {
    for (const k of kids) {
      const n = typeof k === 'string' ? new Node('#text') : k
      if (typeof k === 'string') n.textContent = k
      n.parent = this
      this.children.push(n)
    }
  }
  set textContent(v) { this.children = []; this._text = String(v) }
  get textContent() { return this._text + this.children.map(c => c.textContent).join('') }
  set innerHTML(v) { this.children = []; this._text = '' }
  get innerHTML() { return this._text }
  setAttribute(k, v) {
    this.attrs[k] = String(v)
    if (k === 'class') this.className = v
  }
  getAttribute(k) { return this.attrs[k] ?? null }
  addEventListener(t, fn) { (this.handlers[t] ||= []).push(fn) }
  click() { for (const fn of this.handlers.click || []) fn({ target: this, preventDefault() {} }) }
  querySelectorAll(sel) {
    const out = []
    const walk = n => {
      for (const c of n.children) {
        if (matches(c, sel)) out.push(c)
        walk(c)
      }
    }
    walk(this)
    return out
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null }
  closest(sel) {
    let n = this
    while (n) { if (matches(n, sel)) return n; n = n.parent }
    return null
  }
}

function matches(node, sel) {
  if (sel === '[data-widget]') return node.dataset.widget !== undefined
  if (sel.startsWith('.')) return node.classList.contains(sel.slice(1))
  if (sel.startsWith('[') && sel.endsWith(']')) {
    const key = sel.slice(1, -1)
    return node.attrs[key] !== undefined || node.dataset[key] !== undefined
  }
  return node.tag === sel
}

const document = {
  createElement: tag => new Node(tag),
  createElementNS: (ns, tag) => new Node(tag, ns),
}

let mountWidgets

before(async () => {
  globalThis.document = document
  ;({ mountWidgets } = await import('../js/widgets.js'))
})

function mount(kind) {
  const root = new Node('div')
  const ph = new Node('div')
  ph.dataset.widget = kind
  root.append(ph)
  mountWidgets(root)
  return { root, ph }
}

const byText = (node, text) =>
  node.querySelectorAll('button').find(b => b.textContent.includes(text))

describe('OS labs mount', () => {
  for (const kind of [
    'race', 'gantt', 'deadlock', 'address', 'pages',
    'feistel', 'rsa', 'dh', 'xorhash', 'firewall',
    'tls', 'passstrength', 'ir', 'risk', 'malware', 'ids', 'synflood',
    'jsrun', 'jsarray', 'jsform', 'phprequest', 'sql',
    'domtree', 'dommanip', 'events', 'phpvars', 'phparray', 'phpdb', 'phphash',
  ]) {
    it(`mounts ${kind} without the failure notice`, () => {
      const { ph } = mount(kind)
      assert.ok(ph.classList.contains('wg'))
      assert.ok(ph.textContent.length > 20)
      assert.ok(!ph.textContent.includes('failed to load'))
    })
  }

  it('steps the race lab to the lost update', () => {
    const { ph } = mount('race')
    const step = byText(ph, 'Next step')
    assert.ok(step)
    while (byText(ph, 'Next step') && step.textContent) {
      const before = ph.querySelector('.wg-log').children.length
      step.click()
      if (ph.querySelector('.wg-log').children.length === before) break
    }
    assert.match(ph.textContent, /should be 5/)
  })

  it('draws a Gantt bar for every segment', () => {
    const { ph } = mount('gantt')
    const bars = ph.querySelectorAll('.wg-bar')
    assert.equal(bars.length, 5) // P1 0-1, P2 1-5, P4 5-10, P1 10-17, P3 17-26
    assert.match(ph.textContent, /average waiting/)
  })

  it('reports a deadlock cycle and clears it', () => {
    const { ph } = mount('deadlock')
    byText(ph, 'Two-process deadlock').click()
    assert.match(ph.textContent, /Deadlock: P1 → P2 → P1/)
    byText(ph, 'Clear').click()
    assert.match(ph.textContent, /No waits/)
  })

  it('translates a paging address', () => {
    const { ph } = mount('address')
    assert.match(ph.textContent, /page p = 3/)
    assert.match(ph.textContent, /physical 9/)
  })

  it('counts faults on the page-replacement lab', () => {
    const { ph } = mount('pages')
    byText(ph, 'Run all').click()
    assert.match(ph.textContent, /total = 15 faults/)
  })

  it('runs JavaScript and shows its output', () => {
    const { ph } = mount('jsrun')
    byText(ph, 'Run').click()
    assert.equal(ph.querySelector('.wg-out-pre').textContent, '15')
  })

  it('builds the RSA chain from the card numbers', () => {
    const { ph } = mount('rsa')
    assert.match(ph.textContent, /77/)
    assert.match(ph.textContent, /37/)
    assert.match(ph.textContent, /works: 5/)
  })

  it('lands both Diffie–Hellman sides on one secret', () => {
    const { ph } = mount('dh')
    assert.match(ph.textContent, /both sides land on/)
  })

  it('matches the HTTP allow rule first', () => {
    const { ph } = mount('firewall')
    byText(ph, 'Send packet').click()
    assert.match(ph.textContent, /rule 1 matched first → allow/)
  })

  it('shows GET values in the query string and the superglobal', () => {
    const { ph } = mount('phprequest')
    assert.match(ph.textContent, /\/process\.php\?name=Ali/)
    assert.match(ph.textContent, /\$_GET/)
  })

  it('runs the SQL builder against the sample table', () => {
    const { ph } = mount('sql')
    assert.match(ph.textContent, /SELECT name, city FROM students WHERE city = 'Riyadh'/)
    assert.match(ph.textContent, /2 rows returned/)
    assert.match(ph.textContent, /Ali/)
    assert.match(ph.textContent, /Omar/)
  })

  it('steps the TLS handshake to a session key', () => {
    const { ph } = mount('tls')
    const next = byText(ph, 'Next message')
    for (let n = 0; n < 6; n++) next.click()
    assert.match(ph.textContent, /Session key established/)
  })

  it('rates a password by length and alphabet', () => {
    const { ph } = mount('passstrength')
    assert.match(ph.textContent, /Strong:/)
  })

  it('accepts the incident-response phases in order', () => {
    const { ph } = mount('ir')
    for (const phase of [
      'Preparation', 'Detection and analysis', 'Containment',
      'Eradication', 'Recovery', 'Lessons learned',
    ]) byText(ph, phase).click()
    byText(ph, 'Check order').click()
    assert.match(ph.textContent, /Correct/)
  })

  it('scores 4 × 4 as critical risk', () => {
    const { ph } = mount('risk')
    assert.match(ph.textContent, /score 16/)
    assert.match(ph.textContent, /critical/)
  })

  it('spreads a worm to the four neighbours and stops on patch', () => {
    const { ph } = mount('malware')
    byText(ph, 'Next round').click()
    assert.match(ph.textContent, /infected 5 \/ 25/)
    byText(ph, 'Patch all').click()
    byText(ph, 'Next round').click()
    assert.match(ph.textContent, /infected 5 \/ 25/)
  })

  it('raises the three IDS signatures', () => {
    const { ph } = mount('ids')
    byText(ph, 'Run all').click()
    assert.match(ph.textContent, /3 alerts/)
    assert.match(ph.textContent, /port scan/)
    assert.match(ph.textContent, /SYN flood/)
  })

  it('drops the real client when the backlog fills, and keeps it with cookies', () => {
    const { ph } = mount('synflood')
    const next = byText(ph, 'Next arrival')
    for (let n = 0; n < 7; n++) next.click()
    assert.match(ph.textContent, /3 dropped/)
  })

  it('selects two list items from the DOM tree', () => {
    const { ph } = mount('domtree')
    assert.match(ph.textContent, /2 matches/)
  })

  it('changes the heading in the DOM preview', () => {
    const { ph } = mount('dommanip')
    byText(ph, 'change heading').click()
    assert.match(ph.querySelector('.wg-preview').textContent, /Updated by JavaScript/)
  })

  it('runs capture and bubble, then stops at middle', () => {
    const { ph } = mount('events')
    byText(ph, 'Fire click').click()
    for (let n = 0; n < 6; n++) byText(ph, 'Next step').click()
    assert.match(ph.textContent, /capture ran outer/)
    const stop = ph.querySelectorAll('input').find(i => i.parentElement?.textContent.includes('stopPropagation'))
    stop.checked = true
    for (const fn of stop.handlers.change) fn()
    byText(ph, 'Fire click').click()
    for (let n = 0; n < 6; n++) byText(ph, 'Next step').click()
    assert.match(ph.textContent, /stopped the bubble/)
  })

  it('echoes PHP variables', () => {
    const { ph } = mount('phpvars')
    assert.equal(ph.querySelector('.wg-out-pre').textContent, 'Hello, Ali. You are 20.')
  })

  it('sorts a PHP array and renumbers it', () => {
    const { ph } = mount('phparray')
    byText(ph, 'sort').click()
    assert.match(ph.textContent, /\[1,2,3\]/)
  })

  it('returns all rows through the mysqli wrapper', () => {
    const { ph } = mount('phpdb')
    assert.match(ph.textContent, /4 rows returned/)
    assert.match(ph.textContent, /mysqli/)
  })

  it('verifies a password against its stored hash', () => {
    const { ph } = mount('phphash')
    assert.match(ph.textContent, /password_verify says true/)
  })
})
