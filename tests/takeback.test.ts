import { describe, it, expect } from 'vitest'
import { defaults, play, startGame, timeLeft, type Options } from '../src/game/match'
import { act, createRoom, disconnect, seatsFor, snapshot, type Command, type Room } from '../src/game/room'
import { readPosition, initialFen } from '../src/game/rules'
import { replay } from '../src/user'
import { rewindBoard } from '../src/game/rewind'

const people = ['One', 'Two', 'Three', 'Four', 'Visitor'].map((name) => ({ key: 'key' + name, name }))
const online = new Set(people.map((p) => p.key))
const send = (r: Room, i: number, c: Command, now = 5000) => act(r, people[i], c, online, now)
const view = (r: Room, i: number) => snapshot(r, people[i].key, online)
function ready(o = defaults(4), bots = false) {
  const room = createRoom(o, people[0], 100)
  if (bots) send(room, 0, { type: 'fill' }, 300)
  else
    for (const [i, seat] of seatsFor(o.players).entries())
      if (i) expect(send(room, i, { type: 'sit', seat }, 300)).toBeUndefined()
  expect(send(room, 0, { type: 'start' }, 800)).toBeUndefined()
  return room
}
function turn(r: Room, i: number, uci: string, board = 0, now = 5000) {
  const { ply, generation } = r.game!.boards[board]
  expect(
    send(r, i, { type: 'move', board, uci, ply, generation, round: r.round }, now),
    uci,
  ).toBeUndefined()
}
function ask(r: Room, i: number, board = 0, now = 5000) {
  const { ply, generation } = r.game!.boards[board]
  return send(r, i, { type: 'takeback', board, ply, generation, round: r.round }, now)
}
function answer(r: Room, i: number, board = 0, accept = true, now = 5500) {
  const id = r.takebacks!.find((t) => t.board === board)!.id
  return send(r, i, { type: 'answerTakeback', round: r.round, id, accept }, now)
}

describe('takeback consent', () => {
  it('only allows the opponent at that board to agree, and only to the requested move', () => {
    const r = ready()
    expect(ask(r, 0)).toBeTruthy()
    turn(r, 0, 'e2e4')
    for (const i of [1, 2, 3, 4]) expect(ask(r, i)).toBeTruthy()
    expect(ask(r, 0)).toBeUndefined()
    const offer = view(r, 1).takebacks![0]
    expect(offer).toMatchObject({ board: 0, from: 'aw', to: 'ab', plies: 1 })
    for (const i of [2, 3, 4]) expect(JSON.stringify(view(r, i))).not.toContain(offer.id)
    for (const i of [0, 2, 3, 4]) expect(answer(r, i)).toBeTruthy()
    expect(r.game!.boards[0].ply).toBe(1)
    expect(answer(r, 1)).toBeUndefined()
    expect(r.game!.boards[0]).toMatchObject({ ply: 0, turn: 'white', fen: initialFen, generation: 1 })
    expect(r.game!.moves).toHaveLength(0)
    expect(send(r, 1, { type: 'answerTakeback', round: 1, id: offer.id, accept: true })).toBeTruthy()
    expect(send(r, 0, { type: 'move', board: 0, ply: 0, round: 1, uci: 'e2e4' })).toBeTruthy()
    turn(r, 0, 'd2d4', 0, 6000)
  })
  it('cancels, declines and expires on same-board moves, disconnects or a finished round', () => {
    const r = ready(defaults(2))
    turn(r, 0, 'e2e4')
    expect(ask(r, 0)).toBeUndefined()
    const old = r.takebacks![0].id
    expect(answer(r, 0, 0, false)).toBeUndefined()
    expect(ask(r, 0)).toBeUndefined()
    expect(send(r, 1, { type: 'answerTakeback', round: 1, id: old, accept: true })).toBeTruthy()
    expect(answer(r, 1, 0, false)).toBeUndefined()
    expect(r.game!.moves).toHaveLength(1)
    expect(ask(r, 0)).toBeUndefined()
    turn(r, 1, 'd7d5')
    expect(view(r, 1).takebacks).toHaveLength(0)
    expect(ask(r, 1)).toBeUndefined()
    expect(disconnect(r, people[0].key)).toBe(true)
    expect(view(r, 1).takebacks).toHaveLength(0)
    expect(ask(r, 0)).toBeUndefined()
    expect(send(r, 0, { type: 'resign', round: 1 })).toBeUndefined()
    expect(view(r, 1).takebacks).toHaveLength(0)
    expect(ask(r, 0)).toBeTruthy()
  })
  it('handles two independent requests in a solo game and preserves the other clock and moves', () => {
    const r = ready(defaults(3))
    turn(r, 0, 'd2d4', 0, 3300)
    turn(r, 2, 'e2e4', 1, 3600)
    turn(r, 1, 'g8f6', 0, 3900)
    turn(r, 0, 'e7e5', 1, 4100)
    expect(ask(r, 0, 0)).toBeUndefined()
    expect(ask(r, 0, 1)).toBeUndefined()
    expect(view(r, 0).takebacks!.map((x) => x.plies)).toEqual([2, 1])
    expect(view(r, 1).takebacks).toHaveLength(1)
    expect(view(r, 2).takebacks).toHaveLength(1)
    const b = structuredClone(r.game!.boards[1])
    expect(answer(r, 2, 0)).toBeTruthy()
    expect(answer(r, 1, 0)).toBeUndefined()
    expect(r.game!.boards[1]).toEqual(b)
    expect(r.game!.moves.map((m) => m.uci)).toEqual(['e2e4', 'e7e5'])
    expect(answer(r, 2, 1)).toBeUndefined()
    expect(r.game!.moves.map((m) => m.uci)).toEqual(['e2e4'])
    expect(r.game!.boards[1].turn).toBe('black')
  })
  it('cancels only the stale queued reply and rejects packets from an earlier version of the board', () => {
    const r = ready(defaults(2, 'bughouse'))
    turn(r, 0, 'e2e4')
    for (const board of [0, 1])
      expect(
        send(r, 0, { type: 'premove', board, uci: board ? 'e7e5' : 'g1f3', round: 1, ply: board ? 0 : 1 }),
      ).toBeUndefined()
    expect(ask(r, 0)).toBeUndefined()
    expect(answer(r, 1)).toBeUndefined()
    expect(r.premoves?.[0]).toBeUndefined()
    expect(r.premoves?.[1]?.uci).toBe('e7e5')
    turn(r, 0, 'd2d4', 0, 5600)
    expect(send(r, 0, { type: 'premove', board: 0, ply: 1, round: 1, uci: 'g1f3' }, 5700)).toBeTruthy()
    turn(r, 1, 'd2d4', 1, 5800)
    expect(r.game!.boards[1].ply).toBe(2)
  })
})

describe('rewinding transfers and clocks', () => {
  function captured() {
    const r = ready()
    turn(r, 0, 'e2e4', 0, 3300)
    turn(r, 1, 'd7d5', 0, 3500)
    turn(r, 0, 'e4d5', 0, 3800)
    return r
  }
  it('returns a captured piece from the partner pocket without undoing a move or time there', () => {
    const r = captured()
    expect(ask(r, 0)).toBeUndefined()
    turn(r, 2, 'd2d4', 1, 5200)
    expect(answer(r, 1)).toBeUndefined()
    expect(r.game!.boards[0]).toMatchObject({ turn: 'white', ply: 2, last: 'd7d5', since: 5500 })
    const b = r.game!.boards[1]
    expect(b).toMatchObject({ turn: 'black', ply: 1, last: 'd2d4', since: 5200 })
    expect(readPosition(b.fen).pockets!.black.pawn).toBe(0)
    expect(r.game!.moves.map((m) => m.uci)).toEqual(['e2e4', 'd7d5', 'd2d4'])
  })
  it('checks the partner’s premove against the pocket without the requested capture', () => {
    const r = captured()
    expect(ask(r, 0)).toBeUndefined()
    expect(view(r, 1).takebacks![0]).not.toHaveProperty('otherFen')
    expect(send(r, 3, { type: 'premove', board: 1, ply: 0, round: 1, uci: 'P@d2' })).toBeUndefined()
    turn(r, 2, 'd2d4', 1, 5200)
    expect(r.game!.boards[1].ply).toBe(2)
    expect(r.game!.moves.at(-1)!.uci).toBe('P@d2')
    expect(view(r, 1).takebacks).toHaveLength(0)
  })
  it('keeps other captures and their transfers while an earlier capture is being reconsidered', () => {
    const r = captured()
    expect(ask(r, 0)).toBeUndefined()
    turn(r, 2, 'e2e4', 1, 5100)
    turn(r, 3, 'd7d5', 1, 5200)
    turn(r, 2, 'e4d5', 1, 5300)
    turn(r, 3, 'd8d5', 1, 5400)
    expect(view(r, 1).takebacks).toHaveLength(1)
    expect(answer(r, 1)).toBeUndefined()
    expect(r.game!.boards[1].ply).toBe(4)
    const [a, b] = r.game!.boards.map((s) => readPosition(s.fen).pockets!)
    expect(a.white.pawn).toBe(1)
    expect(a.black.pawn).toBe(1)
    expect(b.black.pawn).toBe(0)
  })
  it('restores castling rights, en passant, and the pawn before a promotion', () => {
    for (const [line, last] of [
      ['e2e4 e7e5 g1f3 g8f6 f1c4 f8c5', 'e1g1'],
      ['e2e4 a7a6 e4e5 d7d5', 'e5d6'],
      ['a2a4 h7h5 a4a5 h5h4 a5a6 h4h3 a6b7 h3g2', 'b7a8n'],
    ]) {
      const r = ready()
      for (const [n, uci] of line.split(' ').entries()) turn(r, n % 2, uci)
      const before = r.game!.boards.map((b) => b.fen)
      turn(r, 0, last)
      expect(ask(r, 0)).toBeUndefined()
      expect(answer(r, 1)).toBeUndefined()
      expect(r.game!.boards.map((b) => b.fen)).toEqual(before)
      turn(r, 0, last, 0, 6000)
    }
  })
  it('will not remove an already dropped piece, including when the drop happened during the request', () => {
    const r = captured()
    expect(ask(r, 0)).toBeUndefined()
    const id = r.takebacks![0].id
    turn(r, 2, 'd2d4', 1, 5200)
    turn(r, 3, 'P@d2', 1, 5350)
    const prev = structuredClone(r.game)
    expect(send(r, 1, { type: 'answerTakeback', id, round: 1, accept: true }, 5400)).toBeTruthy()
    expect(ask(r, 0, 0, 5600)).toMatch(/other board/i)
    expect(r.game).toEqual(prev)
    expect(ask(r, 3, 1, 5700)).toBeUndefined()
    expect(answer(r, 2, 1, true, 5800)).toBeUndefined()
    expect(readPosition(r.game!.boards[1].fen).pockets!.black.pawn).toBe(1)
    expect(ask(r, 0, 0, 5900)).toBeUndefined()
    expect(answer(r, 1, 0, true, 6000)).toBeUndefined()
    expect(readPosition(r.game!.boards[1].fen).pockets!.black.pawn).toBe(0)
  })
  it('removes a now impossible queued partner drop, and restores Crazyhouse pocket counts and repetition data', () => {
    const r = captured()
    expect(send(r, 3, { type: 'premove', board: 1, uci: 'P@e5', round: 1, ply: 0 })).toBeUndefined()
    expect(ask(r, 0)).toBeUndefined()
    expect(answer(r, 1)).toBeUndefined()
    expect(r.premoves?.[1]).toBeUndefined()
    const one = ready(defaults(2))
    turn(one, 0, 'e2e4')
    turn(one, 1, 'd7d5')
    const before = structuredClone(one.game)
    turn(one, 0, 'e4d5')
    turn(one, 1, 'd8d5')
    expect(ask(one, 0)).toBeUndefined()
    expect(answer(one, 1)).toBeUndefined()
    expect(one.game!.boards[0].fen).toBe(before!.boards[0].fen)
    expect(one.game!.repetitions).toEqual(before!.repetitions)
  })
  it('prevents flags being reset by a late acceptance, and allows computers to accept an earlier request', () => {
    const r = ready({ ...defaults(2), seconds: 15 })
    turn(r, 0, 'e2e4')
    expect(ask(r, 0)).toBeUndefined()
    answer(r, 1, 0, true, 20000)
    expect(r.game!.result).toMatchObject({ reason: 'flag', winner: 0 })
    expect(r.game!.moves).toHaveLength(1)
    const cpu = ready(defaults(2), true)
    turn(cpu, 0, 'e2e4')
    expect(ask(cpu, 0)).toBeUndefined()
    expect(cpu.game!.boards[0].ply).toBe(0)
  })
  it('reconstructs both clocks after repeated corrections, including a long gap on one board', () => {
    const options: Options = { ...defaults(4), seconds: 15, increment: 2 }
    const g = startGame(options, 0)
    for (const [b, m, t] of [
      [1, 'd2d4', 10000],
      [0, 'e2e4', 14000],
      [1, 'e7e5', 20000],
    ] as const)
      expect(play(g, b, m, t)).toBe(true)
    const back = rewindBoard(g, 0, 1, 22500)!
    expect(back.boards[0].remaining).toEqual({ white: 15000, black: 15000 })
    expect(back.boards[0].since).toBe(22500)
    expect(back.boards[1]).toEqual(g.boards[1])
    expect(play(back, 1, 'd4e5', 23500)).toBe(true)
    expect(play(back, 0, 'b2b4', 24500)).toBe(true)
    const redone = rewindBoard(back, 1, 1, 25000)!
    expect(redone.boards[0].remaining.white).toBe(15000)
    expect(redone.boards[0].since).toBe(24500)
    expect(redone.boards[1].remaining).toEqual({ white: 7000, black: 7000 })
    expect(play(redone, 1, 'g1f3', 27000)).toBe(true)
    expect(play(redone, 0, 'd7d6', 29000)).toBe(true)
    const review = replay(redone, 4)
    expect(review.moves.map((m) => m.uci)).toEqual(['d2d4', 'e7e5', 'b2b4', 'g1f3'])
    expect(timeLeft(review, 0, 'black', 27000)).toBe(12500)
    expect(review.boards[1].remaining.white).toBe(7000)
    expect(review.boards[1].since).toBe(27000)
    expect(review.result).toBeUndefined()
  })
})
