import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

// The mastery store is the whole point of the method made visible: a card is
// solid only after it has been answered correctly from memory on two
// different days. It is browser code (localStorage), so the storage is
// stubbed here — nothing inside the module is mocked.
const store = new Map()
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
  clear: () => store.clear(),
}

const { AppState } = await import('../js/state.js')

describe('mastery is evidence, not a counter', () => {
  beforeEach(() => store.clear())

  it('starts every card as new', () => {
    const s = AppState.cardStatus('card-a')
    assert.equal(s.state, 'new')
    assert.equal(s.passes, 0)
  })

  it('opens a card after one attempt', () => {
    AppState.recordAttempt('card-a', 8, 10, '2026-10-20')
    const s = AppState.cardStatus('card-a')
    assert.equal(s.state, 'open')
    assert.equal(s.passes, 1)
    assert.equal(s.last.right, 8)
    assert.equal(s.last.total, 10)
  })

  it('makes a card solid only after two passing days', () => {
    AppState.recordAttempt('card-a', 8, 10, '2026-10-20')
    assert.equal(AppState.cardStatus('card-a').state, 'open')
    AppState.recordAttempt('card-a', 9, 10, '2026-10-22')
    const s = AppState.cardStatus('card-a')
    assert.equal(s.state, 'solid')
    assert.equal(s.passes, 2)
  })

  it('does not count the same day twice', () => {
    AppState.recordAttempt('card-a', 8, 10, '2026-10-20')
    AppState.recordAttempt('card-a', 10, 10, '2026-10-20')
    assert.equal(AppState.cardStatus('card-a').passes, 1)
    assert.equal(AppState.cardStatus('card-a').state, 'open')
  })

  it('needs 80% to pass', () => {
    AppState.recordAttempt('card-a', 7, 10, '2026-10-20')
    assert.equal(AppState.cardStatus('card-a').passes, 0)
    AppState.recordAttempt('card-a', 8, 10, '2026-10-21')
    assert.equal(AppState.cardStatus('card-a').passes, 1)
  })

  it('turns the solid marks of a course into a readiness number', () => {
    const cards = [
      { id: 'card-a', marks: 5 },
      { id: 'card-b', marks: 7 },
    ]
    assert.deepEqual(AppState.courseReadiness(cards), { solid: 0, total: 12, examTotal: 20 })

    AppState.recordAttempt('card-a', 9, 10, '2026-10-20')
    AppState.recordAttempt('card-a', 9, 10, '2026-10-21')
    assert.deepEqual(AppState.courseReadiness(cards), { solid: 5, total: 12, examTotal: 20 })
  })

  it('keeps one card’s record out of another’s', () => {
    AppState.recordAttempt('card-a', 9, 10, '2026-10-20')
    AppState.recordAttempt('card-a', 9, 10, '2026-10-21')
    assert.equal(AppState.cardStatus('card-b').state, 'new')
    assert.equal(AppState.cardStatus('card-a').state, 'solid')
  })
})
