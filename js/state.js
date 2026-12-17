// @ts-check

export class AppState {
  constructor() {
    this.reset()
  }

  reset() {
    this._subject = ''
    this._chapter = null
    this._stepIndex = 0
    this._chapters = []
    this._steps = null
    this._title = ''
    this._doneCache = null
    this._doneKey = ''
  }

  get subject() { return this._subject }
  get chapter() { return this._chapter }
  get stepIndex() { return this._stepIndex }
  get chapters() { return this._chapters }
  get title() { return this._title }
  get steps() { return this._steps || [] }

  get currentChapter() {
    return this._chapters.find(c => c.id === this._chapter) || null
  }

  get currentStep() {
    return this.steps[this._stepIndex] || null
  }

  get stepCount() { return this.steps.length }

  setSubject(id) { this._subject = id }

  loadIndex(data) {
    this._chapters = data.chapters || []
    this._title = data.title || ''
  }

  setChapter(id) {
    this._chapter = id
    this._stepIndex = 0
    this._doneCache = null
    this._doneKey = ''
  }

  loadSteps(steps) {
    this._steps = steps || []
  }

  setStepIndex(i) {
    if (i >= 0 && i < this.steps.length) {
      this._stepIndex = i
    }
  }

  /* ─── progress ─── */

  _makeKey() {
    return `${this._subject}-${this._chapter}-done`
  }

  getDone() {
    const key = this._makeKey()
    if (this._doneCache && this._doneKey === key) return this._doneCache
    try {
      this._doneCache = new Set(JSON.parse(localStorage.getItem(key)) || [])
      this._doneKey = key
    } catch {
      this._doneCache = new Set()
      this._doneKey = key
    }
    return this._doneCache
  }

  _persist() {
    localStorage.setItem(this._makeKey(), JSON.stringify([...this._doneCache]))
  }

  isDone(index) {
    return this.getDone().has(index)
  }

  toggleDone(index) {
    const done = this.getDone()
    if (done.has(index)) done.delete(index)
    else done.add(index)
    this._persist()
  }

  /* ─── Notes ─── */

  static _notesKey = 'user-notes'

  static getNotes() {
    try {
      return JSON.parse(localStorage.getItem(AppState._notesKey)) || {}
    } catch { return {} }
  }

  static getNote(subject, chapter, step) {
    const notes = AppState.getNotes()
    return notes[`${subject}-${chapter}-${step}`] || ''
  }

  static setNote(subject, chapter, step, text) {
    const notes = AppState.getNotes()
    const key = `${subject}-${chapter}-${step}`
    if (text.trim()) notes[key] = text
    else delete notes[key]
    localStorage.setItem(AppState._notesKey, JSON.stringify(notes))
  }

  static hasNote(subject, chapter, step) {
    return !!AppState.getNote(subject, chapter, step)
  }

  /* ─── mastery ─── */

  // A card is **solid** when it has been answered correctly from memory on
  // two different days. Anything else is **open**, and open cards come back
  // tomorrow. The record is per card, per day:
  //   { [cardId]: { '2026-10-20': { right, total } } }
  // This is the whole point of the method made visible: no step counter, no
  // streak, no score to lose — a number that only moves when you actually
  // recall something, and that maps to marks.
  static _masteryKey = 'mastery'

  static getMastery() {
    try {
      return JSON.parse(localStorage.getItem(AppState._masteryKey)) || {}
    } catch { return {} }
  }

  static setMastery(data) {
    try {
      localStorage.setItem(AppState._masteryKey, JSON.stringify(data))
    } catch { /* private mode */ }
  }

  /** Record one quiz attempt on a card, for one day. */
  static recordAttempt(cardId, right, total, dateStr) {
    if (!cardId || !total) return
    const all = AppState.getMastery()
    const card = all[cardId] || (all[cardId] = {})
    card[dateStr] = { right, total }
    AppState.setMastery(all)
  }

  /** The state of a card: 'new' (never attempted), 'open' (attempted, not yet
   *  solid) or 'solid' (passed on two different days).
   *
   *  `passMark` is the fraction of questions that counts as "you have this
   *  card". It is declared per card, because a card is a topic and not a
   *  paper: 8 of 11 on a recall card is knowing the topic, while a cipher
   *  computed wrongly is simply wrong. The second day is what proves it. */
  static cardStatus(cardId, passMark = 0.8) {
    const card = AppState.getMastery()[cardId]
    if (!card) return { state: 'new', passes: 0, last: null, passMark, needed: 0 }
    const days = Object.keys(card).sort()
    let passes = 0
    for (const d of days) {
      const r = card[d]
      if (r && r.total && r.right / r.total >= passMark) passes++
    }
    const lastDate = days.length ? days[days.length - 1] : null
    const last = lastDate ? card[lastDate] : null
    const state = passes >= 2 ? 'solid' : (days.length ? 'open' : 'new')
    const lastTotal = last ? last.total : 0
    const needed = lastTotal ? Math.ceil(passMark * lastTotal) : 0
    return { state, passes, last, days: days.length, lastDate, passMark, needed }
  }

  /** Marks that are solid for a course, and the course's total so far. */
  static courseReadiness(cards, examTotal = 20) {
    let solid = 0
    let total = 0
    for (const c of cards) {
      total += c.marks || 0
      if (AppState.cardStatus(c.id, c.pass ?? 0.8).state === 'solid') solid += c.marks || 0
    }
    return { solid, total, examTotal }
  }
}
