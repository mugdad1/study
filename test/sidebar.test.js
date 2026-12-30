import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

// sidebar.js escapes text via a detached <div>, so it needs a document that
// can round-trip textContent -> innerHTML.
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

const { groupChapters, _chapterSelectHtml, dayAsChapter, tabEntries } = await import('../js/sidebar.js')

describe('dayAsChapter', () => {
  it('turns a day into a front entry the sidebar can list', () => {
    const day = { id: 'd1', title: 'Day', shortLabel: '1 Nov', dateLabel: 'Sun 1 Nov' }
    const ch = dayAsChapter(day)
    assert.equal(ch.id, 'd1')
    assert.equal(ch.num, 0)
    assert.equal(ch.group, 'Days')
    assert.equal(ch.title, 'Day')
    assert.equal(ch.label, '1 Nov')
    assert.equal(ch.day, day)
  })

  it('falls back to the date label, then "Today"', () => {
    assert.equal(dayAsChapter({ id: 'd1', title: 'x', dateLabel: 'Sun' }).label, 'Sun')
    assert.equal(dayAsChapter({ id: 'd1', title: 'x' }).label, 'Today')
  })
})

describe('tabEntries', () => {
  it('lists the tab days before its cards', () => {
    const days = [{ id: 'd1', title: 'Day 1' }]
    const cards = [{ id: 'ch1', num: 1, group: 'Theory', title: 'A' }]
    assert.deepEqual(tabEntries(days, cards).map(e => e.id), ['d1', 'ch1'])
  })

  it('keeps the tab cards when it has no days', () => {
    const cards = [{ id: 'demo-ch5', group: 'Demo', title: 'Demo 5' }]
    assert.deepEqual(tabEntries([], cards).map(e => e.id), ['demo-ch5'])
  })

  it('drops hidden days and hidden cards', () => {
    const days = [{ id: 'd1', hidden: true }, { id: 'd2' }]
    const cards = [{ id: 'a' }, { id: 'b', hidden: true }]
    assert.deepEqual(tabEntries(days, cards).map(e => e.id), ['d2', 'a'])
  })

  it('tolerates missing lists', () => {
    assert.deepEqual(tabEntries(undefined, undefined), [])
  })
})

describe('groupChapters', () => {
  it('returns no groups for an empty list', () => {
    assert.deepEqual(groupChapters([]), [])
  })

  it('leaves chapters with no group in one unnamed group', () => {
    const chapters = [{ id: 'a' }, { id: 'b' }]
    assert.deepEqual(groupChapters(chapters), [{ group: '', chapters }])
  })

  it('merges consecutive chapters that share a group', () => {
    const chapters = [
      { id: 'a', group: 'Theory' },
      { id: 'b', group: 'Theory' },
      { id: 'c', group: 'Labs' },
    ]
    const groups = groupChapters(chapters)
    assert.equal(groups.length, 2)
    assert.deepEqual(groups[0], { group: 'Theory', chapters: [chapters[0], chapters[1]] })
    assert.deepEqual(groups[1], { group: 'Labs', chapters: [chapters[2]] })
  })

  it('keeps order, and never merges across a different group in between', () => {
    const chapters = [
      { id: 'a', group: 'Theory' },
      { id: 'b', group: 'Labs' },
      { id: 'c', group: 'Theory' },
    ]
    // Three groups, not two: 'Theory' reappearing later is a new run.
    assert.deepEqual(groupChapters(chapters).map(g => g.group), ['Theory', 'Labs', 'Theory'])
  })

  it('treats a missing group as the unnamed group, not as its own', () => {
    const chapters = [{ id: 'a' }, { id: 'b', group: '' }, { id: 'c', group: 'Labs' }]
    const groups = groupChapters(chapters)
    assert.deepEqual(groups.map(g => g.group), ['', 'Labs'])
    assert.equal(groups[0].chapters.length, 2)
  })

  it('flattens back to the original chapter order', () => {
    const chapters = [
      { id: 'a', group: 'Theory' },
      { id: 'b', group: 'Labs' },
      { id: 'c', group: 'Theory' },
      { id: 'd' },
    ]
    const flat = groupChapters(chapters).flatMap(g => g.chapters)
    assert.deepEqual(flat.map(c => c.id), ['a', 'b', 'c', 'd'])
  })
})

describe('_chapterSelectHtml', () => {
  it('wraps each named group in an optgroup and leaves ungrouped ones bare', () => {
    const html = _chapterSelectHtml(
      [
        { id: 'ch1', num: 1, group: 'Theory', title: 'Introduction' },
        { id: 'lab5', num: 6, group: 'Labs', title: 'Unix: Variables', label: 'Lab' },
        { id: 'ch9', num: 9, title: 'Loose' },
      ],
      null,
    )
    assert.match(html, /<optgroup label="Theory"><option value="ch1">Ch1 — Introduction<\/option><\/optgroup>/)
    assert.match(html, /<optgroup label="Labs"><option value="lab5">Unix: Variables<\/option><\/optgroup>/)
    // No group name -> no optgroup wrapper.
    assert.match(html, /<option value="ch9">Ch9 — Loose<\/option>/)
    assert.equal(html.match(/<optgroup/g).length, 2)
  })

  it('does not repeat the title for ids that are not textbook chapters', () => {
    // Regression: chapterLabel() falls back to the title, so building option text
    // from it rendered "HTML: Tags — HTML: Tags" for the web subject's html-* ids.
    const html = _chapterSelectHtml(
      [{ id: 'html-tags', num: 3, group: 'Theory', title: 'HTML: Tags' }],
      null,
    )
    assert.match(html, />HTML: Tags<\/option>/)
  })

  it('marks the selected chapter and only that one', () => {
    const html = _chapterSelectHtml(
      [
        { id: 'ch1', num: 1, group: 'Theory', title: 'Introduction' },
        { id: 'ch2', num: 2, group: 'Theory', title: 'Structures' },
      ],
      'ch2',
    )
    assert.match(html, /<option value="ch1">Ch1 — Introduction<\/option>/)
    assert.match(html, /<option value="ch2" selected>Ch2 — Structures<\/option>/)
    assert.equal(html.match(/selected/g).length, 1)
  })

  it('keeps every chapter reachable, in config order', () => {
    const chapters = [
      { id: 'ch1', num: 1, group: 'Theory', title: 'A' },
      { id: 'quiz1', num: 4, group: 'Quizzes & Exams', title: 'B', label: 'Quiz' },
      { id: 'lab5', num: 6, group: 'Labs', title: 'C', label: 'Lab' },
    ]
    const html = _chapterSelectHtml(chapters, null)
    const ids = [...html.matchAll(/value="([^"]+)"/g)].map(m => m[1])
    assert.deepEqual(ids, ['ch1', 'quiz1', 'lab5'])
  })
})
