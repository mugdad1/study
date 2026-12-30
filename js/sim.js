// Pure simulation logic for the OS labs. No DOM in this file, so the exam
// arithmetic can be tested directly — the widgets only draw what comes out
// of here.

/** Scheduling algorithms the lab offers. */
export const SCHED_ALGOS = ['fcfs', 'sjf', 'srtf', 'rr', 'priority']

/**
 * Run one scheduling algorithm over a process set.
 * @param {{id:string, arrival:number, burst:number, priority?:number}[]} processes
 * @param {{algo:string, quantum?:number}} opts
 * @returns {{segments:{id:string,start:number,end:number}[], stats:{id:string,arrival:number,burst:number,completion:number,turnaround:number,waiting:number,response:number}[], avgWaiting:number, avgTurnaround:number}}
 */
export function schedule(processes, { algo, quantum = 4 }) {
  const ps = processes.map((p, i) => ({
    id: p.id || `P${i + 1}`,
    arrival: Number(p.arrival) || 0,
    burst: Math.max(0, Number(p.burst) || 0),
    priority: Number(p.priority) || i + 1,
    remaining: Math.max(0, Number(p.burst) || 0),
    firstStart: null,
    completion: null,
    index: i,
  }))

  const segments = []
  let now = 0
  let done = 0
  const total = ps.length

  const push = (p, start, end) => {
    if (end <= start) return
    segments.push({ id: p.id, start, end })
    if (p.firstStart === null) p.firstStart = start
    p.remaining -= end - start
    if (p.remaining <= 0) {
      p.remaining = 0
      p.completion = end
      done++
    }
  }

  const pending = () => ps.filter(p => p.completion === null)
  const arrived = t => pending().filter(p => p.arrival <= t)

  if (algo === 'rr') {
    // Round robin: ready queue by arrival order; each turn is at most q.
    const q = Math.max(1, Number(quantum) || 1)
    const inQueue = new Set()
    const queue = []
    const enqueueArrivals = t => {
      for (const p of ps) {
        if (p.arrival <= t && p.completion === null && p.remaining > 0 && !inQueue.has(p.id)) {
          inQueue.add(p.id)
          queue.push(p)
        }
      }
    }
    while (done < total) {
      enqueueArrivals(now)
      if (!queue.length) {
        const next = pending().sort((a, b) => a.arrival - b.arrival || a.index - b.index)[0]
        if (!next) break
        now = Math.max(now, next.arrival)
        continue
      }
      const p = queue.shift()
      inQueue.delete(p.id)
      const run = Math.min(q, p.remaining)
      push(p, now, now + run)
      now += run
      // A job that arrived during the slice joins the queue before the
      // running job goes to the back — the standard RR ordering.
      enqueueArrivals(now)
      if (p.completion === null) {
        inQueue.add(p.id)
        queue.push(p)
      }
    }
  } else {
    while (done < total) {
      const ready = arrived(now)
      if (!ready.length) {
        const next = pending().sort((a, b) => a.arrival - b.arrival || a.index - b.index)[0]
        if (!next) break
        now = Math.max(now, next.arrival)
        continue
      }

      if (algo === 'fcfs') {
        const p = ready.sort((a, b) => a.arrival - b.arrival || a.index - b.index)[0]
        const run = p.remaining
        push(p, now, now + run)
        now += run
      } else if (algo === 'sjf') {
        const p = ready.sort((a, b) => a.remaining - b.remaining || a.arrival - b.arrival || a.index - b.index)[0]
        const run = p.remaining
        push(p, now, now + run)
        now += run
      } else if (algo === 'priority') {
        const p = ready.sort((a, b) => a.priority - b.priority || a.arrival - b.arrival || a.index - b.index)[0]
        const run = p.remaining
        push(p, now, now + run)
        now += run
      } else {
        // SRTF: run the shortest remaining burst, but stop at the next
        // arrival so a shorter newcomer can take over.
        const p = ready.sort((a, b) => a.remaining - b.remaining || a.arrival - b.arrival || a.index - b.index)[0]
        const nextArrival = pending()
          .filter(x => x.arrival > now)
          .sort((a, b) => a.arrival - b.arrival)[0]
        const run = nextArrival ? Math.min(p.remaining, nextArrival.arrival - now) : p.remaining
        push(p, now, now + run)
        now += run
      }
    }
  }

  const stats = ps.map(p => {
    const completion = p.completion ?? now
    const turnaround = completion - p.arrival
    const waiting = Math.max(0, turnaround - (Number(p.burst) || 0))
    const response = (p.firstStart ?? completion) - p.arrival
    return {
      id: p.id,
      arrival: p.arrival,
      burst: Number(p.burst) || 0,
      completion,
      turnaround,
      waiting,
      response,
    }
  })
  // SRTF re-decides at every arrival, which can split one uninterrupted run
  // into pieces. Draw them as one bar.
  const merged = segments.reduce((acc, s) => {
    const last = acc[acc.length - 1]
    if (last && last.id === s.id && last.end === s.start) last.end = s.end
    else acc.push({ ...s })
    return acc
  }, [])

  const avg = key => stats.length ? stats.reduce((a, s) => a + s[key], 0) / stats.length : 0
  return { segments: merged, stats, avgWaiting: avg('waiting'), avgTurnaround: avg('turnaround') }
}

/** FIFO / LRU / OPT on a reference string. */
export function pageReplace(refs, frames, algo) {
  const f = Math.max(1, Number(frames) || 1)
  const list = []
  const steps = []
  let faults = 0

  for (let i = 0; i < refs.length; i++) {
    const page = refs[i]
    const hit = list.includes(page)
    let evicted = null

    if (!hit) {
      faults++
      if (list.length >= f) {
        let victim
        if (algo === 'lru') {
          // list is kept oldest-use first
          victim = list[0]
        } else if (algo === 'opt') {
          let farthest = -1
          for (const p of list) {
            const nextUse = refs.indexOf(p, i + 1)
            const dist = nextUse === -1 ? Infinity : nextUse
            if (dist > farthest) { farthest = dist; victim = p }
          }
        } else {
          victim = list[0] // FIFO: oldest arrival
        }
        evicted = victim
        list.splice(list.indexOf(victim), 1)
      }
      list.push(page)
    } else if (algo === 'lru') {
      list.splice(list.indexOf(page), 1)
      list.push(page)
    }

    steps.push({ index: i, page, hit, evicted, frames: list.slice() })
  }

  return { steps, faults }
}

/** Split a logical address into page and offset, then map it. */
export function translate(logical, pageSize, table) {
  const size = Math.max(1, Number(pageSize) || 1)
  const addr = Math.max(0, Number(logical) || 0)
  const page = Math.floor(addr / size)
  const offset = addr % size
  const frame = table[page]
  return {
    page,
    offset,
    frame: frame === undefined ? null : frame,
    physical: frame === undefined ? null : frame * size + offset,
  }
}

/** Base-and-limit check: the limit is tested before base is added. */
export function baseLimit(logical, base, limit) {
  const addr = Number(logical) || 0
  return {
    ok: addr < limit,
    physical: addr < limit ? base + addr : null,
  }
}

/** Find one directed cycle in a graph, as a list of node ids, or null. */
export function findCycle(edges) {
  const adj = new Map()
  for (const [from, to] of edges) {
    if (!adj.has(from)) adj.set(from, [])
    adj.get(from).push(to)
  }
  const state = new Map() // 0 unseen, 1 on stack, 2 done
  const stack = []

  const visit = node => {
    state.set(node, 1)
    stack.push(node)
    for (const next of adj.get(node) || []) {
      if (state.get(next) === 1) {
        const at = stack.indexOf(next)
        return [...stack.slice(at), next]
      }
      if (!state.get(next)) {
        const found = visit(next)
        if (found) return found
      }
    }
    stack.pop()
    state.set(node, 2)
    return null
  }

  for (const node of adj.keys()) {
    if (!state.get(node)) {
      const found = visit(node)
      if (found) return found
    }
  }
  return null
}

/**
 * The counter interleaving, as a list of states to step through.
 * locked = false is the lost-update interleaving; true is the same work
 * under a mutex.
 */
export function raceSequence(locked = false) {
  const steps = []
  const state = { counter: 5, r1: null, r2: null, log: [] }
  const snap = (actor, op, value) => {
    steps.push({
      counter: state.counter,
      r1: state.r1,
      r2: state.r2,
      actor,
      op,
      value,
      log: state.log.slice(),
    })
  }
  const run = (actor, ops) => {
    for (const [op, arg] of ops) {
      if (op === 'load') {
        if (actor === 'p1') state.r1 = state.counter
        else state.r2 = state.counter
        state.log.push(`${actor === 'p1' ? 'Producer' : 'Consumer'} loads counter → ${arg === 'r1' ? 'r1' : 'r2'}`)
      } else if (op === 'add') {
        state.r1 += 1
        state.log.push('Producer adds 1 in its register')
      } else if (op === 'sub') {
        state.r2 -= 1
        state.log.push('Consumer subtracts 1 in its register')
      } else if (op === 'store') {
        state.counter = actor === 'p1' ? state.r1 : state.r2
        state.log.push(`${actor === 'p1' ? 'Producer' : 'Consumer'} stores ${state.counter} into counter`)
      }
      snap(actor, op, arg)
    }
  }
  const producer = [['load', 'r1'], ['add', null], ['store', null]]
  const consumer = [['load', 'r2'], ['sub', null], ['store', null]]

  if (locked) {
    run('p1', producer)
    run('p2', consumer)
  } else {
    // Interleave so both read the old value before either writes.
    const [p0, p1, p2] = producer
    const [c0, c1, c2] = consumer
    run('p1', [p0])
    run('p2', [c0])
    run('p1', [p1])
    run('p2', [c1])
    run('p1', [p2])
    run('p2', [c2])
  }
  return steps
}

/** Reference strings used by the page-replacement lab. */
export const REF_STRINGS = {
  exam: [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1],
  belady: [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5],
}
