#!/usr/bin/env bash
# scripts/check.sh — self-check for this vibecoded repo.
# The agent runs this before every commit/push. No npm, no new deps.
# Checks: unit tests, zero CDN refs, config<->files in sync,
# chapters parse with Q&A, SW SHELL entries exist, no personal content.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJ_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJ_ROOT"

FAIL=0
say()  { printf '%s\n' "$1"; }
fail() { printf 'FAIL: %s\n' "$1"; FAIL=1; }

say "== 1/6 unit tests =="
# Globbed, not listed: a hardcoded file list silently skips any new test file.
# shellcheck disable=SC2086
node --test test/*.test.js > /tmp/study-check-tests.log 2>&1 \
  && tail -n 7 /tmp/study-check-tests.log \
  || { fail "unit tests failed (see /tmp/study-check-tests.log)"; tail -n 15 /tmp/study-check-tests.log; }

say "== 2/6 zero CDN refs (offline-first) =="
# Deliberate, documented exception: data/streams.json is NOT scanned. It holds
# live radio/reciter stream URLs, which cannot be offline by definition. Keeping
# them in one data file — outside every scanned path — makes the exception
# visible instead of smuggling URLs past the grep. The synthesised sounds in
# js/sounds.js stay fully offline and keep working when those streams are gone.
if rg -n "cdn\.jsdelivr|cdnjs|https?://" js/ index.html sw.js css/style.css > /tmp/study-check-cdn.log 2>&1; then
  fail "CDN/absolute-URL refs found:"; cat /tmp/study-check-cdn.log
else
  say "ok: no CDN refs"
fi

say "== 3/6 config <-> chapter files in sync =="
node -e "
import('./js/config.js').then(async cfg => {
  const fs = await import('fs');
  let bad = 0;
  for (const [subj, chs] of Object.entries(cfg.CHAPTERS)) {
    for (const ch of chs) {
      const dir = ch.id.startsWith('lab') ? 'lab' : 'theory';
      const p = 'subjects/' + subj + '/' + dir + '/' + ch.id + '.md';
      if (!fs.existsSync(p)) { console.log('MISSING FILE for config entry: ' + p); bad = 1; }
    }
  }
  // reverse: stray .md files not registered
  const { execSync } = await import('child_process');
  // Every markdown file under subjects/, not just ch*/lab*: the corpus is
  // card-based since 2026-10-20, and a glob that only matched ch*/lab*
  // would stop seeing half of it.
  const files = execSync('ls subjects/*/*/*.md 2>/dev/null || true').toString().trim().split('\n').filter(Boolean);
  const known = new Set();
  for (const [subj, chs] of Object.entries(cfg.CHAPTERS))
    for (const ch of chs) known.add('subjects/' + subj + '/' + (ch.id.startsWith('lab') ? 'lab' : 'theory') + '/' + ch.id + '.md');
  for (const f of files)
    if (!known.has(f)) { console.log('UNREGISTERED FILE (not in config): ' + f); bad = 1; }

  // Step counts, so a day that slices a chapter can be checked against the
  // chapter it slices. Parsed once per chapter, lazily.
  const { parseChapter } = await import('./js/parser.js');
  const stepCounts = new Map();
  const stepCountOf = (subj, chId) => {
    const key = subj + '/' + chId;
    if (!stepCounts.has(key)) {
      const dir = chId.startsWith('lab') ? 'lab' : 'theory';
      const md = fs.readFileSync('subjects/' + subj + '/' + dir + '/' + chId + '.md', 'utf8');
      stepCounts.set(key, parseChapter(md).steps.length);
    }
    return stepCounts.get(key);
  };

  // A day is only as real as the chapters it composes. Without this, a day
  // pointing at a deleted or renamed chapter would pass CI and 404 at runtime.
  for (const day of cfg.DAYS || []) {
    if (!day.id || !Array.isArray(day.sources) || !day.sources.length) {
      console.log('DAY MISSING id/sources: ' + JSON.stringify(day)); bad = 1; continue;
    }
    if (!/^d/.test(day.id)) { console.log('DAY id must start with "d" (separates it from chapter ids): ' + day.id); bad = 1; }
    // The course of a card, which is what the mix rule is about. Two courses
    // in a day is checked on the card's own course field and not on the
    // directory it happens to sit in — 2026-11-12 the subjects are pr, web,
    // sec and os again, and a card's course still comes from the card.
    const courseOf = src => {
      const chs = (cfg.CHAPTERS && cfg.CHAPTERS[src.subject]) || [];
      const card = chs.find(c => c.id === src.chapter);
      return (card && card.course ? card.course : src.subject).toLowerCase();
    };
    const courses = day.sources.map(courseOf);

    // Two courses every day — the exceptions (2026-10-13): a practice paper
    // is a sitting over one course, inside EXAM_RUNUP days of a paper that
    // course may have the day alone, and a day flagged 'light' in config is
    // a deliberate single-block restart night (2026-10-18). The four
    // papers close in sequence (EXAMS in config.js), and the last days
    // before each are single-course on purpose. Outside those windows
    // the mix rule still binds.
    const practiceOnly = day.sources.every(s => /^quiz/.test(s.chapter));
    const soloOK = day.light || day.sources.every(s => {
      const exam = cfg.EXAMS && cfg.EXAMS[courseOf(s)];
      if (!exam || !day.date) return false;
      const gap = (new Date(exam) - new Date(day.date)) / 864e5;
      return gap >= 0 && gap <= cfg.EXAM_RUNUP;
    });
    if (day.sources.length < 2 && !practiceOnly && !soloOK) {
      console.log('DAY ' + day.id + ' is single-course and not inside an exam run-up: ' + JSON.stringify(day.sources)); bad = 1;
    }
    if (day.sources.length > 1 && new Set(courses).size < 2 && !soloOK) {
      console.log('DAY ' + day.id + ' has several cards but only one course, outside an exam run-up: ' + JSON.stringify(day.sources)); bad = 1;
    }
    // A day must plan its work: the run sheet is the session.
    if (!Array.isArray(day.plan) || !day.plan.length) {
      console.log('DAY ' + day.id + ' has no plan (the run sheet is what the day page opens with)'); bad = 1;
    } else {
      for (const block of day.plan) {
        if (!block.card || !block.minutes || !block.do) {
          console.log('DAY ' + day.id + ' has an incomplete plan block: ' + JSON.stringify(block)); bad = 1;
        } else if (!day.sources.some(s => s.chapter === block.card)) {
          console.log('DAY ' + day.id + ' plans a card it does not source: ' + block.card); bad = 1;
        }
      }
      for (const src of day.sources) {
        if (!day.plan.some(b => b.card === src.chapter)) {
          console.log('DAY ' + day.id + ' sources a card that is not in the plan: ' + src.chapter); bad = 1;
        }
      }
    }
    for (const src of day.sources) {
      // The OS lab exam was sat Tue 13 Oct. Labs are history: nothing
      // schedules them any more — the four written papers own every
      // remaining day, and a lab creeping back in would eat time the
      // schedule cannot spare.
      if (src.chapter.startsWith('lab')) {
        console.log('DAY ' + day.id + ' schedules ' + src.subject + '/' + src.chapter + ' — the lab exam is sat, labs are out of the schedule'); bad = 1;
      }
      const dir = src.chapter.startsWith('lab') ? 'lab' : 'theory';
      const p = 'subjects/' + src.subject + '/' + dir + '/' + src.chapter + '.md';
      if (!fs.existsSync(p)) { console.log('DAY ' + day.id + ' references missing file: ' + p); bad = 1; }
      if (!cfg.CHAPTERS[src.subject] || !cfg.CHAPTERS[src.subject].some(c => c.id === src.chapter)) {
        console.log('DAY ' + day.id + ' references unregistered chapter: ' + src.subject + '/' + src.chapter); bad = 1;
      }
      // A sliced source is only correct if the range lands inside the chapter.
      // Out of bounds would silently yield an empty day at runtime, which is
      // worse than a day that fails to build.
      if (src.from !== undefined || src.to !== undefined) {
        const n = stepCountOf(src.subject, src.chapter);
        const from = src.from ?? 0, to = src.to ?? n;
        if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to > n || from >= to) {
          console.log('DAY ' + day.id + ' has bad step range on ' + src.subject + '/' + src.chapter + ': [' + from + ',' + to + ') of ' + n); bad = 1;
        }
      }
    }
  }
  process.exit(bad);
})" || fail "config/files out of sync"

say "== 4/6 chapters parse and concept steps have Q&A =="
node -e "
import('./js/parser.js').then(async m => {
  const fs = await import('fs');
  const { execSync } = await import('child_process');
  const files = execSync('ls subjects/*/*/*.md 2>/dev/null || true').toString().trim().split('\n').filter(Boolean);
  let bad = 0;
  for (const f of files) {
    const md = fs.readFileSync(f, 'utf8');
    let r;
    try { r = m.parseChapter(md); } catch (e) { console.log('PARSE ERROR ' + f + ': ' + e.message); bad = 1; continue; }
    if (!r.steps.length) { console.log('NO STEPS: ' + f); bad = 1; continue; }
    // concept steps = ## headings that are not summary/takeaway/review/exam/try/case/key
    for (const s of r.steps) {
      const t = s.title.toLowerCase();
      if (/summary|takeaway|review|exam practice|try now|case stud|key take/.test(t)) continue;
      if (!s.questions.length) { console.log('STEP WITHOUT Q&A in ' + f + ': ' + s.title); bad = 1; }
    }
  }
  console.log(files.length + ' files checked');
  process.exit(bad);
})" || fail "chapter Q&A check failed"

say "== 5/6 SW SHELL entries exist =="
node -e "
import('fs').then(fs => {
  const sw = fs.readFileSync('sw.js', 'utf8');
  const entries = [...sw.matchAll(/'(\/[^']+)'/g)].map(x => x[1]).filter(p => !p.endsWith('/'));
  let bad = 0;
  for (const p of entries) {
    const local = '.' + p;
    if (!fs.existsSync(local)) { console.log('MISSING SHELL FILE: ' + p); bad = 1; }
  }
  console.log(entries.length + ' shell entries checked');
  process.exit(bad);
})" || fail "SW shell check failed"

say "== 6/6 no personal content in coursework =="
# Personal notes live in a SEPARATE private repo, deliberately outside this
# tree, so they can never be committed, indexed, or rendered by the study app.
#
# This check is deliberately STRUCTURAL. It does not grep for any sensitive
# word or phrase, because a list of those words inside a committed script is
# itself a leak - it would republish in plain text the exact vocabulary the
# private repo exists to keep out. It matches on *shape* instead: a personal/
# tree, personal-note headings, a personal: frontmatter key, or a file sitting
# outside subjects/.
node -e "
import('fs').then(async fs => {
  const { execSync } = await import('child_process');
  const path = await import('path');
  let bad = 0;
  const flag = m => { console.log(m); bad = 1; };

  // 1. The personal/ tree must not exist here at all.
  for (const p of ['personal', 'subjects/personal', 'docs/personal'])
    if (fs.existsSync(p)) flag('PERSONAL TREE in coursework repo: ' + p + '/');

  // 2. No coursework file may carry a personal-note marker.
  const files = execSync('ls subjects/*/*/*.md 2>/dev/null || true').toString().trim().split('\n').filter(Boolean);
  const shape = [
    /^#{1,6}\\s*personal\\b/im,          // a '## Personal' heading
    /^#{1,6}\\s*(my )?(diary|journal)\\b/im,
    /^personal\\s*:/im,                   // frontmatter key
    /<!--\\s*personal\\b/im,
  ];
  for (const f of files) {
    const md = fs.readFileSync(f, 'utf8');
    for (const re of shape) if (re.test(md)) flag('PERSONAL-NOTE MARKER in ' + f + ' (matched ' + re + ')');
  }

  // 3. The corpus is intentionally empty after the 2026-11-04 OS paper. When
  // cards return, check 3 (config <-> files) is what proves the glob is not
  // silently missing them.

  console.log(files.length + ' coursework files checked for personal content');
  process.exit(bad);
})" || fail "personal-content guardrail tripped"


if [ "$FAIL" -ne 0 ]; then say "RESULT: FAIL"; exit 1; fi
say "RESULT: ALL CHECKS PASSED"
