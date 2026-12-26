import { describe, expect, it } from 'vitest'
import { defaults } from '../src/game/match'
import type { Players } from '../src/game/match'
import { createRoom, disconnect, act, snapshot, wake, nextWake, seatsFor, rejoin } from '../src/game/room'
import type { Command, Room } from '../src/game/room'
import { pickMove } from '../src/game/bot'
import { parseFen } from 'chessops/fen'

const keys = ['privateAlpha', 'privateBeta', 'privateGamma', 'privateDelta', 'privateObserver']
const person = (i: number) => ({ key: keys[i], name: 'Player ' + i })
const online = new Set(keys)
function send(r: Room, i: number, cmd: Command, now = 5000, here = online) {
  return act(r, person(i), cmd, here, now)
}
function lobby(players: Players = 4) {
  return createRoom(defaults(players), person(0), 0)
}
function full(players: Players = 4) {
  const r = lobby(players)
  for (const [i, seat] of seatsFor(players).entries())
    if (i > 0) expect(send(r, i, { type: 'sit', seat })).toBeUndefined()
  return r
}
function started(players: Players = 4) {
  const r = full(players)
  expect(send(r, 0, { type: 'start' }, 1000)).toBeUndefined()
  return r
}
function move(r: Room, i: number, board: number, uci: string, ply: number, round = 1) {
  return send(r, i, { type: 'move', board, uci, ply, round })
}
describe('private rooms', () => {
  it('gives the creator one seat and allows switching to free seats before play', () => {
    const r = lobby()
    expect(snapshot(r, keys[0], online)).toMatchObject({ you: 'aw', host: true })
    expect(send(r, 0, { type: 'sit', seat: 'bb' })).toBeUndefined()
    expect(send(r, 1, { type: 'sit', seat: 'bb' })).toBeTruthy()
    expect(send(r, 1, { type: 'sit', seat: 'aw' })).toBeUndefined()
    expect(send(r, 1, { type: 'remove', seat: 'bb' })).toBeTruthy()
    expect(send(r, 1, { type: 'bot', seat: 'ab' })).toBeTruthy()
    expect(send(r, 0, { type: 'remove', seat: 'aw' })).toBeUndefined()
    expect(snapshot(r, keys[1], online).you).toBeUndefined()
  })
  it('refuses to start for non-hosts or with empty or disconnected seats', () => {
    const r = lobby(2)
    expect(send(r, 0, { type: 'start' })).toBeTruthy()
    expect(send(r, 1, { type: 'sit', seat: 'ab' })).toBeUndefined()
    expect(send(r, 1, { type: 'start' })).toBeTruthy()
    expect(send(r, 0, { type: 'start' }, 2000, new Set([keys[0]]))).toBeTruthy()
    expect(send(r, 0, { type: 'start' })).toBeUndefined()
    expect(send(r, 0, { type: 'remove', seat: 'ab' })).toBeTruthy()
    expect(send(r, 1, { type: 'leave' })).toBeTruthy()
  })
  it('permits host recovery only for a seated guest when the host leaves the lobby', () => {
    const r = full()
    expect(send(r, 1, { type: 'host' })).toBeTruthy()
    const missing = new Set(keys.slice(1))
    expect(send(r, 4, { type: 'host' }, 2000, missing)).toBeTruthy()
    expect(send(r, 1, { type: 'host' }, 2000, missing)).toBeUndefined()
    expect(snapshot(r, keys[1], online).host).toBe(true)
    expect(send(r, 0, { type: 'fill' })).toBeTruthy()
  })
  it('does not expose guest keys, private history or partner chat to other players', () => {
    const r = started()
    expect(send(r, 0, { type: 'chat', round: 1, text: 'Knight please' })).toBeUndefined()
    for (const i of [0, 1, 2, 3, 4]) {
      const view = JSON.stringify(snapshot(r, keys[i], online))
      expect(view).not.toContain('private')
      expect(view.includes('Knight please')).toBe([0, 3].includes(i))
    }
    expect(send(r, 4, { type: 'chat', round: 1, text: 'Hello' })).toBeTruthy()
    expect(send(r, 1, { type: 'chat', round: 1, text: ' '.repeat(30) })).toBeTruthy()
    expect(send(r, 3, { type: 'chat', round: 1, text: 'x'.repeat(1000) })).toBeTruthy()
  })
  it('keeps public snapshots compact and private, including on reconnect', () => {
    const r = started(2)
    expect(move(r, 0, 0, 'e2e4', 0)).toBeUndefined()
    const view = snapshot(structuredClone(r), keys[1], new Set([keys[1]]))
    expect(view.you).toBe('ab')
    expect(view.seats.aw?.online).toBe(false)
    expect(view.game?.moves[0].san).toBe('e4')
    expect(JSON.stringify(view)).not.toContain('repetitions')
    expect(snapshot(r, keys[4], online).you).toBeUndefined()
  })
  it('rejects invalid commands and prototype seat names without changing occupancy', () => {
    const r = lobby(3)
    for (const cmd of [
      null,
      undefined,
      {},
      { type: 'sit', seat: 'bb' },
      { type: 'sit', seat: 'toString' },
      { type: 'remove', seat: '__proto__' },
      { type: 'fill', extra: true },
      { type: 'start', now: -1 },
    ]) {
      expect(send(r, 1, cmd as Command)).toBeTruthy()
    }
    expect(Object.keys(snapshot(r, keys[1], online).seats)).toEqual(['aw'])
  })
})
describe('seats, turns and outcomes', () => {
  it.each([3, 4] as const)(
    'keeps simultaneous board moves and the pass from A to B for %i players',
    (players) => {
      const r = started(players)
      expect(move(r, 1, 0, 'e2e4', 0)).toBeTruthy()
      expect(move(r, 0, 0, 'e2e4', 0)).toBeUndefined()
      expect(move(r, 2, 1, 'g2g4', 0)).toBeUndefined()
      expect(move(r, 1, 0, 'd7d5', 1)).toBeUndefined()
      expect(move(r, 0, 0, 'e4d5', 2)).toBeUndefined()
      const blackB = players === 3 ? 0 : 3
      expect(move(r, 1, 1, 'P@f6', 1)).toBeTruthy()
      expect(move(r, blackB, 1, 'P@f6', 1)).toBeUndefined()
      expect(r.game!.boards[1].ply).toBe(2)
      expect(parseFen(r.game!.boards[1].fen).unwrap().pockets!.size()).toBe(0)
      expect(r.game!.moves).toHaveLength(5)
    },
  )
  it('denies a spectator, stale messages, wrong board and out-of-turn requests', () => {
    const r = started()
    expect(move(r, 4, 0, 'e2e4', 0)).toBeTruthy()
    expect(move(r, 0, 1, 'e2e4', 0)).toBeTruthy()
    expect(move(r, 0, 2, 'e2e4', 0)).toBeTruthy()
    expect(move(r, 0, 0, 'e2e4', 0, 2)).toBeTruthy()
    expect(move(r, 0, 0, 'e2e4', 0)).toBeUndefined()
    expect(move(r, 1, 0, 'e7e5', 1)).toBeUndefined()
    expect(move(r, 0, 0, 'g1f3', 0)).toBeTruthy()
    expect(send(r, 4, { type: 'resign', round: 1 })).toBeTruthy()
    expect(r.game!.moves).toHaveLength(2)
  })
  it('resigns the correct team and rematches only on consent', () => {
    const r = started(3)
    expect(send(r, 2, { type: 'resign', round: 1 })).toBeUndefined()
    expect(r.game?.result).toMatchObject({ winner: 0, reason: 'resign', board: 1 })
    expect(move(r, 0, 0, 'e2e4', 0)).toBeTruthy()
    expect(send(r, 4, { type: 'rematch', round: 1 })).toBeTruthy()
    for (const i of [0, 2, 1]) expect(send(r, i, { type: 'rematch', round: 1 })).toBeUndefined()
    expect(r.game?.result).toBeUndefined()
    expect(r.round).toBe(2)
    expect(r.game?.moves).toEqual([])
    expect(move(r, 0, 0, 'e2e4', 0, 1)).toBeTruthy()
  })
  it('rejects delayed game commands after a rematch', () => {
    const r = started(2)
    const resign = { type: 'resign', round: 1 } as const
    expect(send(r, 0, resign)).toBeUndefined()
    for (const i of [0, 1]) expect(send(r, i, { type: 'rematch', round: 1 })).toBeUndefined()
    expect(r.round).toBe(2)
    expect(send(r, 0, resign)).toBeTruthy()
    expect(send(r, 1, { type: 'draw', round: 1 })).toBeTruthy()
    expect(send(r, 0, { type: 'chat', round: 1, text: 'old message' })).toBeTruthy()
    expect(r.game!.result).toBeUndefined()
    expect(send(r, 1, { type: 'resign', round: 2 })).toBeUndefined()
    expect(send(r, 0, { type: 'lobby', round: 1 })).toBeTruthy()
    expect(send(r, 0, { type: 'rematch', round: 1 })).toBeTruthy()
    expect(r.game!.result?.winner).toBe(0)
  })
  it('accepts a unanimous draw, allows a new pregame lobby', () => {
    const r = started(2)
    for (const i of [0, 1]) expect(send(r, i, { type: 'draw', round: 1 })).toBeUndefined()
    expect(r.game!.result).toMatchObject({ winner: null, reason: 'agreement' })
    expect(send(r, 1, { type: 'lobby', round: 1 })).toBeTruthy()
    expect(send(r, 0, { type: 'lobby', round: 1 })).toBeUndefined()
    expect(r.game).toBeUndefined()
    expect(send(r, 1, { type: 'leave' })).toBeUndefined()
    expect(snapshot(r, keys[1], online).you).toBeUndefined()
  })
  it('closes on server time even during an attempted resignation', () => {
    const r = started()
    const at = nextWake(r, true)
    expect(at).toBe(r.game!.started + 180000)
    send(r, 0, { type: 'resign', round: 1 }, at + 100)
    expect(r.game!.result).toMatchObject({ reason: 'flag', winner: null, at })
  })
})
describe('practice seats', () => {
  it('fills only vacant seats and never moves for a human', () => {
    const r = lobby()
    expect(send(r, 0, { type: 'fill' })).toBeUndefined()
    expect(send(r, 0, { type: 'start' }, 1000)).toBeUndefined()
    const alarm = nextWake(r, true)
    expect(alarm).toBeGreaterThan(r.game!.started)
    expect(alarm).toBeLessThan(10000)
    wake(r, alarm, true)
    expect(r.game!.boards[1].ply).toBe(1)
    expect(r.game!.boards[0].ply).toBe(0)
    expect(nextWake(r, false)).toBe(r.game!.started + 180000)
  })
  it('takes an exposed king and blocks check with a pocket when needed', () => {
    expect(pickMove('4k3/8/8/1B6/8/8/8/4K3[] w - - 0 1', defaults(4))).toBe('b5e8')
    expect(pickMove('k3r3/8/8/8/8/8/3P1P2/3RKR2[N] w - - 0 1', defaults(2))).toMatch(/^N@e[2-7]$/)
  })
})

describe('human control of draws and rematches', () => {
  it('lets teammates accept a draw while computers are playing on either board', () => {
    const r = lobby()
    expect(send(r, 1, { type: 'sit', seat: 'bb' })).toBeUndefined()
    expect(send(r, 0, { type: 'fill' })).toBeUndefined()
    expect(send(r, 0, { type: 'start' })).toBeUndefined()
    expect(send(r, 0, { type: 'draw', round: 1 }, 8000)).toBeUndefined()
    expect(wake(r, nextWake(r, true), true)).toBe(true)
    expect(r.game?.moves).toHaveLength(1)
    expect(r.draw).toEqual(['aw'])
    expect(send(r, 1, { type: 'draw', round: 1 }, 9500)).toBeUndefined()
    expect(r.game?.result?.reason).toBe('agreement')
  })
  it('still withdraws a pending draw when a human makes a move', () => {
    const r = started()
    expect(send(r, 1, { type: 'draw', round: 1 })).toBeUndefined()
    expect(move(r, 0, 0, 'e2e4', 0)).toBeUndefined()
    expect(r.draw).toEqual([])
  })
  it('resumes a unanimously accepted rematch only when all humans have returned', () => {
    const r = started(2)
    send(r, 0, { type: 'resign', round: 1 })
    send(r, 0, { type: 'rematch', round: 1 })
    send(r, 1, { type: 'rematch', round: 1 }, 7000, new Set([keys[1]]))
    expect(r.round).toBe(1)
    expect(r.rematch).toHaveLength(2)
    expect(rejoin(r, new Set([keys[1], keys[4]]), 7100)).toBe(false)
    expect(rejoin(r, online, 7200)).toBe(true)
    expect(r.round).toBe(2)
    expect(r.game?.result).toBeUndefined()
    expect(r.game?.started).toBeGreaterThan(7200)
    expect(rejoin(r, online, 7300)).toBe(false)
  })
})

describe('two-player Bughouse', () => {
  it('assigns opposite colors on the two boards to each player, including pocket access', () => {
    const options = defaults(2, 'bughouse')
    const r = createRoom(options, person(0), 0)
    expect(send(r, 1, { type: 'sit', seat: 'ab' })).toBeUndefined()
    expect(send(r, 0, { type: 'start' }, 1000)).toBeUndefined()
    expect(r.game?.boards).toHaveLength(2)
    expect(r.game?.repetitions).toBeUndefined()
    expect(r.game?.options).toMatchObject({ capture: true, checkmate: true, variant: 'bughouse' })
    expect(move(r, 0, 1, 'd2d4', 0)).toBeTruthy()
    expect(move(r, 1, 1, 'd2d4', 0)).toBeUndefined()
    expect(move(r, 0, 0, 'e2e4', 0)).toBeUndefined()
    expect(move(r, 1, 0, 'd7d5', 1)).toBeUndefined()
    expect(move(r, 0, 0, 'e4d5', 2)).toBeUndefined()
    expect(move(r, 1, 1, 'P@f6', 1)).toBeTruthy()
    expect(move(r, 0, 1, 'P@f6', 1)).toBeUndefined()
    expect(move(r, 1, 0, 'd8d5', 3)).toBeUndefined()
    expect(move(r, 1, 1, 'P@c5', 2)).toBeUndefined()
    expect(r.game?.moves).toHaveLength(7)
    expect(r.game?.boards.map((b) => parseFen(b.fen).unwrap().pockets!.size())).toEqual([0, 0])
    expect(send(r, 0, { type: 'resign', round: 1 })).toBeUndefined()
    expect(r.game?.result?.winner).toBe(1)
  })
  it('does not change variants mid-lobby and recognizes older Crazyhouse rooms without a variant tag', () => {
    const r = createRoom(defaults(2, 'bughouse'), person(0), 0)
    expect(send(r, 0, { type: 'settings', options: defaults(2) })).toBeTruthy()
    const classic = defaults(2)
    delete classic.variant
    const legacy = createRoom(classic, person(0), 0)
    expect(send(legacy, 0, { type: 'fill' })).toBeUndefined()
    expect(send(legacy, 0, { type: 'start' })).toBeUndefined()
    expect(legacy.game?.boards).toHaveLength(1)
  })
})

describe('host handoff and message isolation', () => {
  it('hands an empty lobby to the next person who actually takes a seat', () => {
    const r = lobby()
    send(r, 0, { type: 'fill' })
    send(r, 0, { type: 'leave' })
    expect(snapshot(r, keys[0], online).host).toBe(false)
    expect(snapshot(r, keys[1], online).host).toBe(false)
    expect(send(r, 1, { type: 'sit', seat: 'aw' })).toBeUndefined()
    expect(snapshot(r, keys[1], online).host).toBe(true)
    expect(send(r, 0, { type: 'start' })).toBeTruthy()
    expect(send(r, 1, { type: 'start' })).toBeUndefined()
  })
  it('prefers connected humans over disconnected teammates and computers for host handoff', () => {
    const r = full()
    const here = new Set([keys[0], keys[3]])
    send(r, 0, { type: 'leave' }, 5000, here)
    expect(snapshot(r, keys[3], here).host).toBe(true)
    expect(snapshot(r, keys[1], here).host).toBe(false)
  })
  it('keeps each team’s messages independent even when the opposing chat fills up', () => {
    const r = started()
    expect(send(r, 0, { type: 'chat', text: 'Need a pawn', round: 1 })).toBeUndefined()
    for (let i = 0; i < 45; i++) send(r, 1, { type: 'chat', text: 'message ' + i, round: 1 }, 5300 + i)
    expect(snapshot(r, keys[3], online).messages.map((m) => m.text)).toEqual(['Need a pawn'])
    expect(snapshot(r, keys[2], online).messages).toHaveLength(40)
    expect(snapshot(r, keys[4], online).messages).toHaveLength(0)
  })
})

describe('private premoves', () => {
  function queue(
    r: Room,
    i: number,
    board: number,
    uci: string,
    ply = r.game!.boards[board].ply,
    now = 4200,
  ) {
    return send(r, i, { type: 'premove', board, ply, uci, round: 1 }, now)
  }
  it('plays a legal reply instantly, credits the increment once and never publishes the intention', () => {
    const r = full(2)
    r.options.increment = 2
    send(r, 0, { type: 'start' }, 1000)
    expect(queue(r, 1, 0, 'd7d5')).toBeUndefined()
    for (let i = 0; i < keys.length; i++)
      expect(JSON.stringify(snapshot(r, keys[i], online))).not.toContain('d7d5')
    expect(r.game!.moves).toHaveLength(0)
    expect(move(r, 0, 0, 'e2e4', 0)).toBeUndefined()
    expect(r.game!.moves.map((m) => m.uci)).toEqual(['e2e4', 'd7d5'])
    expect(r.game!.boards[0]).toMatchObject({
      turn: 'white',
      since: 5000,
      remaining: { white: 180200, black: 182000 },
    })
    expect(move(r, 0, 0, 'g1f3', 2)).toBeUndefined()
    expect(r.game!.moves).toHaveLength(3)
  })
  it('supports cancellation and replacement on one board without changing another', () => {
    const r = started()
    expect(queue(r, 1, 0, 'a7a6')).toBeUndefined()
    expect(queue(r, 1, 0, 'g8f6')).toBeUndefined()
    expect(queue(r, 3, 1, 'd7d5')).toBeUndefined()
    expect(queue(r, 3, 1, '')).toBeUndefined()
    move(r, 2, 1, 'c2c4', 0)
    move(r, 0, 0, 'd2d4', 0)
    expect(r.game!.moves.map((m) => m.uci)).toEqual(['c2c4', 'd2d4', 'g8f6'])
  })
  it('executes two independent solo premoves and transfers captures before a reserve drop', () => {
    const r = started(3)
    move(r, 0, 0, 'e2e4', 0)
    expect(queue(r, 0, 0, 'e4d5', 1, 5000)).toBeUndefined()
    expect(queue(r, 0, 1, 'c7c5', 0, 5000)).toBeUndefined()
    move(r, 1, 0, 'd7d5', 1)
    move(r, 2, 1, 'd2d4', 0)
    expect(r.game!.moves.map((m) => m.uci)).toEqual(['e2e4', 'd7d5', 'e4d5', 'd2d4', 'c7c5'])
    expect(queue(r, 0, 1, 'P@d2', 2, 5000)).toBeUndefined()
    move(r, 2, 1, 'e2e4', 2)
    expect(r.game!.boards[1].last).toBe('P@d2')
    expect(parseFen(r.game!.boards[1].fen).unwrap().pockets!.black.pawn).toBe(0)
  })
  it('discards a reply that became illegal and an occupied predrop without removing material', () => {
    const r = started(2)
    expect(queue(r, 1, 0, 'd7e6')).toBeUndefined()
    move(r, 0, 0, 'e2e4', 0)
    expect(r.game!.boards[0].ply).toBe(1)
    move(r, 1, 0, 'd7d5', 1)
    move(r, 0, 0, 'e4d5', 2)
    expect(queue(r, 0, 0, 'P@e6', 3, 5000)).toBeUndefined()
    move(r, 1, 0, 'e7e6', 3)
    expect(r.game!.boards[0].ply).toBe(4)
    expect(parseFen(r.game!.boards[0].fen).unwrap().pockets!.white.pawn).toBe(1)
    move(r, 0, 0, 'b1c3', 4)
    move(r, 1, 0, 'e6d5', 5)
    expect(r.game!.boards[0].ply).toBe(6)
  })
  it('checks turn, seat, target, reserve, board, round and flag before honoring a queue', () => {
    const r = started()
    expect(queue(r, 0, 0, 'e2e4')).toBeTruthy()
    expect(queue(r, 4, 0, 'e7e5')).toBeTruthy()
    expect(queue(r, 1, 1, 'e7e5')).toBeTruthy()
    expect(queue(r, 1, 0, 'e2e4')).toBeTruthy()
    expect(queue(r, 1, 0, 'N@f6')).toBeTruthy()
    expect(queue(r, 1, 0, 'not-a-move')).toBeTruthy()
    expect(queue(r, 1, 0, 'd7d5', 2)).toBeTruthy()
    expect(queue(r, 1, 2, 'd7d5', 0)).toBeTruthy()
    expect(send(r, 1, { type: 'premove', round: 2, board: 0, ply: 0, uci: 'e7e5' })).toBeTruthy()
    expect(queue(r, 1, 0, 'e7e5')).toBeUndefined()
    send(r, 0, { type: 'move', round: 1, board: 0, ply: 0, uci: 'e2e4' }, 185000)
    expect(r.game!.result?.reason).toBe('flag')
    expect(r.game!.moves).toHaveLength(0)
  })
  it('handles a packet crossing the opponent move without backdating the clock or playing it twice', () => {
    const r = started(2)
    move(r, 0, 0, 'e2e4', 0)
    expect(queue(r, 1, 0, 'c7c5', 0, 5100)).toBeUndefined()
    expect(r.game!.boards[0].remaining.black).toBe(179900)
    queue(r, 1, 0, 'c7c5', 0, 5200)
    send(r, 0, { type: 'move', board: 0, round: 1, ply: 2, uci: 'd2d4' }, 5300)
    expect(r.game!.moves.map((m) => m.uci)).toEqual(['e2e4', 'c7c5', 'd2d4'])
  })
  it('resolves a premove on a computer reply', () => {
    const r = lobby(2)
    send(r, 0, { type: 'sit', seat: 'ab' })
    send(r, 0, { type: 'fill' })
    send(r, 0, { type: 'start' }, 1000)
    expect(queue(r, 0, 0, 'e7e5')).toBeUndefined()
    expect(wake(r, 6000, true)).toBe(true)
    expect(r.game!.moves).toHaveLength(2)
    expect(r.game!.boards[0].last).toBe('e7e5')
  })
  it('resolves a queued king capture against a mating move that ignores check', () => {
    const r = started(3)
    const moves = 'f2f3 e7e5 g2g4 c7c6 b1c3 a7a6 c3d5 a6a5 d5c7'.split(' ')
    for (const [i, m] of moves.entries()) expect(move(r, i % 2, 0, m, i)).toBeUndefined()
    expect(queue(r, 0, 0, 'c7e8', 9, 5000)).toBeUndefined()
    expect(move(r, 1, 0, 'd8h4', 9)).toBeUndefined()
    expect(r.game!.moves.slice(-2).map((m) => m.san)).toEqual(['Qh4', 'Nxe8'])
    expect(r.game!.result).toMatchObject({ winner: 0, board: 0, reason: 'king' })
    expect(move(r, 1, 0, 'h4e1', 11)).toBeTruthy()
  })
  it('never plays past checkmate or carries a premove into a rematch', () => {
    const r = started(2)
    move(r, 0, 0, 'f2f3', 0)
    move(r, 1, 0, 'e7e5', 1)
    move(r, 0, 0, 'g2g4', 2)
    expect(queue(r, 0, 0, 'b1c3', 3, 5000)).toBeUndefined()
    move(r, 1, 0, 'd8h4', 3)
    expect(r.game!.result?.reason).toBe('checkmate')
    expect(r.game!.moves).toHaveLength(4)
    for (const i of [0, 1]) send(r, i, { type: 'rematch', round: 1 }, 6000)
    send(r, 0, { type: 'move', round: 2, board: 0, ply: 0, uci: 'a2a3' }, 9000)
    expect(r.game!.moves).toHaveLength(1)
  })
})

describe('trading occupied seats', () => {
  const request = (r: Room, i: number, seat: 'aw' | 'ab' | 'bb' | 'bw') =>
    send(r, i, { type: 'swap', seat, round: r.round })
  const answer = (r: Room, i: number, id: string, accept: boolean) =>
    send(r, i, { type: 'answerSwap', id, accept })
  it('exchanges both solo boards with a teammate only after that person accepts, keeping host ownership', () => {
    const r = full(3)
    expect(request(r, 1, 'aw')).toBeUndefined()
    const trade = snapshot(r, keys[0], online).swap!
    expect(trade).toMatchObject({ from: 'ab', to: 'aw' })
    expect(snapshot(r, keys[1], online).swap).toEqual(trade)
    for (const i of [2, 4]) expect(snapshot(r, keys[i], online).swap).toBeUndefined()
    expect(r.seats.aw!.key).toBe(keys[0])
    for (const i of [1, 2, 4]) expect(answer(r, i, trade.id, true)).toBeTruthy()
    expect(answer(r, 0, trade.id, true)).toBeUndefined()
    expect(r.host).toBe(keys[0])
    expect(snapshot(r, keys[0], online)).toMatchObject({ host: true, you: 'ab' })
    expect(snapshot(r, keys[1], online).you).toBe('aw')
    expect(answer(r, 0, trade.id, true)).toBeTruthy()
    expect(send(r, 0, { type: 'start' }, 1000)).toBeUndefined()
    expect(move(r, 1, 0, 'e2e4', 0)).toBeUndefined()
    expect(move(r, 2, 1, 'd2d4', 0)).toBeUndefined()
    expect(move(r, 1, 1, 'd7d5', 1)).toBeUndefined()
    expect(move(r, 0, 0, 'c7c5', 1)).toBeUndefined()
    expect(request(r, 1, 'ab')).toBeTruthy()
  })
  it('supports decline, cancellation and stale replies without forcing the next occupant into a swap', () => {
    const r = full()
    expect(request(r, 4, 'aw')).toBeTruthy()
    expect(request(r, 1, 'ab')).toBeTruthy()
    for (const i of [1, 0]) {
      expect(request(r, 0, 'ab')).toBeUndefined()
      const id = snapshot(r, keys[i], online).swap!.id
      expect(answer(r, i, id, false)).toBeUndefined()
      expect(snapshot(r, keys[0], online).swap).toBeUndefined()
    }
    request(r, 1, 'aw')
    const first = snapshot(r, keys[0], online).swap!.id
    expect(send(r, 0, { type: 'remove', seat: 'ab' })).toBeUndefined()
    expect(send(r, 4, { type: 'sit', seat: 'ab' })).toBeUndefined()
    expect(request(r, 4, 'aw')).toBeUndefined()
    expect(answer(r, 0, first, true)).toBeTruthy()
    expect(r.seats.ab!.key).toBe(keys[4])
    expect(send(r, 4, { type: 'leave' })).toBeUndefined()
    expect(snapshot(r, keys[0], online).swap).toBeUndefined()
  })
  it('clears unanswered swaps on disconnect or game start and never lets them outlast a round', () => {
    const r = full(3)
    expect(request(r, 1, 'aw')).toBeUndefined()
    expect(disconnect(r, keys[0])).toBe(true)
    expect(snapshot(r, keys[1], online).swap).toBeUndefined()
    expect(request(r, 1, 'aw')).toBeUndefined()
    const { id } = snapshot(r, keys[0], online).swap!
    send(r, 0, { type: 'start' }, 1000)
    expect(snapshot(r, keys[0], online).swap).toBeUndefined()
    send(r, 0, { type: 'resign', round: 1 })
    send(r, 0, { type: 'lobby', round: 1 })
    expect(answer(r, 0, id, true)).toBeTruthy()
    expect(send(r, 1, { type: 'swap', round: 0, seat: 'aw' })).toBeTruthy()
    expect(r.seats.aw!.key).toBe(keys[0])
  })
  it('allows two separate trades in a full four-player room and supports computer swaps', () => {
    const r = full()
    expect(request(r, 0, 'bw')).toBeUndefined()
    expect(request(r, 3, 'ab')).toBeUndefined()
    for (const i of [1, 2])
      expect(answer(r, i, snapshot(r, keys[i], online).swap!.id, true)).toBeUndefined()
    expect(r.seats.aw!.key).toBe(keys[2])
    expect(r.seats.bb!.key).toBe(keys[1])
    send(r, 0, { type: 'remove', seat: 'aw' })
    send(r, 0, { type: 'bot', seat: 'aw' })
    expect(request(r, 1, 'aw')).toBeUndefined()
    expect(r.seats.aw!.key).toBe(keys[1])
    expect(r.seats.bb!.bot).toBe(true)
  })
})

describe('room-wide chat and live viewers', () => {
  it('counts online spectators separately and keeps both teams private in every snapshot', () => {
    const r = started()
    expect(snapshot(r, keys[4], online).spectators).toBe(1)
    expect(snapshot(r, keys[0], new Set([keys[0], keys[4]])).spectators).toBe(1)
    expect(snapshot(r, keys[0], new Set(keys.slice(0, 4))).spectators).toBe(0)
    for (const i of [0, 1])
      expect(send(r, i, { type: 'chat', round: 1, text: 'Team ' + i })).toBeUndefined()
    expect(send(r, 4, { type: 'chat', round: 1, text: 'spectator' })).toBeTruthy()
    expect(send(r, 4, { type: 'allChat', round: 1, text: ' Nice move! ' })).toBeUndefined()
    expect(send(r, 3, { type: 'allChat', round: 1, text: 'Thanks!' })).toBeUndefined()
    for (const [i, key] of keys.entries()) {
      const view = snapshot(r, key, online)
      expect(view.everyone).toEqual([
        { name: 'Player 4', text: 'Nice move!', at: 5000 },
        { from: 'bb', name: 'Player 3', text: 'Thanks!', at: 5000 },
      ])
      expect(view.messages.map((m) => m.text)).toEqual(
        i === 4 ? [] : [i === 0 || i === 3 ? 'Team 0' : 'Team 1'],
      )
      for (const secret of keys) expect(JSON.stringify(view)).not.toContain(secret)
    }
  })
  it('validates and bounds Everyone on its own, including for the solo player and after the result', () => {
    const r = started(3)
    expect(send(r, 1, { type: 'chat', round: 1, text: 'Sit' })).toBeUndefined()
    for (const text of ['  ', 'x'.repeat(141), '\u0001\u200d'])
      expect(send(r, 4, { type: 'allChat', round: 1, text })).toBeTruthy()
    for (let i = 0; i < 45; i++)
      expect(send(r, 0, { type: 'allChat', round: 1, text: 'message ' + i })).toBeUndefined()
    expect(snapshot(r, keys[2], online).messages[0].text).toBe('Sit')
    expect(snapshot(r, keys[4], online).everyone).toHaveLength(40)
    expect(snapshot(r, keys[4], online).everyone?.[0].text).toBe('message 5')
    expect(send(r, 1, { type: 'resign', round: 1 })).toBeUndefined()
    expect(send(r, 0, { type: 'allChat', round: 1, text: 'gg' })).toBeUndefined()
    expect(send(r, 2, { type: 'chat', round: 1, text: 'again?' })).toBeUndefined()
    for (const i of [0, 1, 2]) expect(send(r, i, { type: 'rematch', round: 1 })).toBeUndefined()
    expect(r.round).toBe(2)
    expect(send(r, 2, { type: 'allChat', round: 1, text: 'old' })).toBeTruthy()
    expect(snapshot(r, keys[2], online).messages).toEqual([])
    expect(snapshot(r, keys[2], online).everyone).toEqual([])
  })
})
