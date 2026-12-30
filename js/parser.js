// @ts-check

/**
 * @typedef {{ title: string, content: string[], questions: Question[] }} Step
 * @typedef {{ q: string, options: string[], answer: string | number, _collectingAnswer?: boolean, _answerLines?: string[], _answerPrefix?: string }} Question
 */

/**
 * Parse markdown chapter text into structured steps with Q&A.
 * @param {string} md
 * @returns {{ steps: Step[] }}
 */
export function parseChapter(md) {
  // Strip YAML frontmatter (--- ... ---) if present
  if (md.startsWith('---')) {
    const end = md.indexOf('\n---', 3)
    if (end !== -1) md = md.slice(end + 4)
  }
  const steps = []
  let currentStep = null
  let paraLines = []
  let listLines = []
  let contentBlocks = []
  let questions = []
  let currentQuestion = null
  let inCode = false
  let codeLang = ''
  let codeLines = []
  let inHtml = false
  let htmlTag = ''
  let htmlLines = []

  function flushPara() {
    if (!paraLines.length) return
    const text = paraLines.join(' ')
    const aside = text.match(/^\*\*(Analogy|Tip|Visual|Key takeaway|Remember):\*\*/)
    if (aside) {
      const kind = aside[1].toLowerCase().replace(/\s+/g, '-')
      contentBlocks.push(`<aside class="note-${kind}"><p>${inlineFormat(text)}</p></aside>`)
    } else {
      contentBlocks.push(`<div class="card"><p>${inlineFormat(text)}</p></div>`)
    }
    paraLines = []
  }

  function flushList() {
    if (!listLines.length) return
    const items = listLines.map(l => `<li>${inlineFormat(l)}</li>`).join('')
    contentBlocks.push(`<div class="card"><ul>${items}</ul></div>`)
    listLines = []
  }

  function flushCode() {
    if (!codeLines.length) return
    const code = escHtml(codeLines.join('\n'))
    if (codeLang === 'text') {
      contentBlocks.push(`<pre class="ascii"><code>${code}</code></pre>`)
    } else {
      const lang = codeLang ? ` class="language-${codeLang}"` : ''
      contentBlocks.push(`<pre><code${lang}>${code}</code></pre>`)
    }
    codeLang = ''
    codeLines = []
  }

  function flushHtml() {
    if (!htmlLines.length) return
    const processed = htmlLines.map(line =>
      line.includes('>') || line.includes('<')
        ? line.replace(/>([^<]+)</g, (_, text) => '>' + inlineFormat(text, false) + '<')
        : inlineFormat(line, false)
    )
    contentBlocks.push(processed.join('\n'))
    htmlLines = []
  }

  // Close off an answer that was still being collected. A bare `**Answer:**`
  // hands its list or paragraph over to the question rather than letting those
  // lines fall through and be read as multiple-choice options.
  function closeAnswer() {
    if (!currentQuestion) return
    if (currentQuestion._collectingAnswer && inCode) {
      const code = escHtml(codeLines.join('\n'))
      const lang = codeLang ? ` class="language-${codeLang}"` : ''
      currentQuestion.answer = `<pre><code${lang}>${code}</code></pre>`
      codeLang = ''
      codeLines = []
      inCode = false
    } else if (currentQuestion._answerLines?.length) {
      // Text that was already on the `**Answer:**` line leads the block, so a
      // list continuing it does not replace the sentence that introduced it.
      const lines = currentQuestion._answerPrefix
        ? [currentQuestion._answerPrefix, ...currentQuestion._answerLines]
        : currentQuestion._answerLines
      currentQuestion.answer = renderAnswerBlocks(lines)
    }
    currentQuestion._answerLines = undefined
    currentQuestion._answerPrefix = undefined
    currentQuestion._collectingAnswer = false
  }

  function finalizeQuestion() {
    if (!currentQuestion) return
    closeAnswer()
    questions.push(currentQuestion)
    currentQuestion = null
  }

  function flushAll() {
    flushPara()
    flushList()
    flushHtml()
    flushCode()
    finalizeQuestion()
  }

  function finalizeStep() {
    if (!currentStep) return
    flushAll()
    currentStep.content = contentBlocks
    currentStep.questions = questions
    steps.push(currentStep)
    contentBlocks = []
    questions = []
    currentStep = null
  }

  const lines = md.split('\n')

  /**
   * One markdown pipe table — header row, `|---|` separator, body rows — as
   * HTML. Shared by the top-level table branch and, since the quick-ref fix,
   * by lines captured inside an HTML block, which get the identical markup
   * pushed into their block instead of into `contentBlocks`.
   * @param {number} idx index of the header row
   * @returns {{ html: string, last: number }} index of the last line consumed
   */
  function pipeTableHtmlAt(idx) {
    const align = pipeAlignments(lines[idx + 1])
    const head = splitPipeRow(lines[idx])
    const body = []
    let j = idx + 2
    while (j < lines.length && isPipeRow(lines[j]) && lines[j].trim() !== '') {
      body.push(splitPipeRow(lines[j]))
      j++
    }
    const cols = Math.max(1, head.length, ...body.map(r => r.length))
    const styleFor = n => (align[n] ? ` style="text-align:${align[n]}"` : '')
    const pad = r => r.concat(Array(cols - r.length).fill(''))
    const th = pad(head)
      .map((c, n) => `<th${styleFor(n)}>${inlineFormat(c)}</th>`)
      .join('')
    const tr = body
      .map(r => `<tr>${pad(r).map((c, n) => `<td${styleFor(n)}>${inlineFormat(c)}</td>`).join('')}</tr>`)
      .join('\n')
    return {
      html: `<table><thead><tr>${th}</tr></thead><tbody>\n${tr}\n</tbody></table>`,
      last: j - 1,
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]

    // Match any code fence of 3+ backticks
    const codeFence = raw.match(/^`{3,}\s*(.*)/)
    if (codeFence) {
      if (inCode) {
        if (currentQuestion && currentQuestion._collectingAnswer) {
          closeAnswer()
        } else {
          flushCode()
          inCode = false
        }
      } else {
        flushPara()
        flushList()
        flushHtml()
        inCode = true
        codeLang = codeFence[1].trim()
        codeLines = []
      }
      continue
    }

    if (inCode) {
      codeLines.push(raw)
      continue
    }

    if (inHtml) {
      // Markdown written inside an HTML block never reached the branches below
      // — this loop swallowed the line first — so the quick-ref's `###`
      // headings and pipe tables printed literally. They are converted in
      // place rather than by flushing the block, so the element that opened
      // here (`<details>`, `<div>`, …) still closes here. Raw HTML keeps
      // passing through untouched: nearly every chapter writes its quick-ref
      // that way, and <pre> is left alone so code is never tabled.
      if (htmlTag !== 'pre') {
        const head = raw.match(/^(#{2,6})\s+(.*)$/)
        if (head) {
          htmlLines.push(`<h${head[1].length} class="step-sub">${inlineFormat(head[2].trim())}</h${head[1].length}>`)
          continue
        }
        if (isPipeRow(raw) && isPipeSeparator(lines[i + 1] || '')) {
          const table = pipeTableHtmlAt(i)
          htmlLines.push(table.html)
          i = table.last
          continue
        }
      }
      htmlLines.push(raw)
      if (raw.includes(`</${htmlTag}>`)) {
        flushHtml()
        inHtml = false
        htmlTag = ''
      }
      continue
    }

    if (/^<(table|div|pre|details|ul|ol|p|blockquote)\b/i.test(raw)) {
      flushPara()
      flushList()
      finalizeQuestion()
      htmlTag = raw.match(/^<(\w+)/i)[1]
      htmlLines = [raw]
      if (raw.includes(`</${htmlTag}>`)) {
        flushHtml()
      } else {
        inHtml = true
      }
      continue
    }

    // Markdown pipe table: a header row, a |---| separator, then body rows.
    // Raw <table> HTML is still passed through above; this is the ergonomic
    // form most chapters actually use.
    if (isPipeRow(raw) && isPipeSeparator(lines[i + 1] || '')) {
      flushPara()
      flushList()
      flushHtml()
      finalizeQuestion()
      const table = pipeTableHtmlAt(i)
      i = table.last
      contentBlocks.push(table.html)
      continue
    }

    if (raw.startsWith('# ')) {
      continue
    }

    if (raw.startsWith('## ')) {
      // Headings inside an HTML block are handled in the `inHtml` branch above
      // — that branch always runs first, so the old `inHtml && htmlTag === 'div'`
      // arm here was unreachable. Everything reaching this line is outside one.
      finalizeStep()
      // A heading restates its own position — "## Step 2: What is Morality?"
      // — but steps are numbered by where they sit in the page, and a day
      // spans chapters, so the chapter's number is never the page's number.
      // The renderer prints the page number, so the heading's copy has to go
      // or every step renders twice: "Step 2 — Step 2: What is Morality?".
      // Only a number followed by a separator is stripped, so headings like
      // "Step One" survive intact.
      const title = raw.slice(3).trim().replace(/^Step\s+\d+\s*[:—–-]\s*/, '')
      currentStep = { title, content: [], questions: [] }
      continue
    }

    if (raw.startsWith('### ')) {
      closeAnswer()
      flushPara()
      flushList()
      flushHtml()
      const text = raw.slice(4).trim()
      contentBlocks.push(`<h3 class="step-sub">${inlineFormat(text)}</h3>`)
      continue
    }

    const qMatch = raw.match(/^(?:>\s*)?\*\*(?:Q|Question):\*\*\s*(.+)/)
    if (qMatch) {
      flushPara()
      flushList()
      flushHtml()
      finalizeQuestion()
      currentQuestion = { q: inlineFormat(qMatch[1]), options: [], answer: -1 }
      continue
    }

    const aMatch = raw.match(/^(?:>\s*)?\*\*Answer:\*\*\s*(.*)/)
    if (aMatch && currentQuestion) {
      const prose = aMatch[1] || ''
      if (currentQuestion.options?.length && typeof currentQuestion.answer === 'number') {
        if (currentQuestion.answer < 0) {
          // The question has options but no inline (correct) marker, so the
          // right option is named by its letter on the answer line
          // ("B - false."). Resolve the letter to the option index and keep
          // the rest of the line as the explanation. Without this the answer
          // stayed -1 and the page printed "-1" where the answer should be.
          const letter = prose.trim().match(/^([A-Za-z])\s*(?:[).:\-—]|$)/)
          const idx = letter ? letter[1].toUpperCase().charCodeAt(0) - 65 : -1
          if (idx >= 0 && idx < currentQuestion.options.length) {
            currentQuestion.answer = idx
            currentQuestion.explanation = prose ? inlineFormat(prose) : ''
            currentQuestion._collectingAnswer = false
          } else {
            // Not gradable as an MCQ: show it as the open answer it is, and
            // never let a -1 reach the page.
            currentQuestion.options = []
            currentQuestion.answer = prose ? inlineFormat(prose) : ''
            currentQuestion._answerPrefix = prose || undefined
            currentQuestion._collectingAnswer = true
          }
        } else {
          // MCQ with (correct) marker already set the index — keep it,
          // save the prose as an explanation instead of overwriting.
          currentQuestion.explanation = prose ? inlineFormat(prose) : ''
          currentQuestion._collectingAnswer = false
        }
      } else {
        currentQuestion.answer = prose ? inlineFormat(prose) : ''
        currentQuestion._answerPrefix = prose || undefined
        currentQuestion._collectingAnswer = true
      }
      continue
    }

    if (currentQuestion && currentQuestion._collectingAnswer) {
      if (inCode) {
        codeLines.push(raw)
        continue
      }
      if (raw.trim() === '') {
        continue
      }
      if (raw.trim() === '---') {
        // A rule opens new section content, so it closes the answer and then
        // falls through to be rendered as a rule. Without this the rule is
        // collected and a literal "---" ends up in the answer.
        closeAnswer()
      } else if (
        currentQuestion._answerPrefix !== undefined &&
        !currentQuestion._answerLines?.length &&
        !/^\s*(?:[-*]|\d+[.)])\s+\S/.test(raw)
      ) {
        // The answer already had text on its own line and this is not a list
        // continuing it — it is step content that happens to follow, so stop
        // collecting and let it render where it was written.
        closeAnswer()
      } else {
        // Everything to the next terminator belongs to this answer. Stopping
        // on the first line instead — which is what this did — left
        // `answer: ''` and turned the answer's own list into options.
        ;(currentQuestion._answerLines ||= []).push(raw)
        continue
      }
    }

    if (raw.match(/^-\s+/)) {
      if (currentQuestion) {
        let optText = raw.replace(/^-\s*/, '').trim()
        const correctMatch = optText.match(/^(.*?)\s*\(correct\)\s*$/)
        if (correctMatch) {
          optText = correctMatch[1]
          currentQuestion.answer = currentQuestion.options.length
        }
        currentQuestion.options.push(inlineFormat(optText))
        continue
      }
      // Flush paragraphs before starting a list
      flushPara()
      listLines.push(raw.replace(/^-\s*/, '').trim())
      continue
    }

    const imgMatch = raw.match(/^!\[([^\]]*)\]\(([^)]+)\)/)
    if (imgMatch) {
      flushPara()
      flushList()
      const url = imgMatch[2]
      if (url.match(/\.svg$/i)) {
        contentBlocks.push(`<div class="svg-inline" data-src="${escHtml(url)}"></div>`)
      } else {
        contentBlocks.push(`<img src="${escHtml(url)}" alt="${escHtml(imgMatch[1])}">`)
      }
      continue
    }

    if (raw.trim() === '---') {
      closeAnswer()
      flushPara()
      flushList()
      contentBlocks.push('<hr>')
      continue
    }

    if (raw.trim() === '') {
      flushPara()
      flushList()
      continue
    }

    // Regular text line — flush list first if accumulating
    flushList()
    paraLines.push(raw)
  }

  finalizeStep()
  return { steps }
}

/**
 * Render a collected answer — the lines that follow a bare `**Answer:**` —
 * back into block HTML. Runs of bullets become one list, everything else a
 * paragraph, so the answer keeps its shape instead of flattening to prose.
 * @param {string[]} lines
 * @returns {string}
 */
function renderAnswerBlocks(lines) {
  const out = []
  let listTag = null
  const closeList = () => {
    if (listTag) {
      out.push(`</${listTag}>`)
      listTag = null
    }
  }
  for (const line of lines) {
    const bullet = line.match(/^\s*[-*]\s+(.*)$/)
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/)
    if (bullet || numbered) {
      const tag = bullet ? 'ul' : 'ol'
      if (listTag !== tag) {
        closeList()
        out.push(`<${tag}>`)
        listTag = tag
      }
      out.push(`<li>${inlineFormat((bullet || numbered)[1])}</li>`)
      continue
    }
    closeList()
    out.push(`<p>${inlineFormat(line.trim())}</p>`)
  }
  closeList()
  return out.join('')
}

function inlineFormat(text, escapeHtml = true) {
  const t = escapeHtml ? escHtml(text) : text
  return t
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\*(.+?)\*/g, '<i>$1</i>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
}

function escHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * A pipe-table row. GFM allows the outer pipes to be omitted, so this only
 * requires a `|`; the delimiter row on the following line is what actually
 * identifies a table and stops ordinary prose from matching.
 */
function isPipeRow(line) {
  return line.includes('|')
}

/**
 * The delimiter row between a table's header and body, e.g. `|---|:--:|`.
 * Only `|`, `-`, `:` and whitespace are allowed, and both a `-` and a `|`
 * are required — that keeps ordinary prose containing dashes from matching.
 */
function isPipeSeparator(line) {
  return /^[|\s:-]+$/.test(line) && line.includes('-') && line.includes('|')
}

/**
 * Split a pipe-table row into cells on unescaped pipes, dropping the optional
 * leading and trailing delimiters. `\|` yields a literal pipe.
 * @param {string} line
 * @returns {string[]}
 */
function splitPipeRow(line) {
  const cells = []
  let cur = ''
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\' && line[i + 1] === '|') {
      cur += '|'
      i++
    } else if (line[i] === '|') {
      cells.push(cur)
      cur = ''
    } else {
      cur += line[i]
    }
  }
  cells.push(cur)
  if (cells[0].trim() === '' && line.trimStart().startsWith('|')) cells.shift()
  if (cells.length && cells[cells.length - 1].trim() === '' && line.trimEnd().endsWith('|')) cells.pop()
  return cells.map(c => c.trim())
}

/**
 * Per-column alignment from a delimiter row's colons.
 * @param {string} line
 * @returns {string[]}
 */
function pipeAlignments(line) {
  return splitPipeRow(line).map(cell => {
    const left = cell.startsWith(':')
    const right = cell.endsWith(':')
    if (left && right) return 'center'
    if (right) return 'right'
    if (left) return 'left'
    return ''
  })
}