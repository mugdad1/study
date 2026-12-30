import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

// search.js escapes text via a detached <div>, so it needs a document that
// can round-trip textContent -> innerHTML. renderer.test.js installs a fuller
// shim; node --test runs files in separate processes, so define our own here.
if (typeof globalThis.document?.createElement !== 'function') {
  globalThis.document = {
    createElement: () => ({
      set textContent(v) { this._t = v },
      get textContent() { return this._t },
      set innerHTML(v) { this._t = String(v).replace(/<[^>]*>/g, '') },
      get innerHTML() { return this._t },
    }),
    getElementById: () => null,
  }
}

const { searchChapters, _setDataService, _resetSearchCache } = await import('../js/search.js')
const { SUBJECTS, CHAPTERS } = await import('../js/config.js')

/** Every chapter the config knows about, flattened. */
function allTargets() {
  const out = []
  for (const s of SUBJECTS) for (const c of CHAPTERS[s.id] || []) out.push({ s, c })
  return out
}

function step(title) {
  return { title, content: [`<p>${title} body</p>`], questions: [] }
}

/** DataService stub that records concurrency and can be gated on a promise. */
function stubService({ delay = 0, gate = null, body = step } = {}) {
  const state = { inFlight: 0, peak: 0, calls: [] }
  return {
    state,
    service: {
      async loadChapter(subjectId, chapterId) {
        state.calls.push(`${subjectId}/${chapterId}`)
        state.inFlight++
        state.peak = Math.max(state.peak, state.inFlight)
        try {
          if (gate) await gate
          else if (delay) await new Promise(r => setTimeout(r, delay))
          return [body(`${subjectId} ${chapterId}`)]
        } finally {
          state.inFlight--
        }
      },
    },
  }
}

describe('searchChapters', () => {
  beforeEach(() => _resetSearchCache())

  it('returns [] for a blank query without loading anything', async () => {
    const { state, service } = stubService()
    _setDataService(service)
    const out = await searchChapters('   ')
    assert.deepEqual(out, [])
    assert.equal(state.calls.length, 0)
  })

  it('finds a match in every chapter and tags subject/chapter', async (t) => {
    const { service } = stubService()
    _setDataService(service)
    // The query is taken from the corpus itself: a hardcoded word stops being
    // findable the moment the corpus is rebuilt around different cards.
    const target = SUBJECTS.flatMap(s => (CHAPTERS[s.id] || []).map(c => `${s.id} ${c.id}`)).find(Boolean)
    if (!target) return t.skip('the corpus is empty — no card to search')
    const out = await searchChapters(target.split(' ')[1])
    assert.ok(out.length > 0, 'expected at least one hit')
    const first = out[0]
    assert.ok(first.subject, 'subject tagged')
    assert.ok(first.chapter, 'chapter tagged')
    assert.ok(first.subjectLabel, 'subjectLabel tagged')
    assert.ok(first.chapterTitle, 'chapterTitle tagged')
  })

  it('loads chapters in parallel, not one at a time', async (t) => {
    const { state, service } = stubService({ delay: 5 })
    _setDataService(service)
    const targets = allTargets()
    if (targets.length < 2) return t.skip('need at least two chapters to observe parallel loading')
    await searchChapters('os')
    assert.equal(state.calls.length, targets.length, 'every chapter loaded once')
    // Serial loading would cap this at 1.
    assert.ok(
      state.peak > 1,
      `expected concurrent loads, peak in-flight was ${state.peak}`
    )
  })

  it('reports progress for every chapter exactly once', async () => {
    const { service } = stubService()
    _setDataService(service)
    const seen = []
    await searchChapters('os', (subject, chapter, done, total) => {
      seen.push([subject, chapter, done, total])
    })
    const targets = allTargets()
    assert.equal(seen.length, targets.length)
    const counts = seen.map(s => s[2]).sort((a, b) => a - b)
    assert.deepEqual(counts, targets.map((_, i) => i + 1), 'done counts 1..n with no gaps')
    for (const [, , , total] of seen) assert.equal(total, targets.length)
  })

  it('returns null when a newer search supersedes an in-flight one', async () => {
    let release
    const gate = new Promise(r => { release = r })
    const { service } = stubService({ gate })
    _setDataService(service)

    const stale = searchChapters('os')
    // Start a second search while the first is still blocked on the gate.
    const fresh = searchChapters('deadlock')
    release()
    gate.__released = true

    assert.equal(await stale, null, 'superseded search reports null, not []')
    const freshOut = await fresh
    assert.ok(Array.isArray(freshOut), 'newer search still returns an array')
  })

  it('memoises chapters so a repeat search issues no new loads', async () => {
    const { state, service } = stubService()
    _setDataService(service)
    const first = await searchChapters('zzzfirst')
    const callsAfterFirst = state.calls.length
    await searchChapters('zzzsecond')
    assert.equal(state.calls.length, callsAfterFirst, 'no refetch on warm cache')
    assert.ok(first !== null)
  })
})
