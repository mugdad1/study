import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  feistelRounds, feistelUndo, rsa, diffieHellman, xorHash,
  firewallCheck, sqlRun, sqlText, SQL_TABLE, modInverse,
  passwordStrength, IR_PHASES, checkOrder, riskScore, malwareSpread,
  idsScan, synFlood, selectNodes, DOM_TREE, applyDomOp, eventPath,
  phpEcho, phpArrayOp, phpDb, fakeHash,
} from '../js/labs.js'

describe('Feistel', () => {
  it('runs four rounds and undoes them back to the block', () => {
    const keys = [0x0a, 0x0b, 0x0c, 0x0d]
    const enc = feistelRounds(0x12, 0x34, keys)
    assert.equal(enc.steps.length, 4)
    const dec = feistelUndo(enc.l, enc.r, keys)
    assert.equal(dec.block, 0x1234)
  })

  it('changes the block when one key changes', () => {
    const a = feistelRounds(0x12, 0x34, [1, 2, 3, 4])
    const b = feistelRounds(0x12, 0x34, [1, 2, 3, 5])
    assert.notEqual(a.block, b.block)
  })
})

describe('RSA', () => {
  it('builds the card pair from p=7, q=11, e=13', () => {
    const r = rsa({ p: 7, q: 11, e: 13, m: 5 })
    assert.equal(r.n, 77)
    assert.equal(r.phi, 60)
    assert.equal(r.d, 37)
    assert.equal(r.back, 5)
    assert.ok(r.ok)
  })

  it('refuses an e that is not coprime with ø', () => {
    assert.match(rsa({ p: 7, q: 11, e: 10, m: 5 }).error, /shares a factor/)
  })

  it('refuses a message at or above n', () => {
    assert.match(rsa({ p: 7, q: 11, e: 13, m: 77 }).error, /smaller than n/)
  })

  it('finds the inverse of e modulo ø', () => {
    assert.equal(modInverse(13, 60), 37)
    assert.equal(modInverse(17, 3120), 2753)
  })
})

describe('Diffie–Hellman', () => {
  it('lands both sides on the same secret', () => {
    const r = diffieHellman({ p: 23, g: 5, a: 6, b: 15 })
    assert.ok(r.equal)
    assert.equal(r.sA, r.sB)
  })
})

describe('XOR hash', () => {
  it('XORs every block into one digest', () => {
    assert.equal(xorHash([0b1010, 0b0110]), 0b1100)
    assert.equal(xorHash([12, 12]), 0)
  })
})

describe('firewall', () => {
  const rules = [
    { action: 'allow', proto: 'tcp', port: 80, src: 'any' },
    { action: 'allow', proto: 'tcp', port: 443, src: 'any' },
    { action: 'deny', proto: 'any', port: 'any', src: 'any' },
  ]

  it('allows HTTP on the first matching rule', () => {
    const r = firewallCheck(rules, { proto: 'tcp', port: 80, src: '10.0.0.5' })
    assert.equal(r.allowed, true)
    assert.equal(r.index, 0)
  })

  it('denies an unmatched port at the default rule', () => {
    const r = firewallCheck(rules, { proto: 'udp', port: 53, src: '10.0.0.5' })
    assert.equal(r.allowed, false)
    assert.equal(r.index, 2)
  })

  it('lets a source restriction narrow a rule', () => {
    const strict = [{ action: 'allow', proto: 'tcp', port: 22, src: '10.0.' }]
    assert.equal(firewallCheck(strict, { proto: 'tcp', port: 22, src: '10.0.0.9' }).allowed, true)
    assert.equal(firewallCheck(strict, { proto: 'tcp', port: 22, src: '192.168.' }).allowed, false)
  })
})

describe('SQL builder', () => {
  it('builds a SELECT with a WHERE clause', () => {
    assert.equal(
      sqlText({ op: 'select', fields: ['name', 'city'], where: { field: 'city', op: '=', value: 'Riyadh' } }),
      "SELECT name, city FROM students WHERE city = 'Riyadh'",
    )
  })

  it('returns the rows that match', () => {
    const r = sqlRun(SQL_TABLE, { op: 'select', fields: ['name'], where: { field: 'city', op: '=', value: 'Riyadh' } })
    assert.deepEqual(r.rows, [{ name: 'Ali' }, { name: 'Omar' }])
  })

  it('inserts a row and renumbers it', () => {
    const r = sqlRun(SQL_TABLE, { op: 'insert', values: [5, 'Nada', 'B', 'Abha'] })
    assert.equal(r.rows.length, 5)
    assert.equal(r.rows[4].name, 'Nada')
  })

  it('updates and deletes only matching rows', () => {
    const up = sqlRun(SQL_TABLE, { op: 'update', fields: ['grade'], values: ['A'], where: { field: 'name', op: '=', value: 'Sara' } })
    assert.equal(up.rows.find(r => r.name === 'Sara').grade, 'A')
    const del = sqlRun(SQL_TABLE, { op: 'delete', where: { field: 'city', op: '=', value: 'Riyadh' } })
    assert.equal(del.rows.length, 2)
  })
})

describe('password strength', () => {
  it('calls a dictionary word weak', () => {
    const r = passwordStrength('password')
    assert.equal(r.common, true)
    assert.equal(r.level, 'weak')
  })

  it('rates a long passphrase strong', () => {
    const r = passwordStrength('correct horse battery staple')
    assert.equal(r.level, 'strong')
    assert.ok(r.bits > 80)
  })

  it('adds the length advice to a short password', () => {
    const r = passwordStrength('Ab1!')
    assert.ok(r.notes.some(n => n.includes('12+')))
  })
})

describe('incident response order', () => {
  it('accepts the lecture order', () => {
    assert.equal(checkOrder(IR_PHASES).correct, true)
  })

  it('points at the first wrong position', () => {
    const r = checkOrder(['Preparation', 'Containment', 'Detection and analysis', 'Eradication', 'Recovery', 'Lessons learned'])
    assert.equal(r.correct, false)
    assert.equal(r.wrong[0], 1)
  })
})

describe('risk score', () => {
  it('puts 4 × 4 in the critical band', () => {
    assert.deepEqual(riskScore(4, 4), { score: 16, level: 'critical', treatment: 'avoid the activity or transfer the risk' })
  })

  it('puts 1 × 1 in the low band', () => {
    assert.equal(riskScore(1, 1).level, 'low')
  })

  it('clamps values to the 5 × 5 matrix', () => {
    assert.equal(riskScore(99, 99).score, 25)
    assert.equal(riskScore(0, 0).score, 1)
  })
})

describe('malware spread', () => {
  it('infects the four neighbours in round one', () => {
    const h = malwareSpread({ size: 5, infected: [12], rounds: 1 })
    assert.equal(h[1].size, 5)
  })

  it('freezes when patched', () => {
    const h = malwareSpread({ size: 5, infected: [12], rounds: 3, patched: true })
    assert.equal(h[3].size, 1)
  })
})

describe('IDS signatures', () => {
  const packets = [
    { src: 'a', dst: 's', port: 80, flags: 'SYN' },
    { src: 'a', dst: 's', port: 443, flags: 'SYN' },
    { src: 'a', dst: 's', port: 22, flags: 'SYN' },
    { src: 'b', dst: 's', port: 80, flags: 'SYN', bad: true },
    { src: 'c', dst: 's', port: 80, flags: 'SYN' },
    { src: 'd', dst: 's', port: 80, flags: 'SYN' },
  ]

  it('alerts once on the port scan, not on every later packet', () => {
    const r = idsScan(packets)
    assert.equal(r.filter(p => p.alert).length, 3)
    assert.match(r[2].alerts[0], /port scan/)
    assert.match(r[3].alerts[0], /blocklisted/)
    assert.match(r[5].alerts[0], /SYN flood/)
  })
})

describe('SYN flood', () => {
  const arrivals = [
    { kind: 'syn', id: 'A1' }, { kind: 'syn', id: 'A2' },
    { kind: 'syn', id: 'A3' }, { kind: 'syn', id: 'A4' },
    { kind: 'syn', id: 'A5' }, { kind: 'syn', id: 'A6' },
    { kind: 'ack', id: 'L1' },
  ]

  it('drops the attack overflow and the real client', () => {
    assert.equal(synFlood({ queueSize: 4, arrivals }).dropped, 3)
  })

  it('keeps every client with SYN cookies', () => {
    assert.equal(synFlood({ queueSize: 4, arrivals, cookies: true }).dropped, 0)
  })
})

describe('DOM selectors', () => {
  it('finds every list item', () => {
    assert.equal(selectNodes(DOM_TREE, 'li').length, 3)
  })

  it('finds by class and id', () => {
    assert.equal(selectNodes(DOM_TREE, '.item').length, 2)
    assert.equal(selectNodes(DOM_TREE, '#list').length, 1)
  })

  it('combines tag and class, and accepts a comma list', () => {
    assert.equal(selectNodes(DOM_TREE, 'li.last').length, 1)
    assert.equal(selectNodes(DOM_TREE, 'h1, p').length, 2)
  })
})

describe('DOM operations', () => {
  const base = { title: 'My page', intro: 'Hello', items: ['One', 'Two', 'Three'], highlight: false, color: '' }

  it('changes the heading text', () => {
    const r = applyDomOp(base, 'text')
    assert.equal(r.state.title, 'Updated by JavaScript')
  })

  it('adds and removes a list item without touching the original', () => {
    const add = applyDomOp(base, 'add')
    assert.equal(add.state.items.length, 4)
    assert.equal(base.items.length, 3)
    const remove = applyDomOp(add.state, 'remove')
    assert.equal(remove.state.items.length, 3)
  })
})

describe('event propagation', () => {
  it('runs capture, target, then bubble', () => {
    const log = eventPath()
    assert.deepEqual(log.map(e => e.phase), [
      'capture', 'capture', 'capture', 'target', 'bubble', 'bubble', 'bubble',
    ])
  })

  it('stops the bubble at middle', () => {
    const log = eventPath({ stopAt: 'middle' })
    assert.equal(log.at(-1).phase, 'stop')
    assert.equal(log.at(-1).id, 'middle')
    assert.ok(!log.some(e => e.phase === 'bubble' && e.id === 'outer'))
  })
})

describe('PHP helpers', () => {
  it('builds the echo line', () => {
    assert.equal(phpEcho({ name: 'Ali', age: 20 }).output, 'Hello, Ali. You are 20.')
  })

  it('sorts and renumbers an indexed array', () => {
    const r = phpArrayOp({ op: 'sort', arr: [3, 1, 2] })
    assert.deepEqual(r.arr, [1, 2, 3])
    assert.deepEqual(r.result, [1, 2, 3])
  })

  it('pushes and pops', () => {
    assert.deepEqual(phpArrayOp({ op: 'push', arr: [1], value: 2 }).arr, [1, 2])
    assert.equal(phpArrayOp({ op: 'pop', arr: [1, 2] }).result, 2)
  })

  it('wraps a SELECT in mysqli', () => {
    const r = phpDb({ rows: SQL_TABLE.rows }, { op: 'select', fields: [], where: null })
    assert.match(r.code, /mysqli/)
    assert.equal(r.rows.length, 4)
  })

  it('hashes deterministically and changes with the salt', () => {
    assert.equal(fakeHash('abc'), fakeHash('abc'))
    assert.notEqual(fakeHash('abc', 'x9f2'), fakeHash('abc', 'k2p7'))
    assert.match(fakeHash('abc'), /^\$2y\$10\$/)
  })
})
