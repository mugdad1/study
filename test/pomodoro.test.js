// Runtime tests for js/pomodoro.js — the 30-minute timer strip.
//
// The strip used to carry a streak, a steps-today count and a best-day
// record, all counted by polling the URL. That was rejected, and the
// counting was removed 2026-09-28. Half of what these tests are for is
// therefore *negative*: pinning down that nothing accumulates and nothing is
// left behind in localStorage, so the counters cannot quietly come back.
//
// The module reads `document`, `window` and `localStorage` at call time, so
// these stand a minimal stub in front of it and import the real thing.
// Nothing inside the module is mocked.
import { test } from 'node:test'
import assert from 'node:assert'

const IDS = new Set(['pomodoro', 'pomodoro-inner', 'pomodoro-back', 'pomodoro-start'])

let store = new Map()
let els = new Map()
let scheduled = []
let delays = []
let tickFn = null
let seq = 0

function el(id) {
  if (els.has(id)) return els.get(id)
  const listeners = {}
  const e = {
    id, hidden: false, textContent: '', title: '',
    classes: new Set(),
    classList: {
      add: (c) => e.classes.add(c),
      remove: (c) => e.classes.delete(c),
      contains: (c) => e.classes.has(c),
    },
    addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn) },
    fire: (t) => (listeners[t] || []).forEach((fn) => fn()),
  }
  els.set(id, e)
  return e
}

globalThis.document = {
  visibilityState: 'visible',
  getElementById: (id) => (IDS.has(id) ? el(id) : null),
  addEventListener: () => {},
}
globalThis.window = {
  setTimeout: (fn, ms) => { scheduled.push(fn); delays.push(ms); return scheduled.length },
  setInterval: (fn) => { tickFn = fn; return 1 },
}
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}

/** Reset the world and boot a fresh instance of the real module. */
async function boot(storage = []) {
  store = new Map(storage)
  els = new Map()
  scheduled = []
  delays = []
  tickFn = null
  const { initPomodoro } = await import(`../js/pomodoro.js?t=${++seq}`)
  initPomodoro()
  return {
    el,
    flush: () => { while (scheduled.length) scheduled.shift()() },
    tick: (n = 1) => { for (let i = 0; i < n; i++) tickFn() },
    keys: () => [...store.keys()],
    raw: (k) => store.get(k),
  }
}

test('reveals the strip and starts idle at 30:00', async () => {
  const env = await boot()
  assert.equal(env.el('pomodoro').hidden, false, 'strip is shown')
  assert.equal(env.el('pomodoro-start').textContent, '▶ 30:00')
  assert.equal(env.el('pomodoro').classes.has('flipped'), false)
  assert.deepEqual(env.keys(), [], 'nothing is stored before you press it')
})

test('starting persists an end timestamp 30 minutes out and flips the strip', async () => {
  const env = await boot()
  env.el('pomodoro-start').fire('click')
  assert.equal(env.el('pomodoro').classes.has('flipped'), true, 'it flips to say something')
  assert.match(env.el('pomodoro-back').textContent, /Thirty minutes/, 'and the line is not a score')

  assert.match(env.el('pomodoro-start').textContent, /^⏸ 30:00$/, 'running label')
  const { end, len } = JSON.parse(env.raw('study.pomodoro'))
  assert.equal(len, 30 * 60 * 1000, '30 minutes — 50 was too long (2026-09-29)')
  assert.ok(end > Date.now(), 'end is in the future')
})

test('the flip closes itself after its beat, so nothing is left to dismiss', async () => {
  const env = await boot()
  env.el('pomodoro-start').fire('click')
  assert.equal(env.el('pomodoro').classes.has('flipped'), true, 'flipped')
  assert.ok(delays.includes(4600), `flip auto-closes, delays were ${JSON.stringify(delays)}`)
  env.flush()
  assert.equal(env.el('pomodoro').classes.has('flipped'), false, 'and it is gone')
})

test('a running timer resumes across a reload showing the time left', async () => {
  await boot() // establish the key
  const resumed = await boot([
    ['study.pomodoro', JSON.stringify({ end: Date.now() + 1000 * 60 * 12, len: 3000000 })],
  ])
  assert.match(resumed.el('pomodoro-start').textContent, /^⏸ 1[12]:/, 'time left, not reset')
  assert.equal(resumed.el('pomodoro-start').classes.has('running'), true)
})

test('stopping clears the key — nothing is kept once the timer is not running', async () => {
  const env = await boot()
  env.el('pomodoro-start').fire('click')
  assert.deepEqual(env.keys(), ['study.pomodoro'], 'one key while running')
  env.el('pomodoro-start').fire('click')
  assert.deepEqual(env.keys(), [], 'and no keys at all once stopped')
  assert.equal(env.el('pomodoro-start').textContent, '▶ 30:00', 'idle again')
})

test('a timer that ran out while closed is cleared silently — no credit, no line', async () => {
  const env = await boot([
    ['study.pomodoro', JSON.stringify({ end: Date.now() - 5000, len: 3000000 })],
  ])
  env.flush()
  assert.deepEqual(env.keys(), [], 'stale key gone, nothing left behind')
  assert.equal(env.el('pomodoro-start').textContent, '▶ 30:00', 'starts idle')
  assert.equal(env.el('pomodoro').classes.has('flipped'), false, 'and it does not congratulate you')
})

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
/** A timer ending `msFromNow` from now, as the module would find it on load. */
const timerKey = (msFromNow) =>
  ['study.pomodoro', JSON.stringify({ end: Date.now() + msFromNow, len: 3000000 })]

test('a pomodoro that runs out leaves nothing behind at all', async () => {
  // Ends a quarter-second from now, so the 1 Hz poll is what finishes it.
  const env = await boot([timerKey(250)])
  assert.match(env.el('pomodoro-start').textContent, /^⏸ /, 'it is running')
  assert.equal(env.el('pomodoro-start').classes.has('running'), true)

  await sleep(400)
  env.tick()
  assert.equal(env.el('pomodoro-start').textContent, '▶ 30:00', 'finished, back to idle')
  assert.ok(env.el('pomodoro').classes.has('flipped'), 'it says something')

  env.flush()
  const keys = env.keys()
  assert.deepEqual(keys, [], `expected no stored history, got ${JSON.stringify(keys)}`)
  for (const k of keys) {
    assert.ok(!/streak|steps|days|best|session|count/i.test(k), `leftover counter key: ${k}`)
  }
})

test('a finished timer reveals a plain line, never a count', async () => {
  const env = await boot([timerKey(250)])
  await sleep(400)
  env.tick()
  const line = env.el('pomodoro-back').textContent
  assert.ok(line.length > 0, 'a line was delivered')
  assert.doesNotMatch(line, /\d+\s*(step|streak|day)/i, `"${line}" is a count, not a line`)
  assert.doesNotMatch(line, /🔥/, 'no flame — there is no streak to protect')
})

test('the countdown actually advances', async () => {
  const env = await boot([timerKey(48 * 60 * 1000 + 500)])
  env.tick()
  const label = env.el('pomodoro-start').textContent
  assert.notEqual(label, '⏸ 30:00', 'label updates as time passes')
  assert.match(label, /^⏸ 48:/)
})

test('corrupt storage degrades to a clean slate instead of throwing', async () => {
  const env = await boot([
    ['study.pomodoro', '{not json'],
    ['study.momentum', '{"days":{"2026-09-28":40},"best":40}'],
  ])
  assert.equal(env.el('pomodoro').hidden, false, 'strip still renders')
  assert.equal(env.el('pomodoro-start').textContent, '▶ 30:00', 'idle, not a crash')
})
