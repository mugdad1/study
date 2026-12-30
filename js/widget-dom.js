// Shared DOM builders for the labs. No state, no subject knowledge.

const NS = 'http' + '://www.w3.org/2000/svg'

export function h(tag, cls, text) {
  const n = document.createElement(tag)
  if (cls) n.className = cls
  if (text != null) n.textContent = text
  return n
}

export function svgEl(tag, attrs = {}) {
  const n = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v))
  return n
}

export function button(label, cls, onClick) {
  const b = h('button', `btn ${cls || ''}`.trim(), label)
  b.type = 'button'
  b.addEventListener('click', onClick)
  return b
}

export function select(options, value, onChange) {
  const s = h('select', 'wg-select')
  for (const [val, label] of options) {
    const o = h('option', null, label)
    o.value = val
    if (val === value) o.selected = true
    s.append(o)
  }
  s.addEventListener('change', () => onChange(s.value))
  return s
}

export function num(value, onChange, { min = 0, max = 99, step = 1 } = {}) {
  const n = h('input', 'wg-num')
  n.type = 'number'
  n.min = String(min)
  n.max = String(max)
  n.step = String(step)
  n.value = String(value)
  n.addEventListener('input', () => onChange(Number(n.value)))
  return n
}

export function field(label, control) {
  const wrap = h('label', 'wg-field')
  wrap.append(h('span', 'wg-label', label), control)
  return wrap
}

export function shell(root, title, hint) {
  root.innerHTML = ''
  root.classList.add('wg')
  const head = h('div', 'wg-head')
  head.append(h('span', 'wg-title', title))
  if (hint) head.append(h('span', 'wg-hint', hint))
  const body = h('div', 'wg-body')
  root.append(head, body)
  return body
}

const VERDICT = (text, kind = '') => h('div', `wg-verdict ${kind}`.trim(), text)


export function textInput(value, onInput, { placeholder = '', width = '' } = {}) {
  const i = h('input', 'wg-num wg-text')
  i.type = 'text'
  i.value = value
  if (placeholder) i.placeholder = placeholder
  if (width) i.style.width = width
  i.addEventListener('input', () => onInput(i.value))
  return i
}

export function textarea(value, onInput, rows = 6) {
  const t = h('textarea', 'wg-code')
  t.rows = rows
  t.value = value
  t.spellcheck = false
  t.addEventListener('input', () => onInput(t.value))
  return t
}

export function table(headers, rows, rowClass = () => '') {
  const t = h('table', 'wg-table')
  const head = h('tr')
  for (const x of headers) head.append(h('th', null, x))
  t.append(head)
  for (const r of rows) {
    const tr = h('tr', rowClass(r))
    for (const x of r) tr.append(h('td', null, String(x)))
    t.append(tr)
  }
  return t
}
