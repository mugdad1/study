import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const { SUBJECTS, CHAPTERS, DAYS, DEFAULTS, EXAMS, EXAM_RUNUP } = await import('../js/config.js')
const { DataService } = await import('../js/data.js')
const { parseChapter } = await import('../js/parser.js')

function chapterPath(subject, chapterId) {
  const dir = chapterId.startsWith('lab') ? 'lab' : 'theory'
  return `subjects/${subject}/${dir}/${chapterId}.md`
}

function isRegistered(subject, chapterId) {
  return !!CHAPTERS[subject]?.some(c => c.id === chapterId)
}

describe('DAYS config', () => {
  it('is a well-formed list of days', () => {
    // Empty is valid: the schedule was cleared on 2026-11-04. Every rule below
    // still runs over the days that get added back.
    assert.ok(Array.isArray(DAYS), 'DAYS must be a list')
    for (const day of DAYS) {
      assert.match(day.id, /^d/, `day id must start with "d": ${day.id}`)
      for (const key of ['date', 'dateLabel', 'title', 'why']) {
        assert.ok(typeof day[key] === 'string' && day[key].trim(), `${day.id}.${key} must be non-empty`)
      }
      assert.ok(Array.isArray(day.sources) && day.sources.length, `${day.id} must list sources`)
    }
  })

  it('has unique ids', () => {
    const ids = DAYS.map(d => d.id)
    assert.equal(new Set(ids).size, ids.length, 'day ids must be unique')
  })

  it('never reuses an id that belongs to a chapter', () => {
    // Days and chapters share a namespace — progress, notes and quiz keys are
    // all prefixed by id — so a collision would silently share state.
    const chapterIds = new Set(Object.values(CHAPTERS).flat().map(c => c.id))
    for (const day of DAYS) assert.ok(!chapterIds.has(day.id), `day id collides with a chapter: ${day.id}`)
  })

  it('every source is a registered chapter with a file on disk', () => {
    for (const day of DAYS) {
      for (const src of day.sources) {
        assert.ok(isRegistered(src.subject, src.chapter), `${day.id} → unregistered ${src.subject}/${src.chapter}`)
        assert.ok(existsSync(chapterPath(src.subject, src.chapter)), `${day.id} → missing ${src.subject}/${src.chapter}.md`)
      }
    }
  })

  it('every source subject is a real subject', () => {
    const subjectIds = SUBJECTS.map(s => s.id)
    for (const day of DAYS)
      for (const src of day.sources)
        assert.ok(subjectIds.includes(src.subject), `${day.id} → unknown subject ${src.subject}`)
  })

  it('names a real tab, and a single-course day names that course', () => {
    // A day opens under the tab it names (2026-11-28: the OS quiz belongs
    // under OS, not PR). A day that sources one course must not claim another.
    const subjectIds = SUBJECTS.map(s => s.id)
    for (const day of DAYS) {
      if (day.subject == null) continue
      assert.ok(subjectIds.includes(day.subject), `${day.id} → unknown tab ${day.subject}`)
      const courses = new Set(day.sources.map(s => s.subject))
      if (courses.size === 1)
        assert.ok(courses.has(day.subject), `${day.id} sources only ${[...courses]} but opens under ${day.subject}`)
    }
  })

  it('the DEFAULTS landing day exists when one is set', () => {
    // null is valid while nothing is scheduled; a set day must resolve.
    if (DEFAULTS.day === null || DEFAULTS.day === undefined) return
    assert.ok(DAYS.some(d => d.id === DEFAULTS.day), `DEFAULTS.day "${DEFAULTS.day}" is not in DAYS`)
  })

  it('mixes courses unless it is a practice paper or an exam run-up day', () => {
    // One course at a time was the failure mode while all four papers were
    // live and far away, so two courses were required every day. Rewritten
    // 2026-10-13: the papers now close in
    // sequence — SEC 29 Oct, WEB 1 Nov, OS 4 Nov, PR 8 Nov — and the last
    // EXAM_RUNUP days before a paper are deliberately single-course, because
    // the other three are either done or not yet reachable. The mix rule
    // still binds every day outside those windows.
    //
    // The rule is about a course, so it is checked on the card's own course
    // field — 2026-11-12 put each card back under its own subject, and even
    // then a card's course is what it declares, not the directory it sits in.
    const courseOf = src => {
      const card = (CHAPTERS[src.subject] || []).find(c => c.id === src.chapter)
      return (card && card.course ? card.course : src.subject).toLowerCase()
    }
    const runup = day => day.sources.every(s => {
      const exam = EXAMS[courseOf(s)]
      if (!exam) return false
      const gap = (new Date(exam) - new Date(day.date)) / 864e5
      return gap >= 0 && gap <= EXAM_RUNUP
    })
    for (const day of DAYS) {
      // Light restart nights are exempt (2026-10-18: four study days,
      // 14–17 Oct, were missed, so that night was one block on purpose).
      // The flag is explicit in config; without it this exemption cannot fire.
      if (day.light) continue
      const practiceOnly = day.sources.every(s => /^quiz/.test(s.chapter))
      if (practiceOnly) continue
      if (day.sources.length < 2) {
        assert.ok(runup(day), `${day.id} is single-course and not inside any exam run-up`)
        continue
      }
      assert.ok(
        new Set(day.sources.map(courseOf)).size > 1 || runup(day),
        `${day.id} lists ${day.sources.length} sources but only one course, outside an exam run-up`,
      )
    }
  })

  it('every day plans exactly the cards it sources', () => {
    // The run sheet is the session: the day page opens with it, so a card
    // that is not in the plan (or a plan block with no card) is a day that
    // opens on prose again.
    for (const day of DAYS) {
      assert.ok(Array.isArray(day.plan) && day.plan.length, `${day.id} has no plan`)
      for (const block of day.plan) {
        assert.ok(block.card, `${day.id} has a plan block with no card`)
        assert.ok(block.minutes > 0, `${day.id} block ${block.card} has no minutes`)
        assert.ok(block.do && block.do.length > 10, `${day.id} block ${block.card} has no instruction`)
        assert.ok(
          day.sources.some(s => s.chapter === block.card),
          `${day.id} plans ${block.card} but does not source it`,
        )
      }
      for (const src of day.sources) {
        assert.ok(
          day.plan.some(b => b.card === src.chapter),
          `${day.id} sources ${src.chapter} but does not plan it`,
        )
      }
    }
  })

  it('schedules no labs — the lab exam was sat on 13 Oct', () => {
    // lab4–lab8 were the 13 Oct exam's scope and the exam is sat. Nothing
    // schedules a lab now: the four written papers own every remaining day,
    // and a lab creeping back in would eat time it cannot spare.
    for (const day of DAYS)
      for (const src of day.sources)
        assert.ok(
          !src.chapter.startsWith('lab'),
          `${day.id} schedules ${src.subject}/${src.chapter} — the lab exam is sat, labs are out of the schedule`,
        )
  })

  it('sliced sources have a step range inside the chapter', () => {
    for (const day of DAYS) {
      for (const src of day.sources) {
        const sliced = src.from !== undefined || src.to !== undefined
        if (!sliced) continue
        const md = readFileSync(chapterPath(src.subject, src.chapter), 'utf8')
        const n = parseChapter(md).steps.length
        const from = src.from ?? 0
        const to = src.to ?? n
        assert.ok(Number.isInteger(from) && Number.isInteger(to), `${day.id}: range must be integers`)
        assert.ok(from >= 0 && to <= n && from < to, `${day.id}: range [${from},${to}) outside 0..${n} of ${src.chapter}`)
      }
    }
  })

  it('slices of the same chapter never overlap', () => {
    // Rewritten 2026-10-13: the old version demanded a chapter's slices tile
    // it exactly, 0..n, gap-free. That is unverifiable here — days are added
    // to config one at a time (only today's entry exists), so
    // a chapter's later slices are not in the array when its first one is,
    // and every honest slice would fail. Coverage and the deliberate cuts
    // live in the wiki schedule; what config can still guarantee is that two
    // slices present at once never repeat a step.
    const ranges = new Map()
    for (const day of DAYS)
      for (const src of day.sources) {
        if (src.from === undefined && src.to === undefined) continue
        const key = `${src.subject}/${src.chapter}`
        if (!ranges.has(key)) ranges.set(key, [])
        ranges.get(key).push({ from: src.from ?? 0, to: src.to, day: day.id })
      }
    for (const [key, rs] of ranges) {
      const md = readFileSync(chapterPath(...key.split('/')), 'utf8')
      const n = parseChapter(md).steps.length
      for (const r of rs) if (r.to === undefined) r.to = n
      rs.sort((a, b) => a.from - b.from)
      for (let i = 1; i < rs.length; i++)
        assert.ok(
          rs[i].from >= rs[i - 1].to,
          `${key}: ${rs[i].day} [${rs[i].from},${rs[i].to}) overlaps ${rs[i - 1].day} [${rs[i - 1].from},${rs[i - 1].to})`,
        )
    }
  })
})

describe('the subjects', () => {
  // 2026-12-17: the corpus was wiped again — no tabs, no cards — so the only
  // rule left is that the dead midterms container never comes back with them.
  it('are empty again, with no midterms left', () => {
    assert.deepEqual(SUBJECTS.map(s => s.id), [])
    assert.ok(!SUBJECTS.some(s => s.id === 'midterms'), 'the midterms subject must be gone')
  })

  it('every subject has a CHAPTERS key to hold its cards', () => {
    for (const s of SUBJECTS) assert.ok(Array.isArray(CHAPTERS[s.id]), `${s.id} needs a CHAPTERS entry`)
    for (const key of Object.keys(CHAPTERS)) assert.ok(SUBJECTS.some(s => s.id === key), `CHAPTERS.${key} has no subject`)
  })

  it('gives every day a short label for the list', () => {
    for (const day of DAYS) {
      assert.ok(day.shortLabel, `${day.id} needs a shortLabel (the date shown in the list)`)
      assert.match(day.shortLabel, /^\d{1,2} [A-Z][a-z]{2}$/, `${day.id}.shortLabel should read like "20 Oct"`)
    }
  })

  it('opens the day that the default points at when one is set', () => {
    if (DEFAULTS.day === null || DEFAULTS.day === undefined) return
    const day = DAYS.find(d => d.id === DEFAULTS.day)
    assert.ok(day, `DEFAULTS.day "${DEFAULTS.day}" is not in DAYS`)
    // The landing day must hold what it needs — normally two cards or more.
    // Since 2026-11-01 a day may be a single whole-paper page: dweb is the
    // entire WEB exam condensed into one sitting, so one source is complete.
    assert.ok(day.sources.length >= 1, 'the day must hold everything it needs')
  })
})

describe('a day actually resolves to material', () => {
  // The whole promise of a day entry is "open it and everything for today is
  // inside". These read the real files, so a day that 404s or parses to nothing
  // fails here rather than on the page.
  for (const day of DAYS) {
    it(`${day.id} parses to steps with Q&A`, () => {
      let totalSteps = 0
      let totalQuestions = 0
      for (const src of day.sources) {
        const md = readFileSync(chapterPath(src.subject, src.chapter), 'utf8')
        const { steps } = parseChapter(md)
        assert.ok(steps.length > 0, `${day.id}: ${src.chapter} parsed to no steps`)
        totalSteps += steps.length
        for (const s of steps) totalQuestions += s.questions.length
      }
      assert.ok(totalSteps > 0, `${day.id} has no steps`)
      assert.ok(totalQuestions > 0, `${day.id} has no questions`)
    })
  }
})

describe('DataService.loadDay', () => {
  it('concatenates source chapters in config order', async () => {
    const ds = new DataService()
    // Stub the per-chapter fetch: loadDay composes chapters, it does not parse.
    ds.loadChapter = async (subject, chapter) => [{ title: `${subject}/${chapter}`, content: [], questions: [] }]

    const steps = await ds.loadDay({
      sources: [
        { subject: 'pr', chapter: 'ch2' },
        { subject: 'pr', chapter: 'ch3' },
      ],
    })

    assert.deepEqual(steps.map(s => s.title), ['pr/ch2', 'pr/ch3'])
  })

  it('returns an empty list rather than throwing for a sourceless day', async () => {
    const ds = new DataService()
    ds.loadChapter = async () => [{ title: 'x', content: [], questions: [] }]
    assert.deepEqual(await ds.loadDay({ sources: [] }), [])
  })

  it('slices a source to its from/to step range', async () => {
    const ds = new DataService()
    ds.loadChapter = async () => ['a', 'b', 'c', 'd', 'e'].map(title => ({ title, content: [], questions: [] }))

    const steps = await ds.loadDay({
      sources: [
        { subject: 'os', chapter: 'ch5', from: 1, to: 3 },
        { subject: 'os', chapter: 'ch5', from: 3 },
      ],
    })

    // Half-open, and a missing `to` runs to the end — so two days sharing a
    // chapter tile it exactly rather than overlapping.
    assert.deepEqual(steps.map(s => s.title), ['b', 'c', 'd', 'e'])
  })

  it('clamps an out-of-range slice instead of returning nothing', async () => {
    // A stale index should shorten the day, not blank it: an empty page is a
    // silent failure the reader has no way to distinguish from "no content".
    const ds = new DataService()
    ds.loadChapter = async () => ['a', 'b'].map(title => ({ title, content: [], questions: [] }))

    const high = await ds.loadDay({ sources: [{ subject: 'os', chapter: 'ch5', from: 5, to: 9 }] })
    assert.deepEqual(high, [], 'a slice past the end is empty but valid')

    const reversed = await ds.loadDay({ sources: [{ subject: 'os', chapter: 'ch5', from: 3, to: 1 }] })
    assert.deepEqual(reversed, [], 'a reversed range collapses rather than throwing')
  })

  it('treats a source with no range as the whole chapter', async () => {
    const ds = new DataService()
    ds.loadChapter = async () => ['a', 'b'].map(title => ({ title, content: [], questions: [] }))
    const steps = await ds.loadDay({ sources: [{ subject: 'os', chapter: 'ch5' }] })
    assert.equal(steps.length, 2)
  })

  it('propagates a failing source so the caller can show a retry', async () => {
    const ds = new DataService()
    ds.loadChapter = async (subject) => {
      if (subject === 'missing') throw new Error('HTTP 404')
      return [{ title: 'ok', content: [], questions: [] }]
    }
    await assert.rejects(
      () => ds.loadDay({ sources: [{ subject: 'pr', chapter: 'ch2' }, { subject: 'missing', chapter: 'ch1' }] }),
      /HTTP 404/,
    )
  })
})
