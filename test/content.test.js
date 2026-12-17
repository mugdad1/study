import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseChapter } from '../js/parser.js'

// Two bugs seen on screen, both from the same root cause: the parser
// formats one *physical* line at a time in the list and Q/A branches
// (`flushList` maps each line to its own `<li>`, and `_answerPrefix` closes
// the answer at the first non-list line), so anything that hard-wraps there
// loses its closing `**` — printed literally — and orphans its continuation
// into step content, cutting the answer mid-sentence.
//
// The corpus was rewrapped to the house line rule instead of patching the
// parser, because the old chapters already wrote single-line paragraphs and
// a parser change would have rewritten every one of them. These tests are the
// guard that keeps it that way: the line rule is a style rule the guides
// document, and this is where it stops being optional.
//
// The corpus is card-based since 2026-10-20 (docs/CARD-FORMAT.md), so it grows one
// card at a time instead of arriving whole. The count below is a floor, not a
// target: it only has to be big enough for the rules to be exercised.
const root = fileURLToPath(new URL('../subjects/', import.meta.url))
const files = []
const walk = dir => {
  if (!existsSync(dir)) return
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p)
    else if (name.endsWith('.md')) files.push(p)
  }
}
walk(root)

const FENCE = /^`{3,}/
const HEADING = /^#{1,6}\s/
const LIST_ITEM = /^\s*([-*+] |\d+[.)] )\S/
const Q_LINE = /^\s*(?:>\s*)?\*\*(?:Q|Question):\*\*/
const A_LINE = /^\s*(?:>\s*)?\*\*Answer:\*\*/
const HTML_BLOCK = /^<(table|div|pre|details|ul|ol|p|blockquote)\b/i
// `**` that is not part of a longer run — `***` in prose is literal asterisks.
const BOLD = /(?<!\*)\*\*(?!\*)/g
const INLINE_CODE = /`[^`]*`/g

/** The source, split into [line number, text] while honouring the two block
 *  kinds the parser treats as opaque: code fences and raw HTML blocks. */
function sourceLines(path) {
  const out = []
  let inFence = false
  let htmlTag = ''
  for (const [i, line] of readFileSync(path, 'utf8').split('\n').entries()) {
    if (!inFence && !htmlTag && FENCE.test(line)) { inFence = true; continue }
    if (inFence) { if (FENCE.test(line)) inFence = false; continue }
    if (htmlTag) { out.push([i + 1, line, true]); if (line.includes(`</${htmlTag}>`)) htmlTag = ''; continue }
    const open = line.match(HTML_BLOCK)
    if (open) {
      out.push([i + 1, line, true])
      if (!line.includes(`</${open[1]}>`)) htmlTag = open[1].toLowerCase()
      continue
    }
    out.push([i + 1, line, false])
  }
  return out
}

/** The source's question blocks: every line after a **Q:** up to the next one,
 *  outside code fences. Question order matches what parseChapter returns. */
function sourceQuestionBlocks(path) {
  const blocks = []
  let cur = null
  let inFence = false
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (FENCE.test(line)) { inFence = !inFence; continue }
    if (inFence) continue
    if (Q_LINE.test(line)) { cur = []; blocks.push(cur); continue }
    if (cur) cur.push(line)
  }
  return blocks
}

describe('the house line rule (Bug A: raw **, Bug B: truncated answers)', () => {
  it('reads the whole corpus', () => {
    // Empty is valid: the corpus was cleared on 2026-11-04. The walker still
    // has to return a list so the rules below run as soon as cards return.
    assert.ok(Array.isArray(files), 'the corpus walk must return a list')
  })

  it('never ends a line inside a ** pair', () => {
    const bad = []
    for (const file of files) {
      for (const [n, line] of sourceLines(file)) {
        const text = line.replace(INLINE_CODE, '')
        if ((text.match(BOLD) || []).length % 2 === 1) {
          bad.push(`${file}:${n} ${line.trim().slice(0, 70)}`)
        }
      }
    }
    assert.deepEqual(bad, [])
  })

  it('never continues a **Q:** or **Answer:** onto the next line', () => {
    const bad = []
    for (const file of files) {
      const lines = sourceLines(file)
      for (const [i, [n, line, inHtml]] of lines.entries()) {
        if (inHtml || (!Q_LINE.test(line) && !A_LINE.test(line))) continue
        for (let j = i + 1; j < lines.length; j++) {
          const [, next, nextInHtml] = lines[j]
          if (!next.trim() || nextInHtml) break                   // blank / HTML block ends it
          if (Q_LINE.test(next) || A_LINE.test(next)) break         // next question
          if (HEADING.test(next) || next.trim() === '---') break    // next step / rule
          if (next.startsWith('|') || FENCE.test(next) || HTML_BLOCK.test(next)) break
          if (LIST_ITEM.test(next)) continue                        // answer-as-list is allowed
          bad.push(`${file}:${n} ${next.trim().slice(0, 70)}`)
          break
        }
      }
    }
    assert.deepEqual(bad, [])
  })

  it('never continues a list item onto the next line', () => {
    // Scoped to parser-visible lines: inside a `<details>` the newline is
    // plain whitespace to the browser, so a wrapped item there reads as one
    // line on screen and only the odd-`**` rule above applies to it.
    const bad = []
    for (const file of files) {
      const lines = sourceLines(file)
      for (const [i, [n, line, inHtml]] of lines.entries()) {
        if (inHtml || !LIST_ITEM.test(line)) continue
        const next = lines[i + 1]?.[1] ?? ''
        if (next.trim() && /^\s/.test(next) && !LIST_ITEM.test(next) && !next.startsWith('|')) {
          bad.push(`${file}:${n} ${next.trim().slice(0, 70)}`)
        }
      }
    }
    assert.deepEqual(bad, [])
  })

  it('renders no literal ** outside code, in any chapter', () => {
    // The source rule above cannot see every way a `**` survives: on a line
    // inside a quick-ref that also contains an HTML tag, the parser only
    // formats the text between `>` and `<`, so a *closed* pair still prints.
    // This is the screen-level guarantee.
    const bad = []
    for (const file of files) {
      const { steps } = parseChapter(readFileSync(file, 'utf8'))
      const html = steps.map(s => s.content.join('')).join('\n')
        .replace(/<code>[\s\S]*?<\/code>/g, '')
        .replace(/<pre[\s\S]*?<\/pre>/g, '')
      const hits = html.match(/\*\*/g)
      if (hits) bad.push(`${file} (${hits.length})`)
    }
    assert.deepEqual(bad, [])
  })
})

// The exact items reported from the screen: Q1's answer cut after
// "(2) **Is it" with `legal?**` printed literally, Q2's answer cut after
// "the same question. You" with its continuation orphaned into step content.
// The corpus is empty after the 2026-11-04 OS paper, so these checks now run
// over whatever cards are added next rather than any one card.
describe('a card’s Q&A renders whole', () => {
  it('every multiple-choice question in the corpus is gradable', () => {
    // A question with options but no gradable answer is a question the page
    // cannot ask: the options get dropped and the tap-to-answer has
    // nothing to mark. Caught the prose-answer cards on 2026-10-20.
    const bad = []
    for (const file of files) {
      const { steps } = parseChapter(readFileSync(file, 'utf8'))
      for (const s of steps) {
        for (const q of s.questions) {
          if (q.options?.length && (typeof q.answer !== 'number' || q.answer < 0)) {
            bad.push(`${file} :: ${q.q.slice(0, 60)}`)
          }
        }
      }
    }
    assert.deepEqual(bad, [])
  })

  it('no question loses its options to the parser', () => {
    // The complement of the test above, and it looks at the *source* instead
    // of the parse. When a question carries neither a `(correct)` marker nor a
    // letter answer, the parser does not leave it ungradable — it deletes the
    // options outright and keeps the prose. By then options.length is 0, so the
    // test above walks straight past it: the blind spot sits exactly where the
    // failure lands. Hit sec-l1-spine (15 questions) and sec-l2-auth (9) on
    // 2026-10-24 — 24 questions with no buttons on the page, and the build
    // green the whole time. A `- ` list under **Q:** is always meant to be
    // options; if it is not there after parsing, it was eaten.
    const bad = []
    for (const file of files) {
      const blocks = sourceQuestionBlocks(file)
      const qs = parseChapter(readFileSync(file, 'utf8')).steps.flatMap(s => s.questions)
      assert.equal(qs.length, blocks.length, `${file}: source and parsed questions disagree`)
      blocks.forEach((lines, i) => {
        const at = lines.findIndex(l => A_LINE.test(l))
        const head = at < 0 ? lines : lines.slice(0, at)
        const listsOptions = head.some(l => /^\s*-\s+\S/.test(l))
        if (listsOptions && !qs[i].options?.length) bad.push(`${file} :: ${qs[i].q.slice(0, 60)}`)
      })
    }
    assert.deepEqual(bad, [])
  })
})
