import { afterEach, it, expect } from 'vitest'
import { exports } from 'cloudflare:workers'
import { evictDurableObject, runInDurableObject, runDurableObjectAlarm } from 'cloudflare:test'
import { defaults, startGame } from '../../src/game/match'
import type { Room, View } from '../../src/game/room'

const origin = 'https://dev1niscool.github.io'
const sockets: WebSocket[] = []
afterEach(() => {
  for (const ws of sockets.splice(0)) ws.close()
})
function request(code: string, source = origin) {
  return exports.default.fetch('https://local.test/v1/' + code, {
    headers: { Upgrade: 'websocket', Origin: source },
  })
}
async function connect(code: string) {
  const res = await request(code)
  expect(res.status).toBe(101)
  const ws = res.webSocket!
  ws.accept()
  sockets.push(ws)
  return ws
}
type Reply = { type: string; message?: string; room: View; now: number }
function exchange(ws: WebSocket, command: object | string) {
  const reply = new Promise<Reply>((resolve) =>
    ws.addEventListener('message', (e) => resolve(JSON.parse(String(e.data))), { once: true }),
  )
  ws.send(typeof command === 'string' ? command : JSON.stringify(command))
  return reply
}
// A sync response follows all earlier frames on this socket. Using it as
// a barrier avoids any time-based guess about when a message will arrive.
function drain(ws: WebSocket) {
  return new Promise<void>((resolve) => {
    function read(e: MessageEvent) {
      const frame = JSON.parse(String(e.data))
      if (frame.type === 'sync') {
        ws.removeEventListener('message', read)
        resolve()
      }
    }
    ws.addEventListener('message', read)
    ws.send(JSON.stringify({ type: 'sync', t: Date.now() }))
  })
}

const hello = (create = false) => ({
  type: 'hello',
  key: crypto.randomUUID(),
  name: 'Test',
  create: create ? defaults(2) : undefined,
})

it('recognizes health, code and origin, and only accepts socket upgrades for game rooms', async () => {
  expect((await exports.default.fetch('https://local.test/health')).status).toBe(200)
  expect((await request('x')).status).toBe(404)
  expect((await request('ABCDEFGH', 'https://example.com')).status).toBe(403)
  expect((await exports.default.fetch('https://local.test/v1/ABCDEFGH')).status).toBe(426)
})

it('rebuilds from SQLite and hibernated sockets after eviction, without mixing room IDs', async () => {
  const player = hello(true)
  const ws = await connect('ABCDEFGH')
  const state = await exchange(ws, player)
  expect(state.room.you).toBe('aw')
  const other = await connect('ZZZZ2222')
  expect((await exchange(other, hello())).type).toBe('missing')
  const stub = exports.GameRoom.getByName('ABCDEFGH')
  await evictDurableObject(stub)
  const add = await exchange(ws, { type: 'fill' })
  expect(add.room.seats.ab?.bot).toBe(true)
  const match = await exchange(ws, { type: 'start' })
  expect(match.room.game?.boards).toHaveLength(1)
  expect(JSON.stringify(match)).not.toContain(player.key)
  ws.close()
  const back = await connect('ABCDEFGH')
  const current = await exchange(back, { ...player, create: undefined })
  expect(current.room.host).toBe(true)
  expect(current.room.game?.started).toBe(match.room.game!.started)
})
it('issues the same authoritative state to a spectator and refuses taking an occupied seat', async () => {
  const a = await connect('ABCDEFGJ'),
    b = await connect('ABCDEFGJ')
  const created = await exchange(a, hello(true))
  const guest = await exchange(b, hello())
  expect(guest.room.seats).toEqual(created.room.seats)
  expect(guest.room.you).toBeUndefined()
  expect((await exchange(b, { type: 'sit', seat: 'aw' })).type).toBe('error')
  expect((await exchange(b, { type: 'sit', seat: 'ab' })).room.you).toBe('ab')
  expect((await exchange(b, { type: 'start' })).type).toBe('error')
  expect((await exchange(b, '{bad-data')).type).toBe('error')
})
it('uses durable alarms for flag fall and expires old rooms', async () => {
  const ws = await connect('TSTALARM')
  const a = await exchange(ws, hello(true))
  expect(a.type).toBe('state')
  await exchange(ws, { type: 'fill' })
  await exchange(ws, { type: 'start' })
  const stub = exports.GameRoom.getByName('TSTALARM')
  await runInDurableObject(stub, async (_, ctx) => {
    const r = ctx.storage.kv.get<Room>('room')!
    r.game!.boards[0].since = Date.now() - 200000
    ctx.storage.kv.put('room', r)
  })
  expect(await runDurableObjectAlarm(stub)).toBe(true)
  const out = await runInDurableObject(stub, async (_, ctx) => {
    const r = ctx.storage.kv.get<Room>('room')!
    r.expires = 0
    ctx.storage.kv.put('room', r)
    return r.game!.result
  })
  expect(out).toMatchObject({ winner: 1, reason: 'flag' })
  expect(await runDurableObjectAlarm(stub)).toBe(true)
  const empty = await runInDurableObject(stub, async (_, ctx) => ctx.storage.kv.get('room'))
  expect(empty).toBeUndefined()
})
it('keeps spectators from activating unattended untimed computers', async () => {
  const stub = exports.GameRoom.getByName('WATCHERS')
  await runInDurableObject(stub, async (_, ctx) => {
    const { createRoom, act } = await import('../../src/game/room')
    const host = { key: crypto.randomUUID(), name: 'Black' }
    const start = Date.now() - 8000
    const r = createRoom({ ...defaults(2), seconds: 0 }, host, start)
    for (const cmd of [{ type: 'sit', seat: 'ab' }, { type: 'fill' }, { type: 'start' }] as const)
      act(r, host, cmd, new Set([host.key]), start)
    ctx.storage.kv.put('room', r)
  })
  const watcher = await connect('WATCHERS')
  const state = await exchange(watcher, hello())
  expect(state.room.you).toBeUndefined()
  expect(state.room.game!.moves).toHaveLength(0)
  const alarm = await runInDurableObject(stub, async (_, ctx) => ctx.storage.getAlarm())
  expect(alarm).toBeGreaterThan(Date.now() + 3600000)
})
it('guards a duel against outdated tabs, and accepts either generation for a saved Crazyhouse room', async () => {
  const oldHello = hello(true)
  const oldWire: Record<string, unknown> = { ...oldHello.create }
  delete oldWire.variant
  const legacy = await connect('PREVSEAT')
  const state = await exchange(legacy, { ...oldHello, create: oldWire })
  expect(state.room.you).toBe('aw')
  const newTab = await connect('PREVSEAT')
  expect((await exchange(newTab, { ...hello(), twoBoardDuel: true })).room.options.variant).toBe(
    'crazyhouse',
  )
  const host = await connect('DUALSEAT')
  const duel = await exchange(host, { ...hello(), create: defaults(2, 'bughouse'), twoBoardDuel: true })
  expect(duel.room.options.variant).toBe('bughouse')
  const oldTab = await connect('DUALSEAT')
  expect((await exchange(oldTab, hello())).message).toMatch(/refresh/i)
  const other = await connect('DUALSEAT')
  expect((await exchange(other, { ...hello(), twoBoardDuel: true })).room.options.variant).toBe('bughouse')
})

it('only sends private requests to the sender and partner, even with a spectator watching', async () => {
  const host = await connect('TEAMCHAT')
  await exchange(host, { ...hello(), create: defaults(4) })
  const others: WebSocket[] = []
  for (const seat of ['bb', 'ab', 'bw', undefined]) {
    const player = await connect('TEAMCHAT')
    await exchange(player, hello())
    if (seat) await exchange(player, { type: 'sit', seat })
    others.push(player)
  }

  await drain(host)
  const start = await exchange(host, { type: 'start' })
  expect(start.room.game).toBeDefined()
  await Promise.all(others.map(drain))
  const received = others.map((ws) => {
    const log: Reply[] = []
    ws.addEventListener('message', (e) => {
      const frame = JSON.parse(String(e.data))
      if (frame.type !== 'sync') log.push(frame)
    })
    return log
  })
  const ack = await exchange(host, { type: 'chat', round: start.room.round, text: 'Need a bishop' })
  await Promise.all(others.map(drain))
  expect(ack.room.messages[0].text).toBe('Need a bishop')
  expect(received.map((log) => log.length)).toEqual([1, 0, 0, 0])
  expect(received[0][0].room.messages).toEqual(ack.room.messages)
  // A subsequent public broadcast also carries a personalized projection.
  await exchange(others[3], { type: 'allChat', round: start.room.round, text: 'Nice opening' })
  await Promise.all(others.map(drain))
  for (const [i, log] of received.entries()) {
    const room = log.at(-1)!.room
    expect(room.everyone).toEqual([{ name: 'Test', text: 'Nice opening', at: expect.any(Number) }])
    expect(room.messages).toEqual(i === 0 ? ack.room.messages : [])
    if (i > 0) expect(JSON.stringify(log)).not.toContain('Need a bishop')
  }
})

it('keeps a pending reply private through hibernation and cancels it on departure', async () => {
  const white = await connect('FASTPLAY')
  await exchange(white, hello(true))
  const seat = hello()
  const black = await connect('FASTPLAY')
  await exchange(black, seat)
  await exchange(black, { type: 'sit', seat: 'ab' })
  const stub = exports.GameRoom.getByName('FASTPLAY')
  // Start without relying on a wall-clock sleep.
  await runInDurableObject(stub, async (_, state) => {
    const room = state.storage.kv.get<Room>('room')!
    room.game = startGame(room.options, Date.now() - 500)
    room.round = 1
    state.storage.kv.put('room', room)
  })
  const packet = { type: 'premove', board: 0, round: 1, ply: 0, uci: 'd7d5' }
  black.send(JSON.stringify(packet))
  const ack = await exchange(black, { type: 'sync', t: 1 })
  expect(ack.type).toBe('sync')
  await evictDurableObject(stub)
  await runInDurableObject(stub, (_, state) => {
    const r = state.storage.kv.get<Room>('room')!
    expect(r.premoves?.[0]?.uci).toBe('d7d5')
  })
  const departure = new Promise<void>((resolve) => {
    white.addEventListener('message', (e) => {
      const msg = JSON.parse(String(e.data))
      if (msg.room?.seats.ab?.online === false) resolve()
    })
  })
  black.close()
  await departure
  const reply = await exchange(white, { type: 'move', board: 0, round: 1, ply: 0, uci: 'e2e4' })
  expect(reply.room.game?.moves.map((m) => m.uci)).toEqual(['e2e4'])
})

it('keeps watch links separate from a saved seat across hibernation and permits only public chat', async () => {
  const saved = hello(true)
  const host = await connect('WATCHENG')
  await exchange(host, saved)
  const watcher = await connect('WATCHENG')
  const watching = await exchange(watcher, { ...saved, create: undefined, watch: true, name: 'Visitor' })
  expect(watching.room.you).toBeUndefined()
  expect(watching.room.host).toBe(false)
  expect(watching.room.spectators).toBe(1)
  expect((await exchange(watcher, { type: 'sit', seat: 'ab' })).type).toBe('error')
  expect((await exchange(watcher, { type: 'fill' })).type).toBe('error')
  const stub = exports.GameRoom.getByName('WATCHENG')
  await runInDurableObject(stub, (_, ctx) => {
    const r = ctx.storage.kv.get<Room>('room')!
    r.seats.ab = { key: crypto.randomUUID(), name: 'Black' }
    r.game = startGame(r.options, Date.now() - 300)
    r.round = 1
    ctx.storage.kv.put('room', r)
  })
  await evictDurableObject(stub)
  for (const action of [
    { type: 'chat', text: 'secret' },
    { type: 'move', board: 0, uci: 'e2e4', ply: 0 },
    { type: 'resign' },
    { type: 'draw' },
    { type: 'rematch' },
  ])
    expect((await exchange(watcher, { ...action, round: 1 })).type).toBe('error')
  const msg = await exchange(watcher, {
    type: 'allChat',
    text: 'hello',
    round: 1,
    from: 'aw',
    name: 'Fake host',
  })
  expect(msg.room.everyone).toEqual([{ name: 'Visitor', text: 'hello', at: expect.any(Number) }])
  expect(msg.room.messages).toEqual([])
  expect(JSON.stringify(msg)).not.toContain(saved.key)
  const back = await connect('WATCHENG')
  const state = await exchange(back, { ...saved, create: undefined })
  expect(state.room.you).toBe('aw')
  expect(state.room.spectators).toBe(1)
  expect(state.room.everyone).toEqual(msg.room.everyone)
})

it('keeps a player connection available after the spectator limit is reached', async () => {
  const code = 'FULLGAME'
  const host = hello(true)
  const socket = await connect(code)
  await exchange(socket, host)
  await exchange(socket, { type: 'fill' })
  await exchange(socket, { type: 'start' })
  for (let n = 1; n <= 20; n++) {
    const guest = await connect(code)
    const view = await exchange(guest, { ...hello(), watch: true })
    expect(view.room.spectators).toBe(n)
  }
  const extra = await connect(code)
  expect((await exchange(extra, hello())).message).toMatch(/spectator spots/)
  const player = await connect(code)
  const back = await exchange(player, { ...host, create: undefined })
  expect(back.room.you).toBe('aw')
  expect(back.room.spectators).toBe(20)
})

it('limits bursts in Everyone chat without blocking the player from moving', async () => {
  const code = 'CHATSPED'
  const host = await connect(code)
  await exchange(host, hello(true))
  await exchange(host, { type: 'fill' })
  await exchange(host, { type: 'start' })
  const stub = exports.GameRoom.getByName(code)
  await runInDurableObject(stub, (_, ctx) => {
    const room = ctx.storage.kv.get<Room>('room')!
    room.game = startGame(room.options, Date.now() - 500)
    ctx.storage.kv.put('room', room)
  })
  for (let i = 0; i < 5; i++) {
    const state = await exchange(host, { type: 'allChat', round: 1, text: 'Short message ' + i })
    expect(state.room.everyone).toHaveLength(i + 1)
  }
  expect((await exchange(host, { type: 'allChat', round: 1, text: 'One too many' })).message).toMatch(
    /wait/,
  )
  const next = await exchange(host, { type: 'move', board: 0, uci: 'e2e4', ply: 0, round: 1 })
  expect(next.room.game!.moves[0].uci).toBe('e2e4')
  expect(next.room.everyone).toHaveLength(5)
})

it('persists an opponent-only takeback across hibernation and refuses stale moves after acceptance', async () => {
  const code = 'UNDAACPT'
  const white = await connect(code)
  await exchange(white, hello(true))
  const black = await connect(code)
  await exchange(black, hello())
  await exchange(black, { type: 'sit', seat: 'ab' })
  const observer = await connect(code)
  await exchange(observer, hello())
  const stub = exports.GameRoom.getByName(code)
  await runInDurableObject(stub, (_, state) => {
    const r = state.storage.kv.get<Room>('room')!
    r.game = startGame(r.options, Date.now() - 500)
    r.round = 1
    state.storage.kv.put('room', r)
  })
  await drain(white)
  const move = { type: 'move', board: 0, ply: 0, round: 1, uci: 'e2e4' }
  expect((await exchange(white, move)).room.game?.moves[0].san).toBe('e4')
  await Promise.all([black, observer].map(drain))
  const offers: Reply[] = []
  for (const ws of [black, observer])
    ws.addEventListener(
      'message',
      (e) => {
        const value = JSON.parse(String(e.data))
        if (value.type === 'state') offers.push(value)
      },
      { once: true },
    )
  const request = await exchange(white, { type: 'takeback', board: 0, ply: 1, round: 1 })
  const pending = request.room.takebacks![0]
  expect(pending).toMatchObject({ board: 0, from: 'aw', to: 'ab', plies: 1 })
  await Promise.all([black, observer].map(drain))
  expect(offers.find((o) => o.room.you === 'ab')?.room.takebacks).toEqual([pending])
  const publicView = offers.find((o) => !o.room.you)!
  expect(publicView.room.takebacks).toEqual([])
  expect(JSON.stringify(publicView)).not.toContain(pending.id)
  await evictDurableObject(stub)
  const agree = { type: 'answerTakeback', id: pending.id, round: 1, accept: true }
  expect((await exchange(observer, agree)).type).toBe('error')
  expect((await exchange(white, agree)).type).toBe('error')
  const restored = await exchange(black, agree)
  expect(restored.room.game?.boards[0]).toMatchObject({ turn: 'white', ply: 0, generation: 1 })
  expect(restored.room.takebacks).toEqual([])
  await drain(white)
  await evictDurableObject(stub)
  expect((await exchange(white, move)).message).toMatch(/takeback/i)
  const next = await exchange(white, { ...move, uci: 'd2d4', generation: 1 })
  expect(next.room.game?.moves.map((m) => m.san)).toEqual(['d4'])
})
