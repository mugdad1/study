import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  schedule, pageReplace, translate, baseLimit, findCycle,
  raceSequence, REF_STRINGS,
} from '../js/sim.js'

const P = (id, burst, arrival = 0, priority = 1) => ({ id, burst, arrival, priority })

describe('schedule', () => {
  it('reproduces the FCFS textbook average', () => {
    const r = schedule([P('P1', 24), P('P2', 3), P('P3', 3)], { algo: 'fcfs' })
    assert.equal(r.avgWaiting, 17)
    assert.deepEqual(r.segments.map(s => [s.id, s.start, s.end]), [
      ['P1', 0, 24], ['P2', 24, 27], ['P3', 27, 30],
    ])
  })

  it('reproduces the SJF average', () => {
    const r = schedule([P('P1', 6), P('P2', 8), P('P3', 7), P('P4', 3)], { algo: 'sjf' })
    assert.equal(r.avgWaiting, 7)
    assert.equal(r.segments[0].id, 'P4')
  })

  it('reproduces the SRTF average with arrivals', () => {
    const r = schedule(
      [P('P1', 8, 0), P('P2', 4, 1), P('P3', 9, 2), P('P4', 5, 3)],
      { algo: 'srtf' },
    )
    assert.equal(r.avgWaiting, 6.5)
    assert.deepEqual(r.stats.map(s => s.waiting), [9, 0, 15, 2])
  })

  it('reproduces the round-robin average', () => {
    const r = schedule([P('P1', 24), P('P2', 3), P('P3', 3)], { algo: 'rr', quantum: 4 })
    assert.equal(Math.round(r.avgWaiting * 100) / 100, 5.67)
  })

  it('reproduces the priority average', () => {
    const r = schedule(
      [
        P('P1', 10, 0, 3), P('P2', 1, 0, 1), P('P3', 2, 0, 4),
        P('P4', 1, 0, 5), P('P5', 5, 0, 2),
      ],
      { algo: 'priority' },
    )
    assert.equal(r.avgWaiting, 8.2)
  })

  it('leaves the CPU idle until the first arrival', () => {
    const r = schedule([P('P1', 2, 5)], { algo: 'fcfs' })
    assert.equal(r.segments[0].start, 5)
    assert.equal(r.stats[0].waiting, 0)
  })
})

describe('pageReplace', () => {
  it('reproduces FIFO 15 faults on the exam string', () => {
    assert.equal(pageReplace(REF_STRINGS.exam, 3, 'fifo').faults, 15)
  })

  it('reproduces LRU 12 and OPT 9 on the exam string', () => {
    assert.equal(pageReplace(REF_STRINGS.exam, 3, 'lru').faults, 12)
    assert.equal(pageReplace(REF_STRINGS.exam, 3, 'opt').faults, 9)
  })

  it("shows Belady's anomaly for FIFO only", () => {
    assert.equal(pageReplace(REF_STRINGS.belady, 3, 'fifo').faults, 9)
    assert.equal(pageReplace(REF_STRINGS.belady, 4, 'fifo').faults, 10)
    assert.ok(pageReplace(REF_STRINGS.belady, 4, 'lru').faults <= pageReplace(REF_STRINGS.belady, 3, 'lru').faults)
    assert.ok(pageReplace(REF_STRINGS.belady, 4, 'opt').faults <= pageReplace(REF_STRINGS.belady, 3, 'opt').faults)
  })

  it('marks a repeated reference as a hit', () => {
    const r = pageReplace([1, 1], 2, 'fifo')
    assert.equal(r.steps[1].hit, true)
    assert.equal(r.faults, 1)
  })
})

describe('translate', () => {
  it('splits 13 with page size 4 into p=3, d=1 and maps to frame 2', () => {
    const r = translate(13, 4, [5, 2, 7, 2])
    assert.deepEqual(r, { page: 3, offset: 1, frame: 2, physical: 9 })
  })

  it('reports an unmapped page instead of inventing a frame', () => {
    const r = translate(999, 4, [5, 2, 7, 2])
    assert.equal(r.frame, null)
    assert.equal(r.physical, null)
  })
})

describe('baseLimit', () => {
  it('accepts an address below the limit', () => {
    assert.deepEqual(baseLimit(30304, 300040, 120900), { ok: true, physical: 330344 })
  })

  it('traps an address at or above the limit', () => {
    assert.deepEqual(baseLimit(420000, 300040, 120900), { ok: false, physical: null })
    assert.deepEqual(baseLimit(120900, 300040, 120900), { ok: false, physical: null })
  })
})

describe('findCycle', () => {
  it('finds a two-process cycle', () => {
    assert.deepEqual(findCycle([['P1', 'P2'], ['P2', 'P1']]), ['P1', 'P2', 'P1'])
  })

  it('finds a three-process cycle', () => {
    assert.deepEqual(findCycle([['P1', 'P2'], ['P2', 'P3'], ['P3', 'P1']]), ['P1', 'P2', 'P3', 'P1'])
  })

  it('returns null for a chain', () => {
    assert.equal(findCycle([['P1', 'P2'], ['P2', 'P3']]), null)
  })
})

describe('raceSequence', () => {
  it('loses an update without a lock', () => {
    assert.equal(raceSequence(false).at(-1).counter, 4)
  })

  it('keeps the counter correct under a lock', () => {
    assert.equal(raceSequence(true).at(-1).counter, 5)
  })

  it('shows both processes reading 5 before either writes, unlocked', () => {
    const steps = raceSequence(false)
    const firstStore = steps.findIndex(s => s.log.some(l => l.includes('stores')))
    const reads = steps.slice(0, firstStore).filter(s => s.log.at(-1)?.includes('loads counter'))
    assert.equal(reads.length, 2)
  })
})
