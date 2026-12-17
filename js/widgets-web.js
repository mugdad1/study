// WEB labs: JavaScript that actually runs, a DOM tree you can query, event
// capture/bubble, and PHP/SQL behaviour without a server.
// Same contract as the OS labs: the card writes a placeholder and this mounts.

import { h, button, select, num, field, shell, textInput, textarea, table } from './widget-dom.js'
import {
  sqlRun, SQL_TABLE, applyDomOp, eventPath, phpEcho, phpArrayOp, phpDb,
  fakeHash, selectNodes, DOM_TREE,
} from './labs.js'

function mountJsRun(root) {
  const body = shell(root, 'JavaScript lab', 'edit it, run it — the output is real')
  const example = `let total = 0
for (let i = 1; i <= 5; i++) {
  total += i
}
print(total)`
  let code = example
  const out = h('pre', 'wg-out-pre')
  const verdict = h('div', 'wg-verdict')

  const editor = textarea(code, v => { code = v }, 7)
  const controls = h('div', 'wg-controls')
  controls.append(
    button('Run ▶', 'btn-primary', run),
    button('Reset example', '', () => { editor.value = example; code = example; out.textContent = ''; verdict.textContent = '' }),
  )
  body.append(editor, controls, verdict, out)

  function run() {
    const lines = []
    try {
      const fn = new Function('print', code)
      fn(v => lines.push(String(v)))
      verdict.className = 'wg-verdict good'
      verdict.textContent = lines.length ? 'output:' : 'ran with no output — call print(...) to see a value'
      out.textContent = lines.join('\n')
    } catch (err) {
      verdict.className = 'wg-verdict bad'
      verdict.textContent = 'error: ' + err.message
      out.textContent = ''
    }
  }

  run()
}

// ─────────────────────────── Array playground ───────────────────────────

function mountJsArray(root) {
  const body = shell(root, 'Array lab', 'every button is a real array method')
  let arr = [3, 1, 4]
  let last = ''
  let arg = 2

  const controls = h('div', 'wg-controls')
  const chips = h('div', 'wg-chips')
  const result = h('div', 'wg-verdict')
  const out = h('div', 'wg-kpi dim')

  controls.append(
    field('value', num(arg, v => { arg = v }, { min: -99, max: 999 })),
    button('push', '', () => act(`arr.push(${arg})`, () => arr.push(arg))),
    button('pop', '', () => act('arr.pop()', () => arr.pop())),
    button('shift', '', () => act('arr.shift()', () => arr.shift())),
    button('unshift', '', () => act(`arr.unshift(${arg})`, () => arr.unshift(arg))),
    button('sort', '', () => act('arr.sort((a,b) => a-b)', () => arr.sort((a, b) => a - b))),
    button('reverse', '', () => act('arr.reverse()', () => arr.reverse())),
    button('slice(1,3)', '', () => act('arr.slice(1,3)', () => arr.slice(1, 3))),
    button('filter > 2', '', () => act('arr.filter(x => x > 2)', () => arr.filter(x => x > 2))),
    button('map x*2', '', () => act('arr.map(x => x * 2)', () => arr.map(x => x * 2))),
    button('Reset', '', () => { arr = [3, 1, 4]; last = ''; render() }),
  )
  body.append(controls, chips, result, out)

  function act(label, fn) {
    const value = fn()
    last = label + ' → ' + JSON.stringify(value)
    render()
  }

  function render() {
    chips.innerHTML = ''
    arr.forEach((v, i) => {
      const c = h('span', 'wg-chip', `${i}: ${v}`)
      c.classList.add('wg-chip-now')
      chips.append(c)
    })
    result.className = 'wg-verdict'
    result.textContent = last || 'the array starts as [3, 1, 4] — press a method'
    out.textContent = `length = ${arr.length}`
  }

  render()
}

// ───────────────────────────── JS form ─────────────────────────────

function mountJsForm(root) {
  const body = shell(root, 'Form lab', 'the browser checks the fields before anything is sent')
  const state = { name: '', email: '', age: '' }
  const errors = h('div', 'wg-verdict bad')
  const success = h('div', 'wg-verdict good')
  const fields = h('div', 'wg-form')

  const mk = (key, label, placeholder) => {
    const input = textInput('', v => { state[key] = v; validate(false) }, { placeholder, width: '100%' })
    fields.append(field(label, input))
    return input
  }
  mk('name', 'name', 'Ali')
  mk('email', 'email', 'ali@example.com')
  mk('age', 'age', '20')

  const controls = h('div', 'wg-controls')
  controls.append(button('Submit ▶', 'btn-primary', () => validate(true)))
  body.append(fields, controls, errors, success)

  function validate(show) {
    const list = []
    if (!state.name.trim()) list.push('name is empty')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(state.email)) list.push('email needs an @ and a dot')
    const age = Number(state.age)
    if (!state.age || Number.isNaN(age) || age < 1 || age > 120) list.push('age must be 1–120')
    if (list.length) {
      errors.textContent = list.join(' · ')
      success.textContent = ''
    } else {
      errors.textContent = ''
      success.textContent = show
        ? `valid — the form would now go to PHP with name=${state.name}, email=${state.email}, age=${state.age}`
        : ''
    }
    return list.length === 0
  }

  validate(false)
}

// ─────────────────────────── PHP request ───────────────────────────

function mountPhpRequest(root) {
  const body = shell(root, 'GET vs POST lab', 'where the values travel')
  const state = { method: 'GET', name: 'Ali', email: 'ali@example.com' }
  const controls = h('div', 'wg-controls')
  const out = h('div', 'wg-out')

  const methodSel = select([['GET', 'GET'], ['POST', 'POST']], state.method, v => { state.method = v; render() })
  controls.append(
    field('method', methodSel),
    field('name', textInput(state.name, v => { state.name = v; render() }, { width: '110px' })),
    field('email', textInput(state.email, v => { state.email = v; render() }, { width: '180px' })),
    button('Send ▶', 'btn-primary', render),
  )
  body.append(controls, out)

  function render() {
    const pairs = [['name', state.name], ['email', state.email]]
    const encoded = pairs.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')
    out.innerHTML = ''
    out.append(h('div', 'wg-subhead', 'the browser sends'))
    if (state.method === 'GET') {
      out.append(h('div', 'wg-code-line', `GET /process.php?${encoded}`))
      out.append(h('div', 'wg-kpi dim', 'the query string is visible in the address bar and in the server log'))
    } else {
      out.append(h('div', 'wg-code-line', 'POST /process.php'))
      out.append(h('div', 'wg-code-line', encoded))
      out.append(h('div', 'wg-kpi dim', 'the body is not in the address bar'))
    }
    out.append(h('div', 'wg-subhead', 'PHP receives'))
    const t = h('table', 'wg-table')
    const head = h('tr')
    head.append(h('th', null, 'superglobal'), h('th', null, 'key'), h('th', null, 'value'))
    t.append(head)
    const sg = state.method === 'GET' ? '$_GET' : '$_POST'
    for (const [k, v] of pairs) {
      const tr = h('tr')
      tr.append(h('td', null, sg), h('td', null, k), h('td', null, v))
      t.append(tr)
    }
    out.append(t)
    out.append(h('div', 'wg-verdict', `read it with ${sg}['name'] and ${sg}['email'] — the other superglobal is empty.`))
  }

  render()
}

// ─────────────────────────────── SQL ───────────────────────────────

function mountSql(root) {
  const body = shell(root, 'SQL lab', 'build the query, press Run, watch the rows')
  let state = { rows: SQL_TABLE.rows.map(r => ({ ...r })) }
  let op = 'select'
  let fields = ['name', 'city']
  let where = { field: 'city', op: '=', value: 'Riyadh' }
  let updateField = 'grade'
  let updateValue = 'A'
  let insert = { name: 'Nada', grade: 'B', city: 'Abha' }

  const controls = h('div', 'wg-controls')
  const whereRow = h('div', 'wg-controls')
  const valueRow = h('div', 'wg-controls')
  const sqlLine = h('div', 'wg-code-line')
  const result = h('div', 'wg-out')

  const opSel = select([
    ['select', 'SELECT'], ['insert', 'INSERT'], ['update', 'UPDATE'], ['delete', 'DELETE'],
  ], op, v => { op = v; sync() })

  const fieldBoxes = SQL_TABLE.fields.map(f => {
    const lab = h('label', 'wg-toggle')
    const box = h('input')
    box.type = 'checkbox'
    box.checked = fields.includes(f)
    box.addEventListener('change', () => {
      fields = fieldBoxes.filter(x => x.box.checked).map(x => x.f)
      sync()
    })
    lab.append(box, h('span', null, f))
    return { f, box, lab }
  })
  const fieldWrap = h('div', 'wg-conds', fieldBoxes.map(x => x.lab))

  const whereField = select(SQL_TABLE.fields.map(f => [f, f]), where.field, v => { where.field = v; sync() })
  const whereOp = select([['=', '='], ['!=', '!='], ['>', '>'], ['<', '<'], ['LIKE', 'LIKE']], where.op, v => { where.op = v; sync() })
  const whereValue = textInput(where.value, v => { where.value = v; sync() }, { width: '110px' })
  whereRow.append(
    field('where', whereField),
    field('operator', whereOp),
    field('value', whereValue),
    button('Clear where', '', () => { where = { field: '', op: '=', value: '' }; sync() }),
  )

  const updateFieldSel = select(SQL_TABLE.fields.map(f => [f, f]), updateField, v => { updateField = v; sync() })
  const updateValueInput = textInput(updateValue, v => { updateValue = v; sync() }, { width: '100px' })
  const insertInputs = ['name', 'grade', 'city'].map(f =>
    field(f, textInput(insert[f], v => { insert[f] = v; sync() }, { width: '100px' })))
  valueRow.append(field('set field', updateFieldSel), field('to', updateValueInput), ...insertInputs)

  controls.append(field('statement', opSel), button('Run ▶', 'btn-primary', run), button('Reset table', '', reset))
  body.append(controls, fieldWrap, whereRow, valueRow, sqlLine, result)

  function currentStatement() {
    if (op === 'select') return { op, fields, where }
    if (op === 'insert') return { op, fields, values: [0, insert.name, insert.grade, insert.city] }
    if (op === 'update') return { op, fields: [updateField], values: [updateValue], where }
    return { op, where }
  }

  function sync() {
    whereRow.hidden = op === 'insert'
    valueRow.hidden = op === 'select' || op === 'delete'
    fieldWrap.hidden = op !== 'select'
    for (const { f, lab } of fieldBoxes) lab.hidden = op === 'insert' || op === 'update'
    updateFieldSel.parentElement.hidden = op !== 'update'
    updateValueInput.parentElement.hidden = op !== 'update'
    for (const el of insertInputs) el.hidden = op !== 'insert'
    const st = currentStatement()
    const nextId = Math.max(0, ...state.rows.map(r => r.id)) + 1
    sqlLine.textContent = st.op === 'insert'
      ? `INSERT INTO students (id, name, grade, city) VALUES (${nextId}, '${insert.name}', '${insert.grade}', '${insert.city}')`
      : sqlPreview(st)
  }

  // A preview that does not mutate anything: the real statement runs on Run.
  function sqlPreview(st) {
    if (st.op === 'select') {
      const cols = st.fields?.length ? st.fields.join(', ') : '*'
      return `SELECT ${cols} FROM students` + whereSQL(st.where)
    }
    if (st.op === 'update') {
      return `UPDATE students SET ${st.fields[0]} = '${st.values[0]}'` + whereSQL(st.where)
    }
    if (st.op === 'delete') return 'DELETE FROM students' + whereSQL(st.where)
    return ''
  }

  function whereSQL(w) {
    if (!w || !w.field || w.value === '') return ''
    return ` WHERE ${w.field} ${w.op} ${typeof w.value === 'number' ? w.value : `'${w.value}'`}`
  }

  function run() {
    const st = currentStatement()
    const res = sqlRun(state, st)
    if (st.op !== 'select') state = { rows: res.rows }
    sqlLine.textContent = res.sql
    result.innerHTML = ''
    result.append(h('div', 'wg-kpi', res.message))
    const rows = res.rows.map(r => res.fields.map(f => r[f]))
    result.append(table(res.fields, rows))
  }

  function reset() {
    state = { rows: SQL_TABLE.rows.map(r => ({ ...r })) }
    result.innerHTML = ''
    sync()
  }

  sync()
  run()
}


// ───────────────────────────── DOM tree ─────────────────────────────

function nodeLabel(n) {
  let s = '<' + n.tag
  if (n.id) s += ` id="${n.id}"`
  if (n.class) s += ` class="${n.class}"`
  s += '>'
  if (n.text) s += ' ' + n.text
  return s
}

function mountDomTree(root) {
  const body = shell(root, 'DOM tree lab', 'type a selector and watch the matches light up')
  let selector = 'li.item'
  const input = textInput(selector, v => { selector = v; render() }, { width: '180px', placeholder: 'li.item' })
  const controls = h('div', 'wg-controls')
  controls.append(field('querySelectorAll', input))
  for (const preset of ['li', '.item', '#list', 'li.last', 'h1, p']) {
    controls.append(button(preset, '', () => {
      selector = preset
      input.value = preset
      render()
    }))
  }
  const tree = h('div', 'wg-tree')
  const stats = h('div', 'wg-summary')
  const verdict = h('div', 'wg-verdict')
  body.append(controls, tree, stats, verdict)

  function render() {
    const matches = new Set(selectNodes(DOM_TREE, selector))
    tree.innerHTML = ''
    const walk = (n, depth) => {
      const row = h('div', 'wg-tree-row')
      row.style.paddingLeft = depth * 18 + 'px'
      row.append(h('span', 'wg-tree-node' + (matches.has(n) ? ' wg-tree-on' : ''), nodeLabel(n)))
      tree.append(row)
      for (const c of n.children || []) walk(c, depth + 1)
    }
    walk(DOM_TREE, 0)
    stats.innerHTML = ''
    stats.append(h('span', 'wg-kpi', `${matches.size} match${matches.size === 1 ? '' : 'es'}`))
    verdict.className = 'wg-verdict ' + (matches.size ? 'good' : 'bad')
    verdict.textContent = matches.size
      ? `"${selector}" selects ${matches.size} element${matches.size === 1 ? '' : 's'}.`
      : `"${selector}" matches nothing — check the tag, class or id.`
  }

  render()
}

// ─────────────────────────── DOM manipulation ───────────────────────────

function mountDomManip(root) {
  const body = shell(root, 'DOM manipulation lab', 'each button runs one real DOM operation')
  let state = { title: 'My page', intro: 'Hello', items: ['One', 'Two', 'Three'], highlight: false, color: '' }
  let code = '// press a button'
  const preview = h('div', 'wg-preview')
  const codeLine = h('div', 'wg-code-line')
  const controls = h('div', 'wg-controls')
  const ops = [
    ['text', 'change heading'],
    ['class', 'toggle class'],
    ['style', 'toggle red'],
    ['add', 'add <li>'],
    ['remove', 'remove <li>'],
  ]
  for (const [op, label] of ops) {
    controls.append(button(label, '', () => {
      const r = applyDomOp(state, op)
      state = r.state
      code = r.code
      render()
    }))
  }
  controls.append(button('Reset', '', () => {
    state = { title: 'My page', intro: 'Hello', items: ['One', 'Two', 'Three'], highlight: false, color: '' }
    code = '// press a button'
    render()
  }))
  body.append(preview, codeLine, controls)

  function render() {
    preview.innerHTML = ''
    const h1 = h('h1', null, state.title)
    const p = h('p', 'wg-intro', state.intro)
    if (state.highlight) p.classList.add('wg-highlight')
    if (state.color) p.style.color = state.color
    const ul = h('ul', 'wg-list')
    for (const item of state.items) ul.append(h('li', null, item))
    preview.append(h1, p, ul)
    codeLine.textContent = code
  }

  render()
}

// ─────────────────────────── event propagation ───────────────────────────

function mountEvents(root) {
  const body = shell(root, 'Event lab', 'one click, three listeners — capture then bubble')
  let capture = true
  let stop = false
  let log = []
  let shown = 0
  let target = 'inner'

  const stage = h('div', 'wg-events')
  const outer = h('div', 'wg-ebox wg-ebox-outer', 'outer')
  const middle = h('div', 'wg-ebox wg-ebox-middle', 'middle')
  const inner = h('div', 'wg-ebox wg-ebox-inner', 'inner — click me')
  middle.append(inner)
  outer.append(middle)
  stage.append(outer)

  const logList = h('ol', 'wg-log')
  const verdict = h('div', 'wg-verdict')
  const controls = h('div', 'wg-controls')
  const capWrap = h('label', 'wg-toggle')
  const capBox = h('input')
  capBox.type = 'checkbox'
  capBox.checked = true
  capBox.addEventListener('change', () => { capture = capBox.checked; fire() })
  capWrap.append(capBox, h('span', null, 'capture phase'))
  const stopWrap = h('label', 'wg-toggle')
  const stopBox = h('input')
  stopBox.type = 'checkbox'
  stopBox.addEventListener('change', () => { stop = stopBox.checked; fire() })
  stopWrap.append(stopBox, h('span', null, 'stopPropagation on middle'))

  controls.append(button('Fire click ▶', 'btn-primary', fire), button('Next step', '', next), capWrap, stopWrap)
  body.append(stage, logList, verdict, controls)

  inner.addEventListener('click', e => { e.stopPropagation?.(); fire() })

  function fire() {
    log = eventPath({ stopAt: stop ? 'middle' : null, capture })
    shown = 0
    next()
  }

  function next() {
    if (shown < log.length) shown++
    render()
  }

  function render() {
    for (const [id, el] of [['outer', outer], ['middle', middle], ['inner', inner]]) {
      el.classList.toggle('wg-ebox-on', log.slice(0, shown).at(-1)?.id === id)
    }
    logList.innerHTML = ''
    for (const entry of log.slice(0, shown)) {
      logList.append(h('li', null, `${entry.phase.padEnd(7)} ${entry.id}`))
    }
    const last = log[shown - 1]
    if (!last) {
      verdict.className = 'wg-verdict'
      verdict.textContent = 'Press Fire click, then step through the listeners.'
    } else if (last.phase === 'stop') {
      verdict.className = 'wg-verdict bad'
      verdict.textContent = 'stopPropagation stopped the bubble at middle — outer never hears the click.'
    } else if (shown === log.length) {
      verdict.className = 'wg-verdict good'
      verdict.textContent = capture
        ? 'Done: capture ran outer → inner, then the bubble ran inner → outer.'
        : 'Done: no capture phase, so only the bubble ran inner → outer.'
    } else {
      verdict.className = 'wg-verdict'
      verdict.textContent = `${last.phase} listener on ${last.id} — press Next step.`
    }
  }

  render()
}

// ───────────────────────────── PHP variables ─────────────────────────────

function mountPhpVars(root) {
  const body = shell(root, 'PHP variables lab', 'type a value, see the echo')
  let name = 'Ali'
  let age = 20
  let city = 'Riyadh'
  const controls = h('div', 'wg-controls')
  controls.append(
    field('name', textInput(name, v => { name = v; render() }, { width: '110px' })),
    field('age', num(age, v => { age = v; render() }, { min: 0, max: 120 })),
    field('city', textInput(city, v => { city = v; render() }, { width: '110px' })),
  )
  const code = h('pre', 'wg-code-line')
  const output = h('pre', 'wg-out-pre')
  body.append(controls, h('div', 'wg-subhead', 'the PHP'), code, h('div', 'wg-subhead', 'the browser receives'), output)

  function render() {
    const r = phpEcho({ name, age, city })
    code.textContent = r.code
    output.textContent = r.output
  }

  render()
}

// ───────────────────────────── PHP arrays ─────────────────────────────

function mountPhpArray(root) {
  const body = shell(root, 'PHP array lab', 'PHP sorts values and renumbers the keys')
  let arr = [3, 1, 2]
  let value = 4
  let result = null
  let code = '// press a function'
  const chips = h('div', 'wg-chips')
  const stats = h('div', 'wg-summary')
  const codeLine = h('div', 'wg-code-line')
  const controls = h('div', 'wg-controls')
  const actions = [
    ['push', 'array_push'], ['pop', 'array_pop'], ['sort', 'sort'],
    ['keys', 'array_keys'], ['count', 'count'], ['implode', 'implode'],
  ]
  controls.append(field('value', num(value, v => { value = v }, { min: -99, max: 999 })))
  for (const [op, label] of actions) {
    controls.append(button(label, '', () => {
      const r = phpArrayOp({ op, arr, value })
      arr = r.arr
      result = r.result
      code = r.code
      render()
    }))
  }
  controls.append(button('Reset', '', () => {
    arr = [3, 1, 2]
    result = null
    code = '// press a function'
    render()
  }))
  body.append(controls, chips, stats, codeLine)

  function render() {
    chips.innerHTML = ''
    arr.forEach((v, i) => chips.append(h('span', 'wg-chip wg-chip-now', `${i} => ${v}`)))
    stats.innerHTML = ''
    if (result !== null) {
      stats.append(h('span', 'wg-kpi', 'returned: ' + JSON.stringify(result)))
    }
    stats.append(h('span', 'wg-kpi dim', `count = ${arr.length}`))
    codeLine.textContent = code
  }

  render()
}

// ───────────────────────────── PHP + MySQL ─────────────────────────────

const PHP_QUERIES = [
  { label: 'all students', stmt: { op: 'select', fields: [], where: null } },
  { label: 'from Riyadh', stmt: { op: 'select', fields: ['name', 'grade'], where: { field: 'city', op: '=', value: 'Riyadh' } } },
  { label: 'grade A', stmt: { op: 'select', fields: ['name', 'city'], where: { field: 'grade', op: '=', value: 'A' } } },
]

function mountPhpDb(root) {
  const body = shell(root, 'PHP + MySQL lab', 'the same query, wrapped in mysqli')
  let which = 0
  const state = { rows: SQL_TABLE.rows.map(r => ({ ...r })) }
  const controls = h('div', 'wg-controls')
  const sel = select(PHP_QUERIES.map((q, i) => [String(i), q.label]), '0', v => { which = Number(v); render() })
  controls.append(field('query', sel))
  const code = h('pre', 'wg-code-line')
  const out = h('div', 'wg-out')
  body.append(controls, h('div', 'wg-subhead', 'the PHP'), code, h('div', 'wg-subhead', 'the rows'), out)

  function render() {
    const r = phpDb(state, PHP_QUERIES[which].stmt)
    code.textContent = r.code
    out.innerHTML = ''
    out.append(h('div', 'wg-kpi', r.message))
    out.append(table(r.fields, r.rows.map(row => r.fields.map(f => row[f]))))
  }

  render()
}

// ───────────────────────────── password hashing ─────────────────────────────

function mountPhpHash(root) {
  const body = shell(root, 'Password hashing lab', 'store the hash, compare the hash')
  let salt = 'x9f2'
  let pw = 'Summer2026!'
  let attempt = 'Summer2026!'
  const stored = () => fakeHash(pw, salt)
  const pwInput = textInput(pw, v => { pw = v; render() }, { width: '100%' })
  const attemptInput = textInput(attempt, v => { attempt = v; render() }, { width: '100%' })
  const storedLine = h('pre', 'wg-code-line')
  const verdict = h('div', 'wg-verdict')
  const controls = h('div', 'wg-controls')
  controls.append(button('New random salt', '', () => {
    salt = salt === 'x9f2' ? 'k2p7' : 'x9f2'
    render()
  }))
  body.append(
    field('password the user chose', pwInput),
    h('div', 'wg-subhead', 'stored in the database'),
    storedLine,
    field('password typed at login', attemptInput),
    verdict,
    controls,
    h('div', 'wg-kpi dim', 'Simulated hash for the lab. PHP stores password_hash($pw, PASSWORD_DEFAULT) — bcrypt with a random salt — and checks it with password_verify.'),
  )

  function render() {
    storedLine.textContent = stored()
    const ok = fakeHash(attempt, salt) === stored()
    verdict.className = 'wg-verdict ' + (ok ? 'good' : 'bad')
    verdict.textContent = ok
      ? 'password_verify says true — the hashes match without the database ever holding the password.'
      : 'password_verify says false — one character off gives a completely different hash.'
  }

  render()
}

export const WEB_MOUNTS = {
  jsrun: mountJsRun,
  jsarray: mountJsArray,
  jsform: mountJsForm,
  phprequest: mountPhpRequest,
  sql: mountSql,
  domtree: mountDomTree,
  dommanip: mountDomManip,
  events: mountEvents,
  phpvars: mountPhpVars,
  phparray: mountPhpArray,
  phpdb: mountPhpDb,
  phphash: mountPhpHash,
}
