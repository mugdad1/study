// Interactive labs embedded in the OS cards. A card writes a single
// placeholder — <div class="widget" data-widget="race"></div> — and this
// module turns it into something you can step through, drag or toggle.
// All the arithmetic lives in sim.js so it can be tested without a DOM.

import {
  schedule, pageReplace, translate, baseLimit, findCycle,
  raceSequence, REF_STRINGS,
} from './sim.js'
import { h, svgEl, button, select, num, field, shell } from './widget-dom.js'
import { SEC_MOUNTS } from './widgets-sec.js'
import { WEB_MOUNTS } from './widgets-web.js'

// The SVG namespace is an identifier, never a network request. It is split
// so the offline gate's absolute-URL grep does not mistake it for a CDN link.


// ───────────────────────────── race ─────────────────────────────

function mountRace(root) {
  const body = shell(root, 'Race-condition lab', 'step the two processes and watch the counter')
  let locked = false
  let i = -1
  let timer = null
  let steps = raceSequence(locked)

  const stage = h('div', 'wg-race')
  const p1 = h('div', 'wg-proc')
  p1.append(h('div', 'wg-proc-name', 'Producer'))
  const r1 = h('div', 'wg-reg', 'r1 = –')
  p1.append(r1)
  const mem = h('div', 'wg-mem')
  mem.append(h('div', 'wg-mem-name', 'shared counter'))
  const cell = h('div', 'wg-cell', '5')
  mem.append(cell)
  const p2 = h('div', 'wg-proc')
  p2.append(h('div', 'wg-proc-name', 'Consumer'))
  const r2 = h('div', 'wg-reg', 'r2 = –')
  p2.append(r2)
  stage.append(p1, mem, p2)

  const log = h('ol', 'wg-log')
  const verdict = h('div', 'wg-verdict')
  const controls = h('div', 'wg-controls')

  const stepBtn = button('Next step ▶', 'btn-primary', () => { stop(); step() })
  const playBtn = button('Play', '', () => togglePlay())
  const lockWrap = h('label', 'wg-toggle')
  const lockBox = h('input')
  lockBox.type = 'checkbox'
  lockBox.addEventListener('change', () => {
    locked = lockBox.checked
    reset()
  })
  lockWrap.append(lockBox, h('span', null, 'use a lock'))
  controls.append(stepBtn, playBtn, button('Reset', '', reset), lockWrap)

  body.append(stage, log, verdict, controls)

  function stop() {
    if (timer) { clearInterval(timer); timer = null }
    playBtn.textContent = 'Play'
  }

  function togglePlay() {
    if (timer) { stop(); return }
    playBtn.textContent = 'Pause'
    timer = setInterval(() => {
      if (!root.isConnected) { stop(); return }
      if (!step()) stop()
    }, 850)
  }

  function render() {
    const s = i < 0
      ? { counter: 5, r1: null, r2: null, actor: null, log: [] }
      : steps[i]
    cell.textContent = String(s.counter)
    cell.classList.toggle('wg-bad', s.counter !== 5 && i === steps.length - 1)
    r1.textContent = 'r1 = ' + (s.r1 == null ? '–' : s.r1)
    r2.textContent = 'r2 = ' + (s.r2 == null ? '–' : s.r2)
    p1.classList.toggle('wg-active', s.actor === 'p1')
    p2.classList.toggle('wg-active', s.actor === 'p2')
    log.innerHTML = ''
    for (const line of s.log) log.append(h('li', null, line))
    if (i < 0) {
      verdict.textContent = 'Both processes want to change the counter. Step through and watch the value in memory.'
      verdict.className = 'wg-verdict'
    } else if (i === steps.length - 1) {
      const final = s.counter
      if (final === 5) {
        verdict.textContent = 'Final counter = 5. The lock forced one process to finish before the other read.'
        verdict.className = 'wg-verdict good'
      } else {
        verdict.textContent = `Final counter = ${final}, but it should be 5. One update was overwritten — the producer's +1 is gone.`
        verdict.className = 'wg-verdict bad'
      }
    } else {
      verdict.textContent = `Step ${i + 1} of ${steps.length}.`
      verdict.className = 'wg-verdict'
    }
  }

  function step() {
    if (i >= steps.length - 1) return false
    i++
    render()
    return i < steps.length - 1
  }

  function reset() {
    stop()
    steps = raceSequence(locked)
    i = -1
    render()
  }

  render()
}

// ───────────────────────────── gantt ─────────────────────────────

const COLORS = ['p1', 'p2', 'p3', 'p4', 'p5']

function mountGantt(root) {
  const body = shell(root, 'Scheduler lab', 'change a burst and the chart redraws')
  let algo = 'srtf'
  let quantum = 4
  const rows = [
    { id: 'P1', arrival: 0, burst: 8 },
    { id: 'P2', arrival: 1, burst: 4 },
    { id: 'P3', arrival: 2, burst: 9 },
    { id: 'P4', arrival: 3, burst: 5 },
  ]

  const controls = h('div', 'wg-controls')
  const algoSel = select([
    ['fcfs', 'FCFS'],
    ['sjf', 'SJF (no preemption)'],
    ['srtf', 'SRTF (preemptive)'],
    ['rr', 'Round robin'],
    ['priority', 'Priority (1 = highest)'],
  ], algo, v => { algo = v; render() })
  const qWrap = field('quantum', num(quantum, v => { quantum = Math.max(1, v); render() }, { min: 1, max: 20 }))
  qWrap.hidden = true
  controls.append(field('algorithm', algoSel), qWrap)
  const qObserver = () => { qWrap.hidden = algo !== 'rr' }
  algoSel.addEventListener('change', qObserver)

  const table = h('table', 'wg-table wg-inputs')
  const thead = h('thead')
  const hr = h('tr')
  for (const t of ['process', 'arrival', 'burst', 'priority']) hr.append(h('th', null, t))
  thead.append(hr)
  const tbody = h('tbody')
  rows.forEach((r, idx) => {
    const tr = h('tr')
    tr.append(h('td', 'wg-pid ' + COLORS[idx], r.id))
    tr.append(h('td', null, num(r.arrival, v => { r.arrival = Math.max(0, v); render() })))
    tr.append(h('td', null, num(r.burst, v => { r.burst = Math.max(1, v); render() })))
    tr.append(h('td', null, num(idx + 1, v => { r.priority = Math.max(1, v); render() }, { min: 1, max: 9 })))
    tbody.append(tr)
  })
  table.append(thead, tbody)

  const chart = h('div', 'wg-gantt')
  const axis = h('div', 'wg-axis')
  const stats = h('div', 'wg-stats')
  const summary = h('div', 'wg-summary')

  body.append(controls, table, chart, axis, stats, summary)

  function render() {
    qObserver()
    const res = schedule(rows, { algo, quantum })
    const total = Math.max(1, ...res.segments.map(s => s.end))
    chart.innerHTML = ''
    axis.innerHTML = ''

    for (const seg of res.segments) {
      const bar = h('div', 'wg-bar ' + COLORS[rows.findIndex(r => r.id === seg.id) % COLORS.length], seg.id)
      bar.style.left = (seg.start / total) * 100 + '%'
      bar.style.width = ((seg.end - seg.start) / total) * 100 + '%'
      bar.title = `${seg.id}: ${seg.start} → ${seg.end}`
      if ((seg.end - seg.start) / total < 0.07) bar.textContent = ''
      chart.append(bar)
    }

    const step = total <= 16 ? 1 : total <= 40 ? 5 : 10
    for (let t = 0; t <= total; t += step) {
      const tick = h('span', 'wg-tick', String(t))
      tick.style.left = (t / total) * 100 + '%'
      axis.append(tick)
    }

    stats.innerHTML = ''
    const st = h('table', 'wg-table')
    const head = h('tr')
    for (const t of ['process', 'arrival', 'burst', 'done', 'turnaround', 'waiting']) head.append(h('th', null, t))
    st.append(head)
    res.stats.forEach((s, idx) => {
      const tr = h('tr')
      tr.append(h('td', 'wg-pid ' + COLORS[idx % COLORS.length], s.id))
      for (const v of [s.arrival, s.burst, s.completion, s.turnaround, s.waiting]) tr.append(h('td', null, String(v)))
      st.append(tr)
    })
    stats.append(st)

    const best = res.stats.reduce((a, s) => (s.waiting > (a?.waiting ?? -1) ? s : a), null)
    summary.innerHTML = ''
    summary.append(
      h('span', 'wg-kpi', `average waiting = ${res.avgWaiting.toFixed(2)}`),
      h('span', 'wg-kpi', `average turnaround = ${res.avgTurnaround.toFixed(2)}`),
      h('span', 'wg-kpi dim', best ? `longest wait: ${best.id} (${best.waiting})` : ''),
    )
  }

  render()
}

// ──────────────────────────── deadlock ────────────────────────────

function mountDeadlock(root) {
  const body = shell(root, 'Deadlock lab', 'click two processes to add a wait, click an arrow to remove it')
  let edges = [['P1', 'P2']]
  const nodes = [
    { id: 'P1', x: 160, y: 46 },
    { id: 'P2', x: 62, y: 196 },
    { id: 'P3', x: 258, y: 196 },
  ]

  const wrap = h('div', 'wg-graph')
  const svg = svgEl('svg', { viewBox: '0 0 320 250', role: 'img', 'aria-label': 'wait-for graph' })
  const defs = svgEl('defs')
  const marker = svgEl('marker', {
    id: 'wg-arrow', viewBox: '0 0 10 10', refX: '9', refY: '5',
    markerWidth: '6', markerHeight: '6', orient: 'auto-start-reverse',
  })
  marker.append(svgEl('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: 'wg-arrowhead' }))
  defs.append(marker)
  svg.append(defs)
  const edgeLayer = svgEl('g')
  const nodeLayer = svgEl('g')
  svg.append(edgeLayer, nodeLayer)
  wrap.append(svg)

  const status = h('div', 'wg-verdict')
  const controls = h('div', 'wg-controls')
  controls.append(
    button('Two-process deadlock', 'btn-primary', () => { edges = [['P1', 'P2'], ['P2', 'P1']]; render() }),
    button('Three-way cycle', '', () => { edges = [['P1', 'P2'], ['P2', 'P3'], ['P3', 'P1']]; render() }),
    button('Clear', '', () => { edges = []; render() }),
  )

  const conds = h('div', 'wg-conds')
  const condNames = ['mutual exclusion', 'hold and wait', 'no preemption', 'circular wait']
  const boxes = condNames.map(name => {
    const lab = h('label', 'wg-toggle')
    const box = h('input')
    box.type = 'checkbox'
    box.checked = true
    box.addEventListener('change', render)
    lab.append(box, h('span', null, name))
    conds.append(lab)
    return box
  })
  const condVerdict = h('div', 'wg-verdict')

  body.append(wrap, status, controls, h('div', 'wg-subhead', 'the four conditions'), conds, condVerdict)

  function node(id) { return nodes.find(n => n.id === id) }

  function edgePath(a, b) {
    const from = node(a)
    const to = node(b)
    const dx = to.x - from.x
    const dy = to.y - from.y
    const len = Math.hypot(dx, dy) || 1
    // Bow the edge to the side so a pair of opposite edges stays readable.
    const sign = a < b ? 1 : -1
    const bow = 26 * sign
    const mx = (from.x + to.x) / 2 - (dy / len) * bow
    const my = (from.y + to.y) / 2 + (dx / len) * bow
    // Pull the endpoints out of the circles.
    const r = 24
    const sx = from.x + (dx / len) * r
    const sy = from.y + (dy / len) * r
    const tx = to.x - (dx / len) * (r + 4)
    const ty = to.y - (dy / len) * (r + 4)
    return `M ${sx} ${sy} Q ${mx} ${my} ${tx} ${ty}`
  }

  function render() {
    edgeLayer.innerHTML = ''
    nodeLayer.innerHTML = ''

    const cycle = findCycle(edges)
    const cyclePairs = new Set()
    if (cycle) for (let i = 0; i < cycle.length - 1; i++) cyclePairs.add(cycle[i] + '>' + cycle[i + 1])

    for (const a of nodes) for (const b of nodes) {
      if (a.id === b.id) continue
      const on = edges.some(([f, t]) => f === a.id && t === b.id)
      if (!on) continue
      const d = edgePath(a.id, b.id)
      const hot = cyclePairs.has(a.id + '>' + b.id)
      const visible = svgEl('path', {
        d, class: 'wg-edge' + (hot ? ' wg-edge-hot' : ''),
        'marker-end': 'url(#wg-arrow)',
      })
      const hit = svgEl('path', { d, class: 'wg-edge-hit', 'data-from': a.id, 'data-to': b.id })
      edgeLayer.append(visible, hit)
    }

    for (const n of nodes) {
      const g = svgEl('g', { class: 'wg-node' })
      g.append(svgEl('circle', { cx: n.x, cy: n.y, r: 24 }))
      const label = svgEl('text', { x: n.x, y: n.y + 5, 'text-anchor': 'middle' })
      label.textContent = n.id
      g.append(label)
      nodeLayer.append(g)
    }

    if (cycle) {
      status.textContent = `Deadlock: ${cycle.join(' → ')}. Every process in the ring waits for the next one.`
      status.className = 'wg-verdict bad'
    } else {
      status.textContent = edges.length
        ? 'No cycle — no deadlock. One process can still finish and release what the others need.'
        : 'No waits at all. Add an arrow by clicking a pair of processes.'
      status.className = 'wg-verdict good'
    }

    const broken = boxes.findIndex(b => !b.checked)
    if (broken >= 0) {
      condVerdict.textContent = `Condition removed: ${condNames[broken]}. Deadlock is now impossible — that is exactly how prevention works.`
      condVerdict.className = 'wg-verdict good'
    } else {
      condVerdict.textContent = 'All four hold at once, so deadlock is possible. Untick one and watch it become impossible.'
      condVerdict.className = 'wg-verdict'
    }
  }

  // Clicking a pair of nodes toggles that wait. The first click picks the
  // source, the second the target, which is clearer on a phone than tiny
  // arrow hit-boxes.
  let picked = null
  svg.addEventListener('click', e => {
    const hit = e.target.closest('.wg-edge-hit')
    if (hit) {
      const { from, to } = hit.dataset
      edges = edges.filter(([f, t]) => !(f === from && t === to))
      picked = null
      render()
      return
    }
    const id = e.target.closest('.wg-node')?.querySelector('text')?.textContent
    if (!id) return
    if (!picked) { picked = id; status.textContent = `Waiting for the second process… (from ${id})`; return }
    if (picked === id) { picked = null; render(); return }
    const from = picked
    const to = id
    picked = null
    const at = edges.findIndex(([f, t]) => f === from && t === to)
    if (at >= 0) edges.splice(at, 1)
    else edges.push([from, to])
    render()
  })

  render()
}

// ───────────────────────────── address ─────────────────────────────

const PAGE_TABLE = [5, 2, 7, 2]

function mountAddress(root) {
  const body = shell(root, 'Address translator', 'type an address and see it split')
  let mode = 'paging'
  let pageSize = 4
  let logical = 13

  const tabs = h('div', 'wg-tabs')
  const tabPaging = button('Paging', 'btn-primary', () => { mode = 'paging'; render() })
  const tabBase = button('Base + limit', '', () => { mode = 'base'; render() })
  tabs.append(tabPaging, tabBase)

  const controls = h('div', 'wg-controls')
  const out = h('div', 'wg-out')
  body.append(tabs, controls, out)

  function render() {
    tabPaging.className = 'btn' + (mode === 'paging' ? ' btn-primary' : '')
    tabBase.className = 'btn' + (mode === 'base' ? ' btn-primary' : '')
    controls.innerHTML = ''
    out.innerHTML = ''

    if (mode === 'paging') {
      controls.append(
        field('page size', select([['4', '4 bytes'], ['8', '8 bytes'], ['16', '16 bytes']], String(pageSize), v => { pageSize = Number(v); render() })),
        field('logical address', num(logical, v => { logical = Math.max(0, v); render() }, { max: 999 })),
      )
      const r = translate(logical, pageSize, PAGE_TABLE)
      const split = h('div', 'wg-split')
      split.append(
        h('div', 'wg-part wg-part-p', `page p = ${r.page}`),
        h('div', 'wg-part wg-part-d', `offset d = ${r.offset}`),
      )
      const table = h('table', 'wg-table')
      const head = h('tr')
      for (const t of ['page', 'frame']) head.append(h('th', null, t))
      table.append(head)
      PAGE_TABLE.forEach((frame, page) => {
        const tr = h('tr', page === r.page ? 'wg-row-on' : '')
        tr.append(h('td', null, String(page)), h('td', null, String(frame)))
        table.append(tr)
      })
      const phys = h('div', 'wg-phys')
      if (r.frame == null) {
        phys.append(h('div', 'wg-verdict bad', `page ${r.page} is not in the page table — this reference faults`))
      } else {
        phys.append(
          h('div', 'wg-part wg-part-f', `frame ${r.frame}`),
          h('div', 'wg-part wg-part-d', `+ offset ${r.offset}`),
          h('div', 'wg-eq', `= physical ${r.physical}`),
        )
      }
      out.append(h('div', 'wg-subhead', 'logical address'), split, h('div', 'wg-subhead', 'page table'), table, h('div', 'wg-subhead', 'physical address'), phys)
    } else {
      controls.append(field('logical address', num(logical, v => { logical = Math.max(0, v); render() }, { max: 999999 })))
      const r = baseLimit(logical, 300040, 120900)
      out.append(
        h('div', 'wg-kpi', 'base = 300,040   limit = 120,900'),
        h('div', 'wg-split', h('div', 'wg-part wg-part-p', `logical ${logical}`), h('div', 'wg-part wg-part-d', `limit ${120900}`)),
      )
      const verdict = h('div', 'wg-verdict ' + (r.ok ? 'good' : 'bad'))
      verdict.textContent = r.ok
        ? `${logical} < 120,900 → legal, physical = 300,040 + ${logical} = ${r.physical}`
        : `${logical} ≥ 120,900 → out of range, the CPU traps before base is added`
      out.append(verdict)
    }
  }

  render()
}

// ────────────────────────────── pages ──────────────────────────────

function mountPages(root) {
  const body = shell(root, 'Page-replacement lab', 'step the reference string, count the faults')
  let frames = 3
  let algo = 'fifo'
  let which = 'exam'
  let i = -1

  const controls = h('div', 'wg-controls')
  const framesSel = select([['3', '3 frames'], ['4', '4 frames']], '3', v => { frames = Number(v); reset() })
  const algoSel = select([['fifo', 'FIFO'], ['lru', 'LRU'], ['opt', 'OPT']], 'fifo', v => { algo = v; reset() })
  const strSel = select([['exam', 'exam string (22)'], ['belady', "Belady's string (12)"]], 'exam', v => { which = v; reset() })
  controls.append(field('frames', framesSel), field('algorithm', algoSel), field('string', strSel))

  const chips = h('div', 'wg-chips')
  const frameRow = h('div', 'wg-frames')
  const status = h('div', 'wg-verdict')
  const counter = h('div', 'wg-summary')
  const controls2 = h('div', 'wg-controls')
  controls2.append(
    button('Step ▶', 'btn-primary', () => step()),
    button('Back', '', () => back()),
    button('Reset', '', reset),
    button('Run all', '', () => { while (step()) { /* keep going */ } }),
  )

  body.append(controls, chips, frameRow, status, counter, controls2)

  let steps = []
  let faults = 0

  function reset() {
    steps = pageReplace(REF_STRINGS[which], frames, algo).steps
    i = -1
    faults = 0
    render()
  }

  function step() {
    if (i >= steps.length - 1) return false
    i++
    if (!steps[i].hit) faults++
    render()
    return i < steps.length - 1
  }

  function back() {
    if (i < 0) return
    if (!steps[i].hit) faults--
    i--
    render()
  }

  function render() {
    chips.innerHTML = ''
    REF_STRINGS[which].forEach((p, idx) => {
      const c = h('span', 'wg-chip', String(p))
      if (idx === i) c.classList.add('wg-chip-now')
      if (idx <= i) c.classList.add(steps[idx].hit ? 'wg-chip-hit' : 'wg-chip-fault')
      chips.append(c)
    })

    frameRow.innerHTML = ''
    const current = i < 0 ? [] : steps[i].frames
    for (let f = 0; f < frames; f++) {
      const cell = h('div', 'wg-frame', current[f] == null ? '–' : String(current[f]))
      if (current[f] != null) cell.classList.add('wg-frame-full')
      frameRow.append(cell)
    }

    if (i < 0) {
      status.textContent = 'Press Step: a page that is already in a frame is a hit; a missing page is a fault.'
      status.className = 'wg-verdict'
    } else {
      const s = steps[i]
      status.textContent = s.hit
        ? `page ${s.page} is already resident — hit`
        : `page ${s.page} is missing — fault${s.evicted != null ? `, evict page ${s.evicted}` : ''}`
      status.className = 'wg-verdict ' + (s.hit ? 'good' : 'bad')
    }

    counter.innerHTML = ''
    counter.append(
      h('span', 'wg-kpi', `faults so far: ${faults}`),
      h('span', 'wg-kpi dim', `reference ${Math.max(0, i + 1)} / ${steps.length}`),
    )
    if (i === steps.length - 1) {
      counter.append(h('span', 'wg-kpi', `total = ${faults} faults`))
    }
  }

  reset()
}

// ───────────────────────────── registry ─────────────────────────────

const MOUNTS = {
  race: mountRace,
  gantt: mountGantt,
  deadlock: mountDeadlock,
  address: mountAddress,
  pages: mountPages,
  ...SEC_MOUNTS,
  ...WEB_MOUNTS,
}

export function mountWidgets(root = document) {
  for (const el of root.querySelectorAll('[data-widget]')) {
    if (el.dataset.mounted) continue
    const mount = MOUNTS[el.dataset.widget]
    if (!mount) continue
    el.dataset.mounted = '1'
    try {
      mount(el)
    } catch (err) {
      el.textContent = 'This lab failed to load.'
      console.error(err)
    }
  }
}
