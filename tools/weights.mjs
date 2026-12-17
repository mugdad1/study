#!/usr/bin/env node
// tools/weights.mjs — re-measure chapter weights after a rebuild.
//
// Method, as documented in the wiki's midterm-plan § The weights:
//   weight = words x density penalty, density = words per structural unit.
// Structural unit = a `##`/`###` heading line + a numbered list item
//   (`1. ` / `1)`), which is the count the 2026-10-09 published table used
//   (verified line-for-line against 11 rows of that table: words exact,
//   units exact).
// The penalty itself was never written down. It is recalibrated here from
// the published table by least squares over all 32 of its rows:
//   penalty(d) = 1.08 + 0.00325 * d
// which reproduces every published weight within 0.3 units (table precision
// is 0.1; worst row +0.28). Stated openly rather than guessed in silence:
// a rebuilt chapter gets its weight from this one formula, so old and new
// numbers are on the same scale.
//
// Usage: timeout 300 nix shell nixpkgs#nodejs -c node tools/weights.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { parseChapter } from '../js/parser.js'

const penalty = d => 1.08 + 0.00325 * d

const SUBJECTS = ['sec', 'web', 'os', 'pr']
const rows = []
for (const subj of SUBJECTS) {
  const dir = `subjects/${subj}/theory`
  if (!existsSync(dir)) continue
  for (const f of readdirSync(dir).filter(n => n.endsWith('.md')).sort()) {
    const text = readFileSync(`${dir}/${f}`, 'utf8')
    const words = text.split(/\s+/).filter(Boolean).length
    const headings = (text.match(/^#{2,3} .*/gm) || []).length
    const numbered = (text.match(/^\d+[.)] /gm) || []).length
    const units = headings + numbered
    const density = units ? words / units : words
    const weight = Math.round(words * penalty(density)) / 1000
    let steps = 0
    try { steps = parseChapter(text).steps.length } catch { steps = -1 }
    rows.push({ subj, ch: f.replace(/\.md$/, ''), words, units, density: Math.round(density), weight, steps })
  }
}
const pad = (s, n) => String(s).padEnd(n)
console.log(pad('subject', 8) + pad('chapter', 18) + pad('words', 8) + pad('units', 7) + pad('w/unit', 8) + pad('steps', 7) + 'weight')
const totals = {}
for (const r of rows) {
  console.log(pad(r.subj, 8) + pad(r.ch, 18) + pad(r.words.toLocaleString('en-US'), 8) + pad(r.units, 7) + pad(r.density, 8) + pad(r.steps, 7) + r.weight.toFixed(1))
  totals[r.subj] = (totals[r.subj] || 0) + r.weight
}
console.log('\nper-subject totals:')
for (const [s, t] of Object.entries(totals)) console.log(`  ${s}: ${t.toFixed(1)}`)
