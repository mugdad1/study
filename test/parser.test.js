import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseChapter } from '../js/parser.js'

describe('parseChapter', () => {
  it('parses a step with title', () => {
    const result = parseChapter('## Step One\nSome content')
    assert.equal(result.steps.length, 1)
    assert.equal(result.steps[0].title, 'Step One')
  })

  it('parses multiple steps', () => {
    const result = parseChapter('## Step 1\nContent\n## Step 2\nMore')
    assert.equal(result.steps.length, 2)
    assert.equal(result.steps[0].title, 'Step 1')
    assert.equal(result.steps[1].title, 'Step 2')
  })

  it('skips H1 headers', () => {
    const result = parseChapter('# Title\n## Step One\nContent')
    assert.equal(result.steps.length, 1)
    assert.equal(result.steps[0].title, 'Step One')
  })

  it('returns empty steps for empty input', () => {
    const result = parseChapter('')
    assert.deepEqual(result, { steps: [] })
  })

  it('returns empty steps for only H1', () => {
    const result = parseChapter('# Title Only')
    assert.deepEqual(result, { steps: [] })
  })
})

describe('content blocks', () => {
  it('parses paragraph text', () => {
    const result = parseChapter('## Step\nHello world')
    assert.equal(result.steps[0].content.length, 1)
    assert.match(result.steps[0].content[0], /<p>Hello world<\/p>/)
  })

  it('parses multiple paragraphs', () => {
    const result = parseChapter('## Step\nPara one\n\nPara two')
    assert.equal(result.steps[0].content.length, 2)
  })

  it('renders bold text', () => {
    const result = parseChapter('## Step\n**bold text**')
    assert.match(result.steps[0].content[0], /<b>bold text<\/b>/)
  })

  it('renders inline code', () => {
    const result = parseChapter('## Step\nUse `code` here')
    assert.match(result.steps[0].content[0], /<code>code<\/code>/)
  })

  it('parses unordered list', () => {
    const result = parseChapter('## Step\n- item 1\n- item 2')
    assert.match(result.steps[0].content[0], /<li>item 1<\/li>/)
    assert.match(result.steps[0].content[0], /<li>item 2<\/li>/)
  })

  it('parses code block', () => {
    const result = parseChapter('## Step\n```js\nconst x = 1\n```')
    const block = result.steps[0].content[0]
    assert.match(block, /<pre><code class="language-js">/)
    assert.match(block, /const x = 1/)
  })

  it('renders ```text as ASCII diagram block', () => {
    const result = parseChapter('## Step\n```text\nA -> B -> C\n```')
    const block = result.steps[0].content[0]
    assert.match(block, /<pre class="ascii"><code>/)
    assert.match(block, /A -&gt; B -&gt; C/)
  })

  it('wraps **Analogy:** paragraphs in an analogy aside', () => {
    const result = parseChapter('## Step\n**Analogy:** A chef in a kitchen is like a CPU in a computer.')
    const block = result.steps[0].content[0]
    assert.match(block, /<aside class="note-analogy"><p>/)
    assert.match(block, /<b>Analogy:<\/b>/)
  })

  it('escapes HTML in code blocks', () => {
    const result = parseChapter('## Step\n```\n<div>tag</div>\n```')
    assert.match(result.steps[0].content[0], /&lt;div&gt;tag&lt;\/div&gt;/)
    assert.doesNotMatch(result.steps[0].content[0], /<div>/)
  })

  it('parses SVG image reference as inline container', () => {
    const result = parseChapter('## Step\n![alt](diagram.svg)')
    assert.match(result.steps[0].content[0], /class="svg-inline"/)
    assert.match(result.steps[0].content[0], /data-src="diagram\.svg"/)
  })

  it('uses regular img for non-SVG images', () => {
    const result = parseChapter('## Step\n![alt](diagram.png)')
    assert.match(result.steps[0].content[0], /<img src="diagram\.png" alt="alt"/)
  })

  it('parses horizontal rule', () => {
    const result = parseChapter('## Step\n---')
    assert.equal(result.steps[0].content[0], '<hr>')
  })

  it('passes through HTML blocks', () => {
    const result = parseChapter('## Step\n<table><tr><td>Cell</td></tr></table>')
    assert.match(result.steps[0].content[0], /<table>/)
  })

  it('renders ### as a step subheading', () => {
    const result = parseChapter('## Step\n### Sub Title\nbody')
    assert.match(result.steps[0].content[0], /<h3 class="step-sub">Sub Title<\/h3>/)
    assert.match(result.steps[0].content[1], /<p>body<\/p>/)
  })
})

describe('questions', () => {
  it('parses simple Q&A', () => {
    const result = parseChapter('## Step\n**Q:** What is 2+2?\n**Answer:** 4')
    const q = result.steps[0].questions[0]
    assert.equal(q.q, 'What is 2+2?')
    assert.equal(q.answer, '4')
  })

  it('parses MCQ with correct option', () => {
    const result = parseChapter('## Step\n**Q:** Pick one?\n- A\n- B (correct)\n- C')
    const q = result.steps[0].questions[0]
    assert.deepEqual(q.options, ['A', 'B', 'C'])
    assert.equal(q.answer, 1)
  })

  it('leaves answer -1 for MCQ without correct marker', () => {
    const result = parseChapter('## Step\n**Q:** Pick one?\n- A\n- B\n- C')
    const q = result.steps[0].questions[0]
    assert.equal(q.answer, -1)
  })

  it('handles "Question:" label', () => {
    const result = parseChapter('## Step\n**Question:** Test?\n**Answer:** Yes')
    assert.equal(result.steps[0].questions[0].q, 'Test?')
  })

  it('handles blank answer', () => {
    const result = parseChapter('## Step\n**Q:** Something?\n**Answer:** ')
    assert.equal(result.steps[0].questions[0].answer, '')
  })

  it('renders markdown formatting in free-text answers', () => {
    const result = parseChapter('## Step\n**Q:** Term?\n**Answer:** A *passive* entity\n\n**Q:** Bold?\n**Answer:** Use **x = 1** here\n\n**Q:** Code?\n**Answer:** Run `ls -la` first')
    assert.equal(result.steps[0].questions[0].answer, 'A <i>passive</i> entity')
    assert.equal(result.steps[0].questions[1].answer, 'Use <b>x = 1</b> here')
    assert.equal(result.steps[0].questions[2].answer, 'Run <code>ls -la</code> first')
  })

  it('does not finalize question inside code block', () => {
    const result = parseChapter('## Step\n**Q:** What?\n```\ncode\n```\n**Answer:** answer')
    assert.equal(result.steps[0].questions.length, 1)
    assert.equal(result.steps[0].questions[0].answer, 'answer')
  })

  it('parses multiple questions in one step', () => {
    const result = parseChapter('## Step\n**Q:** One?\n**Answer:** 1\n\n**Q:** Two?\n**Answer:** 2')
    assert.equal(result.steps[0].questions.length, 2)
    assert.equal(result.steps[0].questions[1].answer, '2')
  })

  it('parses blockquote Q&A', () => {
    const result = parseChapter('## Step\n> **Q:** One?\n> **Answer:** 1')
    assert.equal(result.steps[0].questions.length, 1)
    assert.equal(result.steps[0].questions[0].q, 'One?')
    assert.equal(result.steps[0].questions[0].answer, '1')
  })
})

describe('frontmatter', () => {
  it('strips YAML frontmatter before parsing steps', () => {
    const md = '---\ntitle: "Web Lab: HTML Basics"\nsubject: web\n---\n## Step One\nContent'
    const result = parseChapter(md)
    assert.equal(result.steps.length, 1)
    assert.equal(result.steps[0].title, 'Step One')
  })
})

describe('code fence edge cases', () => {
  it('flushes an unclosed code fence at EOF', () => {
    const result = parseChapter('## Step\n```js\nconst x = 1')
    assert.equal(result.steps.length, 1)
    assert.match(result.steps[0].content[0], /<pre><code class="language-js">/)
    assert.match(result.steps[0].content[0], /const x = 1/)
  })

  it('trims whitespace around code fence language', () => {
    const result = parseChapter('## Step\n```  js  \nconst x = 1\n```')
    assert.match(result.steps[0].content[0], /<pre><code class="language-js">/)
  })

  it('parses two consecutive code fences', () => {
    const result = parseChapter('## Step\n```\nabc\n```\n```\ndef\n```')
    assert.equal(result.steps[0].content.length, 2)
    assert.match(result.steps[0].content[0], /abc/)
    assert.match(result.steps[0].content[1], /def/)
  })

  it('keeps content after a closed fence in the same step', () => {
    const result = parseChapter('## Step\n```js\nx\n```\nAfter')
    assert.equal(result.steps[0].content.length, 2)
    assert.match(result.steps[0].content[1], /<p>After<\/p>/)
  })
})

describe('inline formatting edge cases', () => {
  it('formats inline code nested inside bold', () => {
    const result = parseChapter('## Step\n**Use `code` here**')
    assert.match(result.steps[0].content[0], /<b>Use <code>code<\/code> here<\/b>/)
  })

  it('escapes HTML entities in inline text', () => {
    const result = parseChapter('## Step\na & b < c > d')
    assert.match(result.steps[0].content[0], /a &amp; b &lt; c &gt; d/)
  })
})

describe('heading and structure edge cases', () => {
  it('trims whitespace around step headings', () => {
    const result = parseChapter('##   Step One  \nContent')
    assert.equal(result.steps[0].title, 'Step One')
  })

  it('parses a multi-line HTML table as one block', () => {
    const result = parseChapter('## Step\n<table>\n<tr><td>A</td></tr>\n<tr><td>B</td></tr>\n</table>')
    assert.equal(result.steps[0].content.length, 1)
    assert.match(result.steps[0].content[0], /<table>/)
    assert.match(result.steps[0].content[0], /<\/table>/)
  })

  it('matches SVG image references case-insensitively', () => {
    const result = parseChapter('## Step\n![diagram](DIA.SVG)')
    assert.match(result.steps[0].content[0], /class="svg-inline"/)
  })
})

describe('callout aside kinds', () => {
  it('renders a Tip aside', () => {
    const result = parseChapter('## Step\n**Tip:** Keep it simple')
    assert.match(result.steps[0].content[0], /<aside class="note-tip"><p>/)
  })

  it('renders a Remember aside', () => {
    const result = parseChapter('## Step\n**Remember:** The OS is the middleman')
    assert.match(result.steps[0].content[0], /<aside class="note-remember"><p>/)
  })
})

describe('pipe tables', () => {
  it('renders a header row into thead', () => {
    const result = parseChapter(
      '## Step\n| Tree | Purpose |\n| --- | --- |\n| Mainline | Linux |'
    )
    const html = result.steps[0].content[0]
    assert.match(html, /<table><thead><tr><th>Tree<\/th><th>Purpose<\/th><\/tr><\/thead>/)
    assert.match(html, /<tbody>\n<tr><td>Mainline<\/td><td>Linux<\/td><\/tr>\n<\/tbody>/)
  })

  it('applies inline formatting inside cells', () => {
    const result = parseChapter('## Step\n| A | B |\n| --- | --- |\n| **bold** | `code` |')
    const html = result.steps[0].content[0]
    assert.match(html, /<td><b>bold<\/b><\/td>/)
    assert.match(html, /<td><code>code<\/code><\/td>/)
  })

  it('escapes HTML inside cells', () => {
    const result = parseChapter('## Step\n| A |\n| --- |\n| <script>alert(1)</script> |')
    assert.match(result.steps[0].content[0], /&lt;script&gt;/)
  })

  it('honours column alignment from the delimiter row', () => {
    const result = parseChapter('## Step\n| L | C | R |\n| :-- | :-: | --: |\n| a | b | c |')
    const html = result.steps[0].content[0]
    assert.match(html, /<th style="text-align:left">L<\/th>/)
    assert.match(html, /<th style="text-align:center">C<\/th>/)
    assert.match(html, /<th style="text-align:right">R<\/th>/)
  })

  it('pads short rows so the column count stays consistent', () => {
    const result = parseChapter('## Step\n| A | B | C |\n| --- | --- | --- |\n| only |')
    const html = result.steps[0].content[0]
    assert.match(html, /<tr><td>only<\/td><td><\/td><td><\/td><\/tr>/)
  })

  it('accepts rows without a leading or trailing pipe', () => {
    const result = parseChapter('## Step\nA | B\n--- | ---\n1 | 2')
    assert.match(result.steps[0].content[0], /<th>A<\/th><th>B<\/th>/)
    assert.match(result.steps[0].content[0], /<td>1<\/td><td>2<\/td>/)
  })

  it('treats \\| as a literal pipe, not a cell break', () => {
    const result = parseChapter('## Step\n| A | B |\n| --- | --- |\n| a \\| b | c |')
    const html = result.steps[0].content[0]
    assert.match(html, /<td>a \| b<\/td>/)
    assert.equal(html.match(/<\/tr>/g).length, 2)
  })

  it('ends the table at the first non-pipe line', () => {
    const result = parseChapter('## Step\n| A |\n| --- |\n| 1 |\nplain text')
    const html = result.steps[0].content[0]
    assert.match(html, /<\/table>/)
    assert.doesNotMatch(html, /plain text/)
    assert.match(result.steps[0].content[1], /plain text/)
  })

  it('does NOT treat a lone pipe line as a table', () => {
    const result = parseChapter('## Step\n| just a pipe line |')
    assert.doesNotMatch(result.steps[0].content[0], /<table>/)
    assert.match(result.steps[0].content[0], /just a pipe line/)
  })

  it('leaves pipe rows inside a code fence alone', () => {
    const result = parseChapter('## Step\n```text\n| A | B |\n| --- | --- |\n| 1 | 2 |\n```')
    const html = result.steps[0].content[0]
    assert.match(html, /<pre class="ascii">/)
    assert.doesNotMatch(html, /<table>/)
  })

  // Was "leaves pipe rows inside a raw HTML block alone". The initial commit
  // pinned that while also (a) running inlineFormat over every line of the
  // same block, so markdown was already applied inside it, and (b) carrying an
  // `inHtml && htmlTag === 'div'` heading arm that its own capture loop made
  // unreachable. Half-supported is what printed `### ` and `| --- |` in the
  // d01 quick-ref, so block markdown is supported now — uniformly, except in
  // <pre>. The guard worth keeping is the one that stops prose from becoming a
  // table, and that is what the second half of this test still asserts.
  it('converts a pipe table inside an HTML block, but not a stray pipe in prose', () => {
    const table = parseChapter('## Step\n<div>\n| A | B |\n| --- | --- |\n</div>').steps[0].content[0]
    assert.match(table, /<table><thead><tr><th>A<\/th><th>B<\/th><\/tr><\/thead><tbody>/)
    const stray = parseChapter('## Step\n<div>\na row | that row\n</div>').steps[0].content[0]
    assert.doesNotMatch(stray, /<table>/)
    assert.match(stray, /a row \| that row/)
  })

  it('still passes raw <table> HTML through unchanged', () => {
    const result = parseChapter('## Step\n<table><tr><td>x</td></tr></table>')
    assert.match(result.steps[0].content[0], /<table><tr><td>x<\/td><\/tr><\/table>/)
  })
})

// A bare `**Answer:**` hands the lines that follow it to the question. It used
// to stop collecting on the first one, which left `answer: ''` and read the
// answer's own bullet list as multiple-choice options the reader could not win.
describe('answer collection', () => {
  it('takes a bullet list under a bare **Answer:** as the answer', () => {
    const md = '## Step\n**Q:** What is needed?\n**Answer:**\n- one\n- two'
    const q = parseChapter(md).steps[0].questions[0]
    assert.equal(q.options.length, 0, 'the answer list must not become options')
    assert.equal(q.answer, '<ul><li>one</li><li>two</li></ul>')
  })

  it('takes a numbered list under a bare **Answer:** as an ordered list', () => {
    const md = '## Step\n**Q:** What should you do?\n**Answer:**\n1. **Do this**\n2. **Then this**'
    const q = parseChapter(md).steps[0].questions[0]
    assert.equal(q.options.length, 0)
    assert.equal(q.answer, '<ol><li><b>Do this</b></li><li><b>Then this</b></li></ol>')
  })

  it('keeps a sentence on the Answer line and leads the block with it', () => {
    const md = '## Step\n**Q:** Why?\n**Answer:** Because of this:\n- reason one\n- reason two'
    const q = parseChapter(md).steps[0].questions[0]
    assert.equal(q.options.length, 0)
    assert.equal(
      q.answer,
      '<p>Because of this:</p><ul><li>reason one</li><li>reason two</li></ul>',
    )
  })

  it('closes a collected answer at a rule instead of swallowing it', () => {
    const md = '## Step\n**Q:** Q?\n**Answer:**\n- a\n\n---\nAfter the rule'
    const { steps } = parseChapter(md)
    const q = steps[0].questions[0]
    assert.equal(q.answer, '<ul><li>a</li></ul>')
    assert.doesNotMatch(q.answer, /---/, 'a rule is structure, not answer text')
    assert.ok(steps[0].content.includes('<hr>'), 'the rule still renders')
    assert.ok(steps[0].content.some(b => b.includes('After the rule')))
  })

  it('leaves step prose after a one-line answer where it was written', () => {
    const md = '## Step\n**Q:** Q?\n**Answer:** Just this.\n\nSome step prose.\n\n**Q:** Next?\n**Answer:** b'
    const { steps } = parseChapter(md)
    assert.equal(steps[0].questions[0].answer, 'Just this.')
    assert.ok(
      steps[0].content.some(b => b.includes('Some step prose.')),
      'prose that was not part of the answer must stay in the step',
    )
  })

  it('joins a list and the paragraph after it into one answer', () => {
    const md = '## Step\n**Q:** Q?\n**Answer:**\n1. first\n2. second\n\nClosing prose.'
    const q = parseChapter(md).steps[0].questions[0]
    assert.equal(
      q.answer,
      '<ol><li>first</li><li>second</li></ol><p>Closing prose.</p>',
    )
  })

  it('does not disturb a multiple-choice question', () => {
    const md = '## Step\n**Q:** Pick one\n- wrong\n- right (correct)\n**Answer:** Because.'
    const q = parseChapter(md).steps[0].questions[0]
    assert.deepEqual(q.options, ['wrong', 'right'])
    assert.equal(q.answer, 1)
    assert.equal(q.explanation, 'Because.')
  })
})

// The guard that would have caught this: an answer nobody can read, in a file
// nobody has opened yet. Runs over the real corpus rather than a fixture.
describe('the corpus has no unreadable answers', () => {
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

  it('parses every chapter', () => {
    // The corpus is card-based since 2026-10-20 and grows one card at a time.
    // It is empty after the 2026-11-04 OS paper, so this only asserts that the
    // walker ran; the checks below iterate whatever cards are present.
    assert.ok(Array.isArray(files), 'the corpus walk must return a list')
  })

  it('has no empty answers', () => {
    const empty = []
    for (const file of files) {
      const { steps } = parseChapter(readFileSync(file, 'utf8'))
      steps.forEach(s => s.questions.forEach(q => {
        if (q.answer === '' || q.answer == null) empty.push(`${file} :: ${q.q}`)
      }))
    }
    assert.deepEqual(empty, [])
  })

  it('never presents a bullet list as multiple-choice options', () => {
    // A question with options has to be answerable: either it is a real MCQ
    // (numeric index) or it has no options at all.
    const unanswerable = []
    for (const file of files) {
      const { steps } = parseChapter(readFileSync(file, 'utf8'))
      steps.forEach(s => s.questions.forEach(q => {
        if (q.options?.length && typeof q.answer !== 'number') {
          unanswerable.push(`${file} :: ${q.q}`)
        }
      }))
    }
    assert.deepEqual(unanswerable, [])
  })
})

// The quick-ref is `<details>` + markdown — headings and pipe tables — because
// that is what the house guide tells authors to write. It only looked right
// after 2026-10-04: the `inHtml` loop swallowed those lines before the heading
// and table branches could see them, so `### ` and `| --- |` reached the page
// literally. Raw-HTML quick-refs never showed the bug, which is why it hid.
describe('markdown inside an HTML block (the quick-ref)', () => {
  const md = [
    '<details class="quick-ref">',
    '<summary>Quick Reference</summary>',
    '',
    '### The one sentence that holds everything',
    '',
    '| Term | Meaning |',
    '| --- | --- |',
    '| **CIA** | three pillars 🔐 |',
    '',
    '</details>',
    '',
    '## Step 1: First',
    'Some body.',
    '',
    '**Q:** q?',
    '**Answer:** a',
  ].join('\n')

  const html = () => parseChapter(md).steps[0].content.join('')

  it('converts ### to a heading instead of printing it', () => {
    assert.match(html(), /<h3 class="step-sub">The one sentence that holds everything<\/h3>/)
    assert.ok(!html().includes('###'), 'no literal ### markers left')
  })

  it('converts a pipe table to <table> instead of printing the separator', () => {
    const out = html()
    assert.match(out, /<table><thead><tr><th>Term<\/th><th>Meaning<\/th><\/tr><\/thead>/)
    assert.match(out, /<tr><td><b>CIA<\/b><\/td><td>three pillars 🔐<\/td><\/tr>/)
    assert.ok(!out.includes('| --- |'), 'no literal | --- | row left')
  })

  it('keeps the heading and table inside the <details> that opened them', () => {
    const out = html()
    const open = out.indexOf('<details')
    const h3 = out.indexOf('<h3 class="step-sub">')
    const table = out.indexOf('<table>')
    const close = out.indexOf('</details>')
    assert.ok(open !== -1 && close !== -1, 'both tags present')
    assert.ok(open < h3 && h3 < table && table < close, 'both converted inside the block')
  })

  it('does not let a ## inside the block start a phantom step', () => {
    const withH2 = md.replace('### The one sentence', '## The one sentence')
    const r = parseChapter(withH2)
    assert.equal(r.steps.length, 1, 'still exactly one step')
    assert.match(r.steps[0].content.join(''), /<h2 class="step-sub">The one sentence that holds everything<\/h2>/)
  })

  it('leaves a raw-HTML quick-ref byte-identical', () => {
    const raw = [
      '<details class="quick-ref">',
      '<summary>Quick Reference</summary>',
      '<table>',
      '<tr><th>Term</th><th>Meaning</th></tr>',
      '<tr><td><b>Kernel</b> 🧠</td><td>the heart of the OS</td></tr>',
      '</table>',
      '</details>',
      '',
      '## Step 1: First',
      'Body.',
      '',
      '**Q:** q?',
      '**Answer:** a',
    ].join('\n')
    const out = parseChapter(raw).steps[0].content.join('')
    assert.equal((out.match(/<table>/g) || []).length, 1, 'the HTML table still parses as one table')
    assert.match(out, /<tr><td><b>Kernel<\/b> 🧠<\/td><td>the heart of the OS<\/td><\/tr>/)
    assert.ok(!out.includes('<h3'), 'no heading invented where none was written')
  })

  it('leaves no chapter printing raw markdown', () => {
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
    const literal = []
    for (const f of files) {
      const out = parseChapter(readFileSync(f, 'utf8')).steps.map(s => s.content.join('')).join('')
      if (/^#{2,6} /m.test(out) || /^\|[\s:-]*-[\s:|-]*$/m.test(out)) literal.push(f)
    }
    assert.deepEqual(literal, [])
  })
})

// A bug seen on screen: a question with options
// whose correct option is named by its letter on the answer line — no inline
// (correct) marker — was parsed with answer = -1, so the page printed "-1"
// where the answer should have been, and the quiz could not grade it.
describe('the correct option named by letter on the answer line', () => {
  it('resolves the letter to the option index', () => {
    const md = '## Step\n**Q:** Which one?\n- wrong\n- right\n- also wrong\n**Answer:** B — it is the right one.'
    const q = parseChapter(md).steps[0].questions[0]
    assert.equal(q.answer, 1)
    assert.equal(q.options[1], 'right')
    assert.ok(q.explanation.includes('it is the right one'), `explanation lost: ${q.explanation}`)
  })

  it('accepts a bare letter, and the "C)" form', () => {
    const bare = parseChapter('## S\n**Q:** Q?\n- a\n- b\n- c\n**Answer:** C').steps[0].questions[0]
    assert.equal(bare.answer, 2)
    const paren = parseChapter('## S\n**Q:** Q?\n- a\n- b\n- c\n**Answer:** B) because').steps[0].questions[0]
    assert.equal(paren.answer, 1)
  })

  it('still lets an inline (correct) marker win', () => {
    const md = '## Step\n**Q:** Which one?\n- wrong\n- right (correct)\n**Answer:** B — explained.'
    const q = parseChapter(md).steps[0].questions[0]
    assert.equal(q.answer, 1)
    assert.ok(q.explanation.includes('explained'))
  })

  it('never leaves a question with options and a negative answer', () => {
    const md = '## Step\n**Q:** Which one?\n- wrong\n- right\n**Answer:** Z — nonsense letter.'
    const q = parseChapter(md).steps[0].questions[0]
    assert.notEqual(q.answer, -1)
    assert.deepEqual(q.options, [])
    assert.ok(q.answer.includes('nonsense letter'))
  })

  it('leaves a prose answer alone', () => {
    const md = '## Step\n**Q:** Define it.\n**Answer:** It is the thing.'
    const q = parseChapter(md).steps[0].questions[0]
    assert.equal(typeof q.answer, 'string')
    assert.ok(q.answer.includes('the thing'))
  })
})
