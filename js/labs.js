// Pure logic for the SEC and WEB labs. Kept apart from the OS simulators so
// each subject's arithmetic can be tested on its own.

// ── SEC ──────────────────────────────────────────────────────────────

/**
 * One toy Feistel round on an 8-bit block half:
 *   L' = R,  R' = L XOR F(R, key)
 * with F = XOR. Four rounds, then the halves are swapped once more — the
 * same shape DES uses, small enough to follow by eye.
 */
export function feistelRounds(l, r, keys) {
  let L = l & 0xff
  let R = r & 0xff
  const steps = []
  keys.forEach((key, i) => {
    const f = (R ^ key) & 0xff
    const nextL = R
    const nextR = (L ^ f) & 0xff
    steps.push({ round: i + 1, l: L, r: R, key, f, nextL, nextR })
    L = nextL
    R = nextR
  })
  return { steps, l: L, r: R, block: (L << 8) | R }
}

/** Undo the rounds: apply the keys backwards, then swap the halves back. */
export function feistelUndo(l, r, keys) {
  let L = l & 0xff
  let R = r & 0xff
  for (let i = keys.length - 1; i >= 0; i--) {
    const f = (L ^ keys[i]) & 0xff
    const prevL = (R ^ f) & 0xff
    const prevR = L
    L = prevL
    R = prevR
  }
  return { l: L, r: R, block: (L << 8) | R }
}

function egcd(a, b) {
  if (b === 0) return [a, 1, 0]
  const [g, x, y] = egcd(b, a % b)
  return [g, y, x - Math.floor(a / b) * y]
}

export function modInverse(e, phi) {
  const [g, x] = egcd(e % phi, phi)
  if (g !== 1) return null
  return ((x % phi) + phi) % phi
}

export function isPrime(n) {
  if (n < 2) return false
  for (let i = 2; i * i <= n; i++) if (n % i === 0) return false
  return true
}

export function modPow(base, exp, mod) {
  let result = 1
  let b = base % mod
  let e = exp
  while (e > 0) {
    if (e & 1) result = (result * b) % mod
    b = (b * b) % mod
    e >>= 1
  }
  return result
}

/** RSA key generation and one encrypt/decrypt, with the exam's small numbers. */
export function rsa({ p, q, e, m }) {
  const n = p * q
  const phi = (p - 1) * (q - 1)
  if (!isPrime(p) || !isPrime(q)) return { error: 'p and q must both be prime' }
  if (p === q) return { error: 'p and q must be different primes' }
  const d = modInverse(e, phi)
  if (d === null) return { error: `e = ${e} shares a factor with ø = ${phi} — pick a coprime e` }
  if (m >= n) return { error: `the message must be smaller than n = ${n}` }
  const c = modPow(m, e, n)
  const back = modPow(c, d, n)
  return { n, phi, d, c, back, ok: back === m }
}

/** Diffie–Hellman: both sides must land on the same secret. */
export function diffieHellman({ p, g, a, b }) {
  const A = modPow(g, a, p)
  const B = modPow(g, b, p)
  const sA = modPow(B, a, p)
  const sB = modPow(A, b, p)
  return { A, B, sA, sB, equal: sA === sB }
}

/** The lecture's simple hash: XOR the same position of every block. */
export function xorHash(blocks) {
  let digest = 0
  for (const b of blocks) digest ^= b
  return digest & 0xff
}

/**
 * First-match firewall. A rule matches when every field is "any" or equal
 * to the packet's; the default after the list is deny.
 */
export function firewallCheck(rules, packet) {
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i]
    const protoOK = r.proto === 'any' || r.proto === packet.proto
    const portOK = r.port === 'any' || Number(r.port) === Number(packet.port)
    const srcOK = r.src === 'any' || packet.src.startsWith(r.src)
    if (protoOK && portOK && srcOK) return { allowed: r.action === 'allow', index: i, rule: r }
  }
  return { allowed: false, index: -1, rule: null }
}

// ── WEB / SQL ────────────────────────────────────────────────────────

export const SQL_TABLE = {
  name: 'students',
  fields: ['id', 'name', 'grade', 'city'],
  rows: [
    { id: 1, name: 'Ali', grade: 'A', city: 'Riyadh' },
    { id: 2, name: 'Sara', grade: 'B', city: 'Jeddah' },
    { id: 3, name: 'Omar', grade: 'A', city: 'Riyadh' },
    { id: 4, name: 'Lina', grade: 'C', city: 'Dammam' },
  ],
}

const quote = v => (typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`)

/** Build the SQL the builder is describing. */
export function sqlText({ op, fields, values, where }) {
  if (op === 'select') {
    const cols = fields?.length ? fields.join(', ') : '*'
    return `SELECT ${cols} FROM students` + whereText(where)
  }
  if (op === 'insert') {
    return `INSERT INTO students (${SQL_TABLE.fields.join(', ')}) VALUES (${values.map(quote).join(', ')})`
  }
  if (op === 'update') {
    return `UPDATE students SET ${fields.map((f, i) => `${f} = ${quote(values[i])}`).join(', ')}` + whereText(where)
  }
  if (op === 'delete') return `DELETE FROM students` + whereText(where)
  return ''
}

function whereText(where) {
  if (!where || !where.field || where.value === '') return ''
  return ` WHERE ${where.field} ${where.op} ${quote(where.value)}`
}

function matches(row, where) {
  if (!where || !where.field) return true
  const a = row[where.field]
  const b = where.value
  const numeric = typeof a === 'number' && !Number.isNaN(Number(b))
  const left = numeric ? Number(a) : String(a)
  const right = numeric ? Number(b) : String(b)
  switch (where.op) {
    case '=': return left === right
    case '!=': return left !== right
    case '>': return left > right
    case '<': return left < right
    case 'LIKE': return String(a).toLowerCase().includes(String(b).toLowerCase())
    default: return true
  }
}

/** Run one statement against a copy of the sample table. */
export function sqlRun(state, { op, fields, values, where }) {
  const sql = sqlText({ op, fields, values, where })
  const rows = state.rows.map(r => ({ ...r }))
  if (op === 'select') {
    const picked = rows.filter(r => matches(r, where))
    const cols = fields?.length ? fields : SQL_TABLE.fields
    return {
      sql,
      rows: picked.map(r => Object.fromEntries(cols.map(c => [c, r[c]]))),
      fields: cols,
      message: `${picked.length} row${picked.length === 1 ? '' : 's'} returned`,
    }
  }
  if (op === 'insert') {
    const id = Math.max(0, ...rows.map(r => r.id)) + 1
    rows.push({ id, name: values[1], grade: values[2], city: values[3] })
    return { sql, rows, fields: SQL_TABLE.fields, message: `1 row inserted (id ${id})` }
  }
  if (op === 'update') {
    let n = 0
    for (const r of rows) {
      if (!matches(r, where)) continue
      fields.forEach((f, i) => { r[f] = values[i] })
      n++
    }
    return { sql, rows, fields: SQL_TABLE.fields, message: `${n} row${n === 1 ? '' : 's'} updated` }
  }
  if (op === 'delete') {
    const kept = rows.filter(r => !matches(r, where))
    const n = rows.length - kept.length
    return { sql, rows: kept, fields: SQL_TABLE.fields, message: `${n} row${n === 1 ? '' : 's'} deleted` }
  }
  return { sql, rows, fields: SQL_TABLE.fields, message: '' }
}

// ── SEC: protocols, people, risk, malware, detection, flooding ───────

/** The TLS handshake as the lecture tells it: six messages, one session key. */
export const TLS_STEPS = [
  { from: 'client', to: 'server', label: 'ClientHello', detail: 'client random + the cipher suites it supports' },
  { from: 'server', to: 'client', label: 'ServerHello + certificate', detail: 'chosen cipher + the server\'s public-key certificate' },
  { from: 'client', to: 'client', label: 'Verify the certificate', detail: 'check the CA signature and the name — no key is sent yet' },
  { from: 'client', to: 'server', label: 'Key exchange', detail: 'pre-master secret encrypted with the server\'s public key' },
  { from: 'both', to: 'both', label: 'Finished', detail: 'both sides derive the same session key and prove it' },
  { from: 'client', to: 'server', label: 'Encrypted data', detail: 'AES with the session key — public-key crypto is done' },
]

const COMMON_PASSWORDS = [
  'password', '123456', '12345678', 'qwerty', 'letmein', 'admin',
  'welcome', 'iloveyou', 'monkey', 'dragon', 'football', 'abc123',
]

/**
 * A deliberately simple strength estimate: size of the alphabet times length.
 * It is not a crack-time oracle, but it shows why length beats one symbol.
 */
export function passwordStrength(pw) {
  let pool = 0
  if (/[a-z]/.test(pw)) pool += 26
  if (/[A-Z]/.test(pw)) pool += 26
  if (/[0-9]/.test(pw)) pool += 10
  if (/[^a-zA-Z0-9]/.test(pw)) pool += 33
  const bits = pw.length && pool ? Math.round(pw.length * Math.log2(pool)) : 0
  const common = COMMON_PASSWORDS.includes(pw.toLowerCase())
  const level = common || bits < 28 ? 'weak' : bits < 60 ? 'medium' : 'strong'
  const notes = []
  if (common) notes.push('it is on every attacker\'s first list')
  if (pw.length < 12) notes.push('12+ characters matters more than one extra symbol')
  if (pw && !/[^a-zA-Z0-9]/.test(pw)) notes.push('no symbol, so the alphabet is only letters and digits')
  if (!pw) notes.push('type a password to see the estimate')
  return { bits, pool, common, level, notes }
}

/** Incident response, in the order the lecture gives it. */
export const IR_PHASES = [
  'Preparation',
  'Detection and analysis',
  'Containment',
  'Eradication',
  'Recovery',
  'Lessons learned',
]

export function checkOrder(order) {
  const wrong = order
    .map((p, i) => (p === IR_PHASES[i] ? -1 : i))
    .filter(i => i >= 0)
  return { correct: wrong.length === 0, wrong }
}

/** Likelihood × impact on the lecture's 5×5 matrix. */
export function riskScore(likelihood, impact) {
  const l = Math.min(5, Math.max(1, likelihood))
  const i = Math.min(5, Math.max(1, impact))
  const score = l * i
  const level = score >= 15 ? 'critical' : score >= 10 ? 'high' : score >= 5 ? 'medium' : 'low'
  const treatment =
    level === 'critical' ? 'avoid the activity or transfer the risk'
    : level === 'high' ? 'mitigate, and transfer what is left'
    : level === 'medium' ? 'mitigate with a control'
    : 'accept it and monitor'
  return { score, level, treatment }
}

/**
 * A worm on a small grid: every infected host infects its four neighbours each
 * round. `patched` freezes the spread, which is what a patch does.
 */
export function malwareSpread({ size = 5, infected = [12], rounds = 5, patched = false } = {}) {
  let cur = new Set(infected)
  const history = [new Set(cur)]
  for (let r = 0; r < rounds; r++) {
    if (patched) {
      history.push(new Set(cur))
      continue
    }
    const next = new Set(cur)
    for (const idx of cur) {
      const x = idx % size
      const y = Math.floor(idx / size)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx
        const ny = y + dy
        if (nx >= 0 && nx < size && ny >= 0 && ny < size) next.add(ny * size + nx)
      }
    }
    cur = next
    history.push(new Set(cur))
  }
  return history
}

/**
 * Three signatures over a packet stream: a port scan, a SYN flood and a
 * blocklisted source. Stateful, because that is the point of an IDS.
 */
export function idsScan(packets) {
  const portsBySrc = new Map()
  const synByService = new Map()
  return packets.map(p => {
    const alerts = []
    const ports = portsBySrc.get(p.src) || new Set()
    const before = ports.size
    ports.add(p.port)
    portsBySrc.set(p.src, ports)
    if (ports.size > before && ports.size >= 3) {
      alerts.push('port scan — 3+ ports from one source')
    }

    if (p.flags === 'SYN') {
      const key = p.dst + ':' + p.port
      const n = (synByService.get(key) || 0) + 1
      synByService.set(key, n)
      if (n >= 4) alerts.push('SYN flood — 4+ SYNs to one service')
    }
    if (p.bad) alerts.push('blocklisted source')
    return { ...p, alerts, alert: alerts.length > 0 }
  })
}

/**
 * Half-open connections in a fixed backlog. Attack SYNs fill it; a legitimate
 * ACK that finds no slot is dropped. SYN cookies keep no state at all.
 */
export function synFlood({ queueSize = 4, arrivals, cookies = false }) {
  const queue = []
  const steps = []
  for (const a of arrivals) {
    let note
    if (a.kind === 'syn') {
      if (cookies) note = `SYN ${a.id}: cookie sent, no state kept`
      else if (queue.length < queueSize) {
        queue.push(a.id)
        note = `SYN ${a.id}: half-open slot ${queue.length}/${queueSize}`
      } else note = `SYN ${a.id}: backlog full — dropped`
    } else if (cookies) {
      note = `ACK ${a.id}: cookie verified, connection opened`
    } else {
      const at = queue.indexOf(a.id)
      if (at >= 0) {
        queue.splice(at, 1)
        note = `ACK ${a.id}: connection opened, slot freed`
      } else note = `ACK ${a.id}: no matching half-open connection — dropped`
    }
    steps.push({ ...a, queue: [...queue], note })
  }
  return { steps, dropped: steps.filter(s => s.note.includes('dropped')).length }
}

// ── WEB: DOM, events, PHP and the database round trip ────────────────

export const DOM_TREE = {
  tag: 'html',
  children: [
    {
      tag: 'body',
      children: [
        { tag: 'h1', id: 'title', text: 'My page' },
        { tag: 'p', class: 'intro', text: 'Hello' },
        {
          tag: 'ul',
          id: 'list',
          children: [
            { tag: 'li', class: 'item', text: 'One' },
            { tag: 'li', class: 'item', text: 'Two' },
            { tag: 'li', class: 'last', text: 'Three' },
          ],
        },
      ],
    },
  ],
}

/** Only the selectors the card uses: tag, .class, #id, tag.class, comma lists. */
export function selectNodes(tree, selector) {
  const sel = String(selector || '').trim()
  if (!sel) return []
  const tests = sel.split(',').map(part => {
    const p = part.trim()
    const tag = p.match(/^[a-zA-Z][\w-]*/)?.[0]?.toLowerCase()
    const classes = [...p.matchAll(/\.([\w-]+)/g)].map(m => m[1])
    const id = p.match(/#([\w-]+)/)?.[1]
    return node => {
      if (tag && node.tag !== tag) return false
      if (id && node.id !== id) return false
      const own = String(node.class || '').split(/\s+/).filter(Boolean)
      if (classes.some(c => !own.includes(c))) return false
      return true
    }
  })
  const out = []
  const walk = n => {
    if (tests.some(t => t(n))) out.push(n)
    for (const c of n.children || []) walk(c)
  }
  walk(tree)
  return out
}

/** One DOM mutation at a time, with the line of JavaScript that does it. */
export function applyDomOp(state, op) {
  const s = {
    ...state,
    items: [...state.items],
  }
  switch (op) {
    case 'text':
      s.title = 'Updated by JavaScript'
      return { state: s, code: 'document.querySelector("h1").textContent = "Updated by JavaScript"' }
    case 'class':
      s.highlight = !s.highlight
      return { state: s, code: 'document.querySelector("p").classList.toggle("highlight")' }
    case 'style':
      s.color = s.color === 'red' ? '' : 'red'
      return { state: s, code: 'document.querySelector("p").style.color = "red"' }
    case 'add':
      s.items.push('Four')
      return { state: s, code: 'const li = document.createElement("li"); li.textContent = "Four"; list.append(li)' }
    case 'remove':
      s.items.pop()
      return { state: s, code: 'document.querySelector("li:last-child").remove()' }
    default:
      return { state: s, code: '' }
  }
}

/**
 * The same click seen by every element: capture outer→inner, target, then
 * bubble inner→outer. stopAt cuts the bubble short after that element.
 */
export function eventPath({ stopAt = null, capture = true } = {}) {
  const chain = ['outer', 'middle', 'inner']
  const log = []
  if (capture) for (const id of chain) log.push({ phase: 'capture', id })
  log.push({ phase: 'target', id: 'inner' })
  for (const id of [...chain].reverse()) {
    log.push({ phase: 'bubble', id })
    if (id === stopAt) {
      log.push({ phase: 'stop', id })
      break
    }
  }
  return log
}

/** The PHP that would produce the echoed line, and the line itself. */
export function phpEcho({ name = 'Ali', age = 20, city = 'Riyadh' } = {}) {
  const safeName = String(name).replace(/"/g, '\\"')
  const n = Number(age) || 0
  const code = `<?php
$name = "${safeName}";
$age = ${n};
$city = "${String(city).replace(/"/g, '\\"')}";
echo "Hello, $name. You are $age.";`
  return { code, output: `Hello, ${name}. You are ${n}.` }
}

/** Indexed-array operations with PHP's names and its reindexing sort. */
export function phpArrayOp({ op, arr, value = '' } = {}) {
  const a = [...arr]
  let result
  let code
  switch (op) {
    case 'push':
      a.push(value)
      result = a.length
      code = `array_push($a, "${value}");  // now ${a.length} elements`
      break
    case 'pop':
      result = a.pop()
      code = '$last = array_pop($a);'
      break
    case 'sort':
      a.sort((x, y) => Number(x) - Number(y) || String(x).localeCompare(String(y)))
      result = a
      code = 'sort($a);  // values only, keys are renumbered from 0'
      break
    case 'keys':
      result = a.map((_, i) => i)
      code = '$keys = array_keys($a);'
      break
    case 'count':
      result = a.length
      code = 'echo count($a);'
      break
    case 'implode':
      result = a.join(', ')
      code = 'echo implode(", ", $a);'
      break
    default:
      result = a
      code = ''
  }
  return { arr: a, result, code }
}

/** A SELECT through mysqli: the SQL, the PHP around it, and the rows. */
export function phpDb(state, stmt) {
  const res = sqlRun(state, stmt)
  const code = `<?php
$conn = new mysqli("localhost", "user", "pass", "school");
$sql = "${res.sql}";
$result = $conn->query($sql);
while ($row = $result->fetch_assoc()) {
    echo $row["name"] . "\\n";
}`
  return { ...res, code }
}

/**
 * A stand-in for password_hash: deterministic so the lab can show a stored
 * string and verify it. PHP's real function is bcrypt with a random salt.
 */
export function fakeHash(pw, salt = 'x9f2') {
  let h = 2166136261
  const s = salt + pw
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const hex = (h >>> 0).toString(16).padStart(8, '0')
  return `$2y$10$${salt}${hex}`
}
