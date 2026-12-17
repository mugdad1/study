// @ts-check
import { parseChapter } from './parser.js'

function getBase() {
  const loc = window.location.href
  if (loc.startsWith('file://')) {
    return loc.substring(0, loc.lastIndexOf('/') + 1)
  }
  return ''
}

function fetchFile(url) {
  return fetch(url).then(res => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res.text()
  })
}

export class DataService {
  /**
   * Load and parse a chapter markdown file.
   * @param {string} subject
   * @param {string} chapterId
   * @returns {Promise<Array<{ title: string, content: string[], questions: Array<{ q: string, options: string[], answer: string | number }> }>>}
   */
  async loadChapter(subject, chapterId) {
    const base = getBase()
    const isLab = chapterId.startsWith('lab')
    const dir = isLab ? 'lab' : 'theory'
    const url = `${base}subjects/${subject}/${dir}/${chapterId}.md`
    const md = await fetchFile(url)
    const { steps } = parseChapter(md)
    return steps
  }

  /**
   * Load every chapter a day is made of, in config order, as one flat step
   * list. Steps are concatenated rather than merged, so a day that spans two
   * chapters still walks in reading order and each source's Q&A stays with it.
   *
   * A source may carry `from`/`to` — a half-open step range — to hand one
   * chapter to two different days. Only the step list is sliced, never the
   * file, so both days read straight out of the same markdown and neither
   * can drift. Out-of-range values are clamped rather than thrown: a stale
   * index should shorten the page, not blank it.
   * @param {{ sources: Array<{ subject: string, chapter: string, from?: number, to?: number }> }} day
   * @returns {Promise<Array<{ title: string, content: string[], questions: Array<{ q: string, options: string[], answer: string | number }> }>>}
   */
  async loadDay(day) {
    const steps = []
    for (const src of day.sources) {
      const chapterSteps = await this.loadChapter(src.subject, src.chapter)
      // Each step remembers the card it came from. The day page needs it to
      // title the step ("SEC L1 · The ask") and to score a quiz per card
      // instead of per day, so mastery can be tracked where the marks are.
      for (const s of chapterSteps) s.card = src.chapter
      if (src.from === undefined && src.to === undefined) {
        steps.push(...chapterSteps)
        continue
      }
      const from = Math.max(0, Math.min(src.from ?? 0, chapterSteps.length))
      const to = Math.max(from, Math.min(src.to ?? chapterSteps.length, chapterSteps.length))
      steps.push(...chapterSteps.slice(from, to))
    }
    return steps
  }
}
