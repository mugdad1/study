#!/usr/bin/env node
// tools/weights.mjs — re-measure chapter weights after a rebuild.
//
// Method:
//   weight = words x density penalty, density = words per structural unit.
// Structural unit = a `##`/`###` heading line + a numbered list item
//   (`1. ` / `1)`).
// The penalty is a simple linear fit over a published table:
//   penalty(d) = 1.08 + 0.00325 * d
// A rebuilt chapter gets its weight from this one formula, so old and new
// numbers stay on the same scale.
//
// Usage: node tools/weights.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { parseChapter } from '../js/parser.js'

const penalty = d => 1.08 + 0.00325 * d

const SUBJECTS = ['sec', 'web', 'os']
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
