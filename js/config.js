// ─── Subjects ───
// Each subject gets its own tab and its own cards. Add one entry here plus a
// matching CHAPTERS key to create a subject.
export const SUBJECTS = []

// A day names the tab it opens under with its own `subject` field. A day that
// sources more than one course cannot pick one, so it falls back to the first
// tab (DAY_SUBJECT). Only reached once DAYS is non-empty — a bare visit lands
// on DEFAULTS.subject.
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
//   marks   optional — what the card is worth in a paper
//   exam    optional — which paper the marks belong to
//   pass    fraction of questions that counts as "you have this"
//
// Every subject has a key even while empty, so a card only needs a file plus
// one line to exist.
export const CHAPTERS = {}

// ─── Exam dates ───
// Empty by default. While there are no papers, check.sh allows a single-course
// day only inside EXAM_RUNUP of a paper in EXAMS; otherwise it must be flagged
// `light: true` or carry a second course.
export const EXAMS = {}
export const EXAM_RUNUP = 5

// ─── Study days ───
//
// A day composes cards: `sources` are concatenated in order into one page,
// `plan` is the run sheet shown at the top.
//
// Day ids start with "d"; card ids never do, so progress and quiz keys can
// never collide. The gate and tests accept an empty list, so the repo stays
// runnable and green when nothing is scheduled.
//
// Adding one back: it composes cards by whole file or by step range
// (`from`/`to`), and each step range reads out of the same markdown, so a day
// and its cards cannot drift. `light: true` is the explicit single-course flag
// the gate accepts while EXAMS is empty.
export const DAYS = []

export const DEFAULTS = {
  subject: null,
  // No dated entry to land on, so a bare visit opens the subject page.
  day: null,
}
