// SEC labs: the crypto arithmetic, a handshake you can step, a risk matrix,
// a malware grid, an IDS log and a SYN-flood backlog.
// Same contract as the OS labs: the card writes a placeholder and this mounts.

import { h, button, select, num, field, shell, textInput, table } from './widget-dom.js'
import {
  feistelRounds, feistelUndo, rsa, diffieHellman, xorHash, firewallCheck,
  TLS_STEPS, passwordStrength, IR_PHASES, checkOrder, riskScore,
  malwareSpread, idsScan, synFlood,
} from './labs.js'

const hex = n => '0x' + n.toString(16).toUpperCase().padStart(2, '0')

function mountFeistel(root) {
  const body = shell(root, 'Feistel lab', 'four rounds, then undo them')
  let l = 0x12
  let r = 0x34
  const keys = [0x0a, 0x0b, 0x0c, 0x0d]
  let shown = 0

  const controls = h('div', 'wg-controls')
  const out = h('div', 'wg-out')
  controls.append(
    field('left L', num(l, v => { l = v & 0xff; reset() }, { min: 0, max: 255 })),
    field('right R', num(r, v => { r = v & 0xff; reset() }, { min: 0, max: 255 })),
    button('Next round ▶', 'btn-primary', () => step()),
    button('Undo all', '', () => undo()),
    button('Reset', '', reset),
  )
  body.append(controls, out)

  const enc = () => feistelRounds(l, r, keys)
  let rounds = enc()

  function reset() {
    rounds = enc()
    shown = 0
    render()
  }

  function step() {
    if (shown < rounds.steps.length) shown++
    render()
  }

  function undo() {
    shown = -1
    render()
  }

  function render() {
    out.innerHTML = ''
    out.append(h('div', 'wg-kpi', `keys: ${keys.map(hex).join('  ')}`))

    if (shown === -1) {
      const dec = feistelUndo(rounds.l, rounds.r, keys)
      out.append(
        h('div', 'wg-subhead', 'decrypt: same keys, backwards'),
        h('div', 'wg-verdict good', `cipher ${hex(rounds.l)} ${hex(rounds.r)} → plaintext ${hex(dec.l)} ${hex(dec.r)} (block ${hex(dec.l)}${hex(dec.r).slice(2)})`),
      )
      return
    }

    const rows = rounds.steps.slice(0, shown).map(s => [
      s.round, hex(s.l), hex(s.r), hex(s.key), hex(s.f), hex(s.nextL), hex(s.nextR),
    ])
    out.append(table(['round', 'L', 'R', 'key', 'F(R,K)', "L'", "R'"], rows))

    if (shown === rounds.steps.length) {
      out.append(
        h('div', 'wg-verdict good', `after 4 rounds: L=${hex(rounds.l)} R=${hex(rounds.r)} — press Undo all to get ${hex(l)} ${hex(r)} back`),
      )
    } else {
      out.append(h('div', 'wg-verdict', `round ${shown} of ${rounds.steps.length}: L' = R, R' = L XOR F(R,K).`))
    }
  }

  reset()
}

// ─────────────────────────────── RSA ───────────────────────────────

function mountRsa(root) {
  const body = shell(root, 'RSA lab', 'small primes, real modular arithmetic')
  let p = 7
  let q = 11
  let e = 13
  let m = 5

  const controls = h('div', 'wg-controls')
  const out = h('div', 'wg-out')
  controls.append(
    field('p', num(p, v => { p = v; render() }, { min: 2, max: 97 })),
    field('q', num(q, v => { q = v; render() }, { min: 2, max: 97 })),
    field('e', num(e, v => { e = v; render() }, { min: 2, max: 999 })),
    field('message m', num(m, v => { m = v; render() }, { min: 0, max: 999 })),
  )
  body.append(controls, out)

  function render() {
    out.innerHTML = ''
    const r = rsa({ p, q, e, m })
    if (r.error) {
      out.append(h('div', 'wg-verdict bad', r.error))
      return
    }
    const chain = h('div', 'wg-chain')
    const box = (label, value) => {
      const b = h('div', 'wg-step-box')
      b.append(h('span', 'wg-label', label), h('span', 'wg-step-val', value))
      return b
    }
    chain.append(
      box('n = p × q', String(r.n)),
      box('ø = (p−1)(q−1)', String(r.phi)),
      box('d = e⁻¹ mod ø', String(r.d)),
      box('C = mᵉ mod n', String(r.c)),
      box('m = Cᵈ mod n', String(r.back)),
    )
    out.append(chain)
    out.append(h('div', 'wg-verdict ' + (r.ok ? 'good' : 'bad'),
      r.ok ? `works: ${m} → ${r.c} → ${m}. Public key (e=${e}, n=${r.n}), private key (d=${r.d}, n=${r.n}).`
           : `did not round-trip: ${m} → ${r.c} → ${r.back}`))
  }

  render()
}

// ─────────────────────────── Diffie–Hellman ───────────────────────────

function mountDh(root) {
  const body = shell(root, 'Diffie–Hellman lab', 'two secrets, one shared number')
  let p = 23
  let g = 5
  let a = 6
  let b = 15

  const controls = h('div', 'wg-controls')
  const out = h('div', 'wg-out')
  controls.append(
    field('prime p', num(p, v => { p = v; render() }, { min: 3, max: 997 })),
    field('base g', num(g, v => { g = v; render() }, { min: 2, max: 99 })),
    field('Alice secret a', num(a, v => { a = v; render() }, { min: 1, max: 99 })),
    field('Bob secret b', num(b, v => { b = v; render() }, { min: 1, max: 99 })),
  )
  body.append(controls, out)

  function render() {
    out.innerHTML = ''
    const r = diffieHellman({ p, g, a, b })
    const cols = h('div', 'wg-cols')
    const col = (title, secret, pubName, pub, formula, got) => {
      const c = h('div', 'wg-col')
      c.append(
        h('div', 'wg-subhead', title),
        h('div', 'wg-kpi', `secret ${secret}`),
        h('div', 'wg-kpi', `public ${pubName} = ${formula}`),
        h('div', 'wg-step-val', String(pub)),
        h('div', 'wg-kpi', `shared = ${got}`),
      )
      return c
    }
    cols.append(
      col('Alice', a, 'A', r.A, `g^a mod p`, r.sA),
      col('Bob', b, 'B', r.B, `g^b mod p`, r.sB),
    )
    out.append(cols)
    out.append(h('div', 'wg-verdict ' + (r.equal ? 'good' : 'bad'),
      r.equal
        ? `both sides land on ${r.sA}. Eve sees p=${p}, g=${g}, A=${r.A}, B=${r.B} — and cannot get ${r.sA} without a or b.`
        : `the two sides disagree: ${r.sA} versus ${r.sB}`))
  }

  render()
}

// ───────────────────────────── XOR hash ─────────────────────────────

function mountXorHash(root) {
  const body = shell(root, 'XOR hash lab', 'the digest is one XOR across the blocks')
  let blocks = [0x12, 0x34, 0x56, 0x78]

  const controls = h('div', 'wg-controls')
  const out = h('div', 'wg-out')
  const inputs = blocks.map((v, i) => {
    const input = textInput('0x' + v.toString(16).padStart(2, '0'), val => {
      const n = parseInt(val.replace(/^0x/i, ''), 16)
      blocks[i] = Number.isNaN(n) ? 0 : n & 0xff
      render()
    }, { width: '70px' })
    controls.append(field(`block ${i + 1}`, input))
    return input
  })
  controls.append(button('Reset', '', () => {
    blocks = [0x12, 0x34, 0x56, 0x78]
    blocks.forEach((v, i) => { inputs[i].value = '0x' + v.toString(16).padStart(2, '0') })
    render()
  }))
  body.append(controls, out)

  function render() {
    out.innerHTML = ''
    const digest = xorHash(blocks)
    const bin = n => n.toString(2).padStart(8, '0')
    const rows = blocks.map((b, i) => [`block ${i + 1}`, hex(b), bin(b)])
    rows.push(['digest', hex(digest), bin(digest)])
    out.append(table(['', 'hex', 'binary'], rows, r => (r[0] === 'digest' ? 'wg-row-on' : '')))
    out.append(h('div', 'wg-verdict', 'Flip one bit in one block: the digest changes, so the receiver notices. XORing the digest with any block gives back the rest.'))
  }

  render()
}

// ───────────────────────────── firewall ─────────────────────────────

function mountFirewall(root) {
  const body = shell(root, 'Firewall lab', 'first match wins — order is the policy')
  const rules = [
    { action: 'allow', proto: 'tcp', port: 80, src: 'any', on: true },
    { action: 'allow', proto: 'tcp', port: 443, src: 'any', on: true },
    { action: 'deny', proto: 'tcp', port: 22, src: '192.168.', on: true },
    { action: 'deny', proto: 'any', port: 'any', src: 'any', on: true },
  ]
  let packet = { proto: 'tcp', port: 80, src: '10.0.0.5' }

  const controls = h('div', 'wg-controls')
  const tableWrap = h('div')
  const verdict = h('div', 'wg-verdict')
  const out = h('div', 'wg-out')

  const protoSel = select([['tcp', 'tcp'], ['udp', 'udp'], ['icmp', 'icmp']], packet.proto, v => { packet.proto = v; render() })
  const portNum = num(packet.port, v => { packet.port = v; render() }, { min: 0, max: 65535 })
  const srcText = textInput(packet.src, v => { packet.src = v; render() }, { width: '130px' })
  controls.append(
    field('protocol', protoSel),
    field('port', portNum),
    field('source IP', srcText),
    button('Send packet ▶', 'btn-primary', render),
  )

  body.append(controls, tableWrap, verdict, out)

  function render() {
    const active = rules.filter(r => r.on)
    const res = firewallCheck(active, packet)

    tableWrap.innerHTML = ''
    const t = h('table', 'wg-table')
    const head = h('tr')
    for (const x of ['on', '#', 'action', 'proto', 'port', 'source']) head.append(h('th', null, x))
    t.append(head)
    rules.forEach((r, i) => {
      const tr = h('tr', active.indexOf(r) === res.index ? 'wg-row-on' : '')
      const box = h('input')
      box.type = 'checkbox'
      box.checked = r.on
      box.addEventListener('change', () => { r.on = box.checked; render() })
      const onCell = h('td')
      onCell.append(box)
      tr.append(onCell)
      for (const x of [i + 1, r.action, r.proto, r.port, r.src]) tr.append(h('td', null, String(x)))
      t.append(tr)
    })
    tableWrap.append(t)

    verdict.className = 'wg-verdict ' + (res.allowed ? 'good' : 'bad')
    verdict.textContent = res.index === -1
      ? 'no rule matched — the default policy denies the packet'
      : `rule ${res.index + 1} matched first → ${res.allowed ? 'allow' : 'deny'}`
    out.innerHTML = ''
    out.append(h('div', 'wg-kpi', `${packet.proto} port ${packet.port} from ${packet.src || '(empty)'}`))
  }

  render()
}

// ─────────────────────────── JavaScript run ───────────────────────────


// ───────────────────────────── TLS ─────────────────────────────

function mountTls(root) {
  const body = shell(root, 'TLS handshake lab', 'six messages, one session key')
  let i = -1
  const stage = h('div', 'wg-tls')
  const status = h('div', 'wg-verdict')
  const controls = h('div', 'wg-controls')
  controls.append(
    button('Next message ▶', 'btn-primary', () => { if (i < TLS_STEPS.length - 1) { i++; render() } }),
    button('Reset', '', () => { i = -1; render() }),
  )
  body.append(stage, status, controls)

  function render() {
    stage.innerHTML = ''
    if (i < 0) {
      stage.append(h('div', 'wg-kpi dim', 'Client and server have not spoken yet. Press Next.'))
    } else {
      TLS_STEPS.slice(0, i + 1).forEach((s, n) => {
        const kind = s.from === 'client' ? 'wg-msg-c' : s.from === 'server' ? 'wg-msg-s' : 'wg-msg-b'
        const row = h('div', 'wg-msg ' + kind)
        row.append(h('span', 'wg-msg-n', String(n + 1)))
        row.append(h('span', 'wg-msg-label', s.label))
        row.append(h('span', 'wg-msg-detail', s.detail))
        stage.append(row)
      })
    }
    if (i < 0) {
      status.className = 'wg-verdict'
      status.textContent = 'The client speaks first. Nothing secret has been sent yet.'
    } else if (i === TLS_STEPS.length - 1) {
      status.className = 'wg-verdict good'
      status.textContent = 'Session key established. Everything after this is symmetric AES — the slow public-key work is over.'
    } else {
      status.className = 'wg-verdict'
      status.textContent = `message ${i + 1} of ${TLS_STEPS.length}`
    }
  }

  render()
}

// ───────────────────────── password strength ─────────────────────────

function mountPassword(root) {
  const body = shell(root, 'Password strength lab', 'length is the lever, not one clever symbol')
  let pw = 'Summer2026!'
  const input = textInput(pw, v => { pw = v; render() }, { width: '100%', placeholder: 'type a password' })
  const meter = h('div', 'wg-meter')
  const bar = h('div', 'wg-meter-bar')
  meter.append(bar)
  const stats = h('div', 'wg-summary')
  const notes = h('ul', 'wg-notes')
  const verdict = h('div', 'wg-verdict')
  body.append(field('password', input), meter, stats, notes, verdict)

  function render() {
    const r = passwordStrength(pw)
    bar.style.width = Math.min(100, Math.round((r.bits / 80) * 100)) + '%'
    bar.className = 'wg-meter-bar wg-level-' + r.level
    stats.innerHTML = ''
    stats.append(
      h('span', 'wg-kpi', `≈ ${r.bits} bits`),
      h('span', 'wg-kpi dim', `alphabet ${r.pool}`),
      h('span', 'wg-kpi', r.level),
    )
    notes.innerHTML = ''
    for (const n of r.notes) notes.append(h('li', null, n))
    verdict.className = 'wg-verdict ' + (r.level === 'weak' ? 'bad' : r.level === 'strong' ? 'good' : '')
    verdict.textContent = r.common
      ? 'This is a dictionary password — no amount of symbols fixes it.'
      : r.level === 'strong'
        ? 'Strong: an offline attack has to try an impractical number of guesses.'
        : 'Usable, but a longer passphrase buys more than another symbol.'
  }

  render()
}

// ────────────────────── incident response order ──────────────────────

const IR_SHUFFLED = [
  'Containment',
  'Preparation',
  'Recovery',
  'Detection and analysis',
  'Lessons learned',
  'Eradication',
]

function mountIr(root) {
  const body = shell(root, 'Incident response lab', 'click the six phases into order')
  let order = []
  const pool = h('div', 'wg-chips')
  const seq = h('div', 'wg-chips')
  const verdict = h('div', 'wg-verdict')
  const controls = h('div', 'wg-controls')
  controls.append(
    button('Check order', 'btn-primary', check),
    button('Reset', '', reset),
  )
  body.append(h('div', 'wg-subhead', 'click the next phase'), pool, h('div', 'wg-subhead', 'your order'), seq, verdict, controls)

  function render() {
    pool.innerHTML = ''
    for (const phase of IR_SHUFFLED) {
      const b = h('button', 'wg-chip wg-chip-btn' + (order.includes(phase) ? ' wg-chip-used' : ''), phase)
      b.type = 'button'
      b.disabled = order.includes(phase)
      b.addEventListener('click', () => {
        if (order.length < IR_PHASES.length) {
          order.push(phase)
          verdict.textContent = ''
          verdict.className = 'wg-verdict'
          render()
        }
      })
      pool.append(b)
    }
    seq.innerHTML = ''
    if (!order.length) seq.append(h('span', 'wg-kpi dim', 'nothing picked yet'))
    order.forEach((phase, n) => seq.append(h('span', 'wg-chip wg-chip-now', `${n + 1}. ${phase}`)))
  }

  function check() {
    if (order.length < IR_PHASES.length) {
      verdict.className = 'wg-verdict'
      verdict.textContent = `pick all ${IR_PHASES.length} phases first`
      return
    }
    const r = checkOrder(order)
    if (r.correct) {
      verdict.className = 'wg-verdict good'
      verdict.textContent = 'Correct — prepare, detect, contain, eradicate, recover, then learn.'
    } else {
      verdict.className = 'wg-verdict bad'
      verdict.textContent = `position ${r.wrong[0] + 1} is wrong: "${order[r.wrong[0]]}" does not belong there.`
    }
  }

  function reset() {
    order = []
    verdict.textContent = ''
    verdict.className = 'wg-verdict'
    render()
  }

  render()
}

// ───────────────────────────── risk matrix ─────────────────────────────

function mountRisk(root) {
  const body = shell(root, 'Risk matrix lab', 'likelihood × impact — click a cell')
  let l = 4
  let i = 4
  const grid = h('div', 'wg-matrix')
  const stats = h('div', 'wg-summary')
  const verdict = h('div', 'wg-verdict')
  const controls = h('div', 'wg-controls')
  const lSel = select(['1', '2', '3', '4', '5'].map(v => [v, v]), String(l), v => { l = Number(v); render() })
  const iSel = select(['1', '2', '3', '4', '5'].map(v => [v, v]), String(i), v => { i = Number(v); render() })
  controls.append(field('likelihood', lSel), field('impact', iSel))
  body.append(grid, controls, stats, verdict)

  function render() {
    grid.innerHTML = ''
    grid.append(h('div', 'wg-mx-corner', 'L \\ I'))
    for (let c = 1; c <= 5; c++) grid.append(h('div', 'wg-mx-head', String(c)))
    for (let r = 5; r >= 1; r--) {
      grid.append(h('div', 'wg-mx-head', String(r)))
      for (let c = 1; c <= 5; c++) {
        const s = riskScore(c, r)
        const cell = h('div', 'wg-mx-cell wg-risk-' + s.level, String(s.score))
        if (c === l && r === i) cell.classList.add('wg-mx-on')
        cell.title = `likelihood ${c}, impact ${r}: ${s.level}`
        cell.addEventListener('click', () => { l = c; i = r; render() })
        grid.append(cell)
      }
    }
    const s = riskScore(l, i)
    stats.innerHTML = ''
    stats.append(
      h('span', 'wg-kpi', `score ${s.score}`),
      h('span', 'wg-kpi', s.level),
      h('span', 'wg-kpi dim', `L=${l} × I=${i}`),
    )
    verdict.className = 'wg-verdict ' + (s.level === 'critical' ? 'bad' : s.level === 'low' ? 'good' : '')
    verdict.textContent = `Risk is ${s.level}: ${s.treatment}.`
    lSel.value = String(l)
    iSel.value = String(i)
  }

  render()
}

// ───────────────────────────── malware grid ─────────────────────────────

function mountMalware(root) {
  const body = shell(root, 'Malware spread lab', 'click a host, then spread the worm')
  const size = 5
  let seeds = new Set([12])
  let infected = new Set(seeds)
  let round = 0
  let patched = false
  const grid = h('div', 'wg-grid')
  const stats = h('div', 'wg-summary')
  const log = h('div', 'wg-verdict')
  const controls = h('div', 'wg-controls')
  const nextBtn = button('Next round ▶', 'btn-primary', () => {
    if (round >= 5) return
    if (!patched) {
      infected = malwareSpread({ size, infected: [...infected], rounds: 1 })[1]
    }
    round++
    render()
  })
  const patchBtn = button('Patch all', '', () => { patched = !patched; render() })
  controls.append(nextBtn, patchBtn, button('Reset', '', () => {
    seeds = new Set([12])
    infected = new Set(seeds)
    round = 0
    patched = false
    render()
  }))
  body.append(grid, stats, log, controls)

  function render() {
    grid.innerHTML = ''
    for (let idx = 0; idx < size * size; idx++) {
      const cell = h('div', 'wg-host', infected.has(idx) ? '●' : '')
      if (infected.has(idx)) cell.classList.add('wg-host-bad')
      if (round === 0 && seeds.has(idx)) cell.classList.add('wg-host-seed')
      cell.addEventListener('click', () => {
        if (round !== 0) return
        if (seeds.has(idx)) {
          if (seeds.size > 1) seeds.delete(idx)
        } else seeds.add(idx)
        infected = new Set(seeds)
        render()
      })
      grid.append(cell)
    }
    stats.innerHTML = ''
    stats.append(
      h('span', 'wg-kpi', `round ${round}`),
      h('span', 'wg-kpi', `infected ${infected.size} / ${size * size}`),
      h('span', 'wg-kpi dim', patched ? 'patched — no new hosts' : 'unpatched'),
    )
    log.className = 'wg-verdict ' + (infected.size === size * size ? 'bad' : patched ? 'good' : '')
    log.textContent = round === 0
      ? 'Click hosts to plant the worm, then press Next round.'
      : patched
        ? 'The patch stops it: the same hosts stay infected, but no new ones join.'
        : infected.size === size * size
          ? 'Every host is infected. One unpatched machine was enough.'
          : `Round ${round}: ${infected.size} hosts infected — each one passed it to its neighbours.`
    patchBtn.textContent = patched ? 'Unpatch' : 'Patch all'
    nextBtn.disabled = round >= 5
  }

  render()
}

// ───────────────────────────── IDS log ─────────────────────────────

const IDS_PACKETS = [
  { src: '10.0.0.5', dst: '10.0.0.9', port: 80, flags: 'SYN' },
  { src: '10.0.0.5', dst: '10.0.0.9', port: 443, flags: 'SYN' },
  { src: '10.0.0.5', dst: '10.0.0.9', port: 22, flags: 'SYN' },
  { src: '203.0.113.9', dst: '10.0.0.9', port: 80, flags: 'SYN', bad: true },
  { src: '198.51.100.7', dst: '10.0.0.9', port: 80, flags: 'SYN' },
  { src: '192.0.2.44', dst: '10.0.0.9', port: 80, flags: 'SYN' },
  { src: '10.0.0.5', dst: '10.0.0.9', port: 80, flags: 'ACK' },
  { src: '10.0.0.5', dst: '10.0.0.9', port: 443, flags: 'ACK' },
]

function mountIds(root) {
  const body = shell(root, 'IDS lab', 'step the packets and watch the signatures fire')
  const rows = idsScan(IDS_PACKETS)
  let i = -1
  const out = h('div')
  const stats = h('div', 'wg-summary')
  const verdict = h('div', 'wg-verdict')
  const controls = h('div', 'wg-controls')
  controls.append(
    button('Next packet ▶', 'btn-primary', () => { if (i < rows.length - 1) { i++; render() } }),
    button('Run all', '', () => { i = rows.length - 1; render() }),
    button('Reset', '', () => { i = -1; render() }),
  )
  body.append(out, stats, verdict, controls)

  function render() {
    out.innerHTML = ''
    const t = table(
      ['#', 'source', 'destination', 'port', 'flags', 'verdict'],
      rows.slice(0, i + 1).map((p, n) => [
        n + 1, p.src, p.dst, p.port, p.flags, p.alert ? p.alerts[0] : 'normal',
      ]),
      r => (r[5] === 'normal' ? '' : 'wg-row-on'),
    )
    out.append(t)
    const alerts = rows.slice(0, i + 1).filter(p => p.alert).length
    stats.innerHTML = ''
    stats.append(
      h('span', 'wg-kpi', `${Math.max(0, i + 1)} / ${rows.length} packets`),
      h('span', 'wg-kpi', `${alerts} alerts`),
    )
    const last = i >= 0 ? rows[i] : null
    verdict.className = 'wg-verdict ' + (last?.alert ? 'bad' : '')
    verdict.textContent = !last
      ? 'Press Next packet. A single SYN is normal; a pattern is not.'
      : last.alert
        ? `Alert: ${last.alerts.join(' · ')}`
        : 'No signature matched — the IDS stays quiet.'
  }

  render()
}

// ───────────────────────────── SYN flood ─────────────────────────────

const SYN_ARRIVALS = [
  { kind: 'syn', id: 'A1' },
  { kind: 'syn', id: 'A2' },
  { kind: 'syn', id: 'A3' },
  { kind: 'syn', id: 'A4' },
  { kind: 'syn', id: 'A5' },
  { kind: 'syn', id: 'A6' },
  { kind: 'ack', id: 'L1' },
]

function mountSynFlood(root) {
  const body = shell(root, 'SYN-flood lab', 'fill the backlog, then switch on SYN cookies')
  let cookies = false
  let i = -1
  const slots = h('div', 'wg-slots')
  const log = h('ol', 'wg-log')
  const stats = h('div', 'wg-summary')
  const verdict = h('div', 'wg-verdict')
  const controls = h('div', 'wg-controls')
  const cookieWrap = h('label', 'wg-toggle')
  const box = h('input')
  box.type = 'checkbox'
  box.addEventListener('change', () => { cookies = box.checked; reset() })
  cookieWrap.append(box, h('span', null, 'SYN cookies'))
  controls.append(
    button('Next arrival ▶', 'btn-primary', () => {
      const r = synFlood({ queueSize: 4, arrivals: SYN_ARRIVALS, cookies })
      if (i < r.steps.length - 1) { i++; render() }
    }),
    button('Reset', '', reset),
    cookieWrap,
  )
  body.append(slots, log, stats, verdict, controls)

  function reset() {
    i = -1
    render()
  }

  function render() {
    const r = synFlood({ queueSize: 4, arrivals: SYN_ARRIVALS, cookies })
    const cur = i < 0 ? [] : r.steps[i].queue
    slots.innerHTML = ''
    for (let s = 0; s < 4; s++) {
      slots.append(h('div', 'wg-slot' + (cur[s] ? ' wg-slot-full' : ''), cur[s] || 'free'))
    }
    log.innerHTML = ''
    if (i < 0) log.append(h('li', null, 'Four half-open slots. Six attack SYNs are about to arrive.'))
    else for (const st of r.steps.slice(0, i + 1)) log.append(h('li', null, st.note))
    const shown = i < 0 ? [] : r.steps.slice(0, i + 1)
    const dropped = shown.filter(s => s.note.includes('dropped')).length
    stats.innerHTML = ''
    stats.append(
      h('span', 'wg-kpi', `${Math.max(0, i + 1)} / ${r.steps.length} arrivals`),
      h('span', 'wg-kpi', `${dropped} dropped`),
    )
    const last = i < 0 ? null : r.steps[i]
    verdict.className = 'wg-verdict ' + (last?.note.includes('dropped') ? 'bad' : last ? 'good' : '')
    verdict.textContent = !last
      ? 'Without cookies the server must remember every half-open connection.'
      : last.note.includes('dropped')
        ? 'A real client was dropped because the backlog was full of fake connections.'
        : cookies
          ? 'No state to exhaust: the cookie carries the proof, so the backlog cannot fill.'
          : last.note
  }

  render()
}

export const SEC_MOUNTS = {
  feistel: mountFeistel,
  rsa: mountRsa,
  dh: mountDh,
  xorhash: mountXorHash,
  firewall: mountFirewall,
  tls: mountTls,
  passstrength: mountPassword,
  ir: mountIr,
  risk: mountRisk,
  malware: mountMalware,
  ids: mountIds,
  synflood: mountSynFlood,
}
