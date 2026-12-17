// Reimplementation of scripts/check.sh for a Windows box without bash/rg.
// Exits 1 on any failure, like the real gate.
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { parseChapter } from '../js/parser.js'

let bad = 0
const fail = m => { console.log('FAIL: ' + m); bad = 1 }
const cfg = await import('../js/config.js')

// 2/6 zero CDN / absolute URLs (same file list as check.sh)
const scan = ['js', 'index.html', 'sw.js', 'css/style.css']
const hits = []
const walk = p => {
  const st = fs.statSync(p)
  if (st.isDirectory()) for (const n of fs.readdirSync(p)) walk(path.join(p, n))
  else if (/\.(js|css|html)$/.test(p)) {
    const txt = fs.readFileSync(p, 'utf8')
    txt.split('\n').forEach((l, i) => { if (/https?:\/\/|cdn\.jsdelivr|cdnjs/.test(l)) hits.push(`${p}:${i + 1}: ${l.trim()}`) })
  }
}
for (const s of scan) if (fs.existsSync(s)) walk(s)
if (hits.length) fail('CDN/absolute-URL refs:\n' + hits.join('\n'))
else console.log('ok: no CDN refs')

// 3/6 config <-> files, day rules
const mdFiles = execSync('ls subjects/*/*/*.md 2>/dev/null || true', { shell: 'bash.exe' })
  .toString().trim().split('\n').filter(Boolean)
const known = new Set()
for (const [subj, chs] of Object.entries(cfg.CHAPTERS)) {
  for (const ch of chs) {
    const dir = ch.id.startsWith('lab') ? 'lab' : 'theory'
    const p = `subjects/${subj}/${dir}/${ch.id}.md`
    known.add(p)
    if (!fs.existsSync(p)) fail('MISSING FILE for config entry: ' + p)
  }
}
for (const f of mdFiles) if (!known.has(f)) fail('UNREGISTERED FILE: ' + f)

const stepCounts = new Map()
const stepCountOf = (subj, id) => {
  const k = subj + '/' + id
  if (!stepCounts.has(k)) {
    const md = fs.readFileSync(`subjects/${subj}/theory/${id}.md`, 'utf8')
    stepCounts.set(k, parseChapter(md).steps.length)
  }
  return stepCounts.get(k)
}

for (const day of cfg.DAYS || []) {
  if (!day.id || !Array.isArray(day.sources) || !day.sources.length) { fail('DAY MISSING id/sources: ' + JSON.stringify(day)); continue }
  if (!/^d/.test(day.id)) fail('DAY id must start with d: ' + day.id)
  const courseOf = src => {
    const chs = cfg.CHAPTERS?.[src.subject] || []
    const card = chs.find(c => c.id === src.chapter)
    return (card?.course || src.subject).toLowerCase()
  }
  const courses = day.sources.map(courseOf)
  const soloOK = day.light || day.sources.every(s => {
    const exam = cfg.EXAMS?.[courseOf(s)]
    if (!exam || !day.date) return false
    const gap = (new Date(exam) - new Date(day.date)) / 864e5
    return gap >= 0 && gap <= cfg.EXAM_RUNUP
  })
  if (day.sources.length < 2 && !soloOK) fail(`DAY ${day.id} single-course outside run-up`)
  if (day.sources.length > 1 && new Set(courses).size < 2 && !soloOK) fail(`DAY ${day.id} several cards, one course, outside run-up`)
  if (!Array.isArray(day.plan) || !day.plan.length) fail(`DAY ${day.id} has no plan`)
  else {
    for (const b of day.plan) {
      if (!b.card || !b.minutes || !b.do) fail(`DAY ${day.id} incomplete plan block`)
      else if (!day.sources.some(s => s.chapter === b.card)) fail(`DAY ${day.id} plans a card it does not source: ${b.card}`)
    }
    for (const s of day.sources) if (!day.plan.some(b => b.card === s.chapter)) fail(`DAY ${day.id} sources a card not in the plan: ${s.chapter}`)
  }
  for (const src of day.sources) {
    const p = `subjects/${src.subject}/theory/${src.chapter}.md`
    if (!fs.existsSync(p)) fail(`DAY ${day.id} references missing file: ${p}`)
    if (!cfg.CHAPTERS?.[src.subject]?.some(c => c.id === src.chapter)) fail(`DAY ${day.id} references unregistered chapter: ${src.chapter}`)
    if (src.from !== undefined || src.to !== undefined) {
      const n = stepCountOf(src.subject, src.chapter)
      const from = src.from ?? 0, to = src.to ?? n
      if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to > n || from >= to) fail(`DAY ${day.id} bad step range`)
    }
  }
}
console.log(`ok: config in sync (${mdFiles.length} cards, ${(cfg.DAYS || []).length} days)`)

// 4/6 parse (same parseChapter check.sh runs, so the two gates cannot disagree).
for (const f of mdFiles) {
  const md = fs.readFileSync(f, 'utf8')
  const r = parseChapter(md)
  if (!r.steps.length) fail('NO STEPS: ' + f)
}
console.log('ok: all cards parse')

// 5/6 SW shell entries
const sw = fs.readFileSync('sw.js', 'utf8')
const entries = [...sw.matchAll(/'(\/[^']+)'/g)].map(x => x[1]).filter(p => !p.endsWith('/'))
for (const p of entries) if (!fs.existsSync('.' + p)) fail('MISSING SHELL FILE: ' + p)
console.log(`ok: ${entries.length} sw entries exist`)

// 6/6 personal content
for (const p of ['personal', 'subjects/personal', 'docs/personal']) if (fs.existsSync(p)) fail('PERSONAL TREE: ' + p)
const shape = [/^#{1,6}\s*personal\b/im, /^#{1,6}\s*(my )?(diary|journal)\b/im, /^personal\s*:/im, /<!--\s*personal\b/im]
for (const f of mdFiles) {
  const md = fs.readFileSync(f, 'utf8')
  for (const re of shape) if (re.test(md)) fail(`PERSONAL MARKER in ${f}: ${re}`)
}
// No minimum file count: the corpus may legitimately be empty (it is, since
// 2026-11-12), and check.sh 6/6 has no floor either — the two gates agree.
console.log(`ok: ${mdFiles.length} files clean`)

console.log(bad ? 'RESULT: FAIL' : 'RESULT: ALL CHECKS PASSED')
process.exit(bad)
