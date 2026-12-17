// ─── Subjects ───
// Each course gets its own tab and its own cards. The single `midterms`
// subject was removed 2026-11-12 — it held dated day entries while the papers
// were running, and all four papers have been sat.
// Emptied 2026-12-17: the corpus was deleted again — every card, every
// subject tab. A subject comes back by adding one line here plus its CHAPTERS
// key.
export const SUBJECTS = []

// A day names the tab it opens under with its own `subject` field. A day that
// sources more than one course cannot pick one, so it falls back to the first
// tab (DAY_SUBJECT). Only reached once DAYS is non-empty again — a bare visit
// lands on DEFAULTS.subject.
export const DAY_SUBJECT = SUBJECTS[0]?.id ?? null

// ─── Cards ───
//
// One card = one topic, small enough to finish in a sitting.
//
// Fields:
//   id      filename stem, also the localStorage key prefix
//   num     sort key only
//   course  short course code, used by the exam run-up rule
//   name    short name in the run sheet
//   title   full title
//   type    computation | construction | discrimination
//   marks   optional — what the card is worth in a paper (unused while there
//           is no paper to weigh it against)
//   exam    optional — which paper the marks belong to (same)
//   pass    fraction of questions that counts as "you have this"
//
// Every subject has a key even while empty, so a card only needs a file plus
// one line to exist, and check.sh 3/6 can see both directions.
export const CHAPTERS = {}

// ─── Exam dates ───
// Empty, and staying empty while there are no papers: *"i dont want exam i
// just study i have no exams now"* (2026-11-12). Consequence for whoever
// schedules days later — check.sh 3/6 allows a single-course day only inside
// EXAM_RUNUP of a paper in EXAMS, so with this empty a one-course day must be
// flagged `light: true` (the explicit single-course flag) or carry a second
// course (or carry an explicit `light: true` flag).
export const EXAMS = {}
export const EXAM_RUNUP = 5

// ─── Study days ───
//
// A day composes cards: `sources` are concatenated in order into one page,
// `plan` is the run sheet shown at the top.
//
// Day ids start with "d"; card ids never do, so progress and quiz keys can
// never collide.
//
// Empty since 2026-12-14: the working tree
// carries only the cards now. The gate and the tests both accept an empty
// list, so the repo stays runnable and green when nothing is scheduled.
//
// Adding one back: it composes cards by whole file or by step range
// (`from`/`to`), and each step range reads out of the same markdown, so a day
// and its cards cannot drift. `light: true` is the explicit single-course flag
// the gate accepts while EXAMS is empty.
export const DAYS = []

export const DEFAULTS = {
  subject: 'pr',
  // No dated entry to land on, so a bare visit opens the subject page.
  day: null,
}
