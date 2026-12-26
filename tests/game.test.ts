import { describe, expect, it } from 'vitest'
import { parseFen } from 'chessops/fen'
import { startGame, play, flag, timeLeft, defaults, validOptions } from '../src/game/match'
import type { Game, Options } from '../src/game/match'
import { legalMoves, readPosition } from '../src/game/rules'
import { pickMove } from '../src/game/bot'
import { makeUci } from 'chessops/util'

function setup(overrides: Partial<Options> = {}, fen?: string) {
  const g = startGame({ ...defaults(overrides.players ?? 4), ...overrides }, 1000)
  if (fen) {
    g.boards[0].fen = fen
    g.boards[0].turn = parseFen(fen).unwrap().turn
  }
  return g
}

function line(g: Game, moves: string, board = 0) {
  for (const uci of moves.split(' '))
    expect(play(g, board, uci, 1200 + g.moves.length * 100), uci).toBe(true)
}

function pocket(g: Game, board = 0) {
  return parseFen(g.boards[board].fen).unwrap().pockets!
}

describe('choices', () => {
  it('starts Bughouse with both win conditions, Crazyhouse with only mate', () => {
    for (const players of [3, 4] as const)
      expect(defaults(players)).toMatchObject({ players, capture: true, checkmate: true })
    expect(defaults(2)).toMatchObject({ players: 2, capture: false, checkmate: true })
  })
  it('rejects impossible formats, time controls, and unsupported rule combinations', () => {
    for (const override of [
      { players: 5 },
      { increment: -1 },
      { seconds: 1.5 },
      { seconds: NaN },
      { seconds: 100000 },
      { capture: 'no' },
      { seconds: 0, increment: 2 },
      { players: 2, variant: 'crazyhouse', checkmate: false, capture: false },
      { players: 3, variant: 'crazyhouse' },
      { players: 2, variant: 'other' },
      { players: 2, variant: null },
      { seconds: 0, checkmate: false, capture: false },
    ])
      expect(validOptions({ ...defaults(4), ...override })).toBe(false)
    expect(validOptions({ ...defaults(2, 'bughouse'), capture: false, checkmate: false })).toBe(true)
    expect(validOptions(null)).toBe(false)
    expect(validOptions({ ...defaults(4), checkmate: false, capture: false })).toBe(true)
  })
})

describe('passing and dropping', () => {
  it.each([3, 4] as const)('passes the right color to the other board for %i players', (players) => {
    const g = setup({ players })
    line(g, 'e2e4 d7d5 e4d5')
    expect(pocket(g).size()).toBe(0)
    expect(pocket(g, 1).black.pawn).toBe(1)
    expect(play(g, 1, 'P@e5', 1600)).toBe(false)
    line(g, 'e2e4 P@e5', 1)
    expect(pocket(g, 1).size()).toBe(0)
    expect(g.moves.at(-1)?.san).toBe('@e5')
    line(g, 'd8d5')
    expect(pocket(g, 1).white.pawn).toBe(1)
    line(g, 'P@e3', 1)
    expect(pocket(g, 1).size()).toBe(0)
  })
  it('retains the capture in Crazyhouse and only spends it once', () => {
    const g = startGame(defaults(2), 1000)
    expect(g.boards).toHaveLength(1)
    line(g, 'e2e4 d7d5 e4d5 d8d5')
    expect(pocket(g).white.pawn).toBe(1)
    expect(pocket(g).black.pawn).toBe(1)
    for (const move of ['P@e1', 'P@e8', 'P@d5', 'N@b4', 'K@f3']) expect(play(g, 0, move, 1600)).toBe(false)
    line(g, 'P@e2 P@d7 e2e4')
    expect(pocket(g).size()).toBe(0)
  })
  it('keeps en passant on A despite a transfer from B', () => {
    const g = setup()
    line(g, 'e2e4 a7a6 e4e5 d7d5')
    line(g, 'd2d4 e7e5 d4e5', 1)
    line(g, 'e5d6')
    expect(g.moves.at(-1)?.san).toBe('exd6')
    expect(pocket(g, 1).black.pawn).toBe(1)
    expect(pocket(g).black.pawn).toBe(1)
  })
  it.each(['q', 'r', 'n', 'b'])('marks promotion to %s and passes a pawn after capture', (role) => {
    const g = setup({}, '1r5k/P7/8/8/8/8/8/3K4[] w - - 0 1')
    expect(play(g, 0, 'a7a8', 1111)).toBe(false)
    line(g, 'a7a8' + role)
    expect(g.boards[0].fen).toContain(role.toUpperCase() + '~')
    line(g, 'b8a8')
    expect(pocket(g, 1).white.pawn).toBe(1)
    expect(pocket(g, 1).size()).toBe(1)
  })
  it('admits only legal pocket replies to check when capture is off', () => {
    const g = setup({ capture: false }, 'k3r3/8/8/8/8/8/8/4K3[NP] w - - 0 1')
    expect(play(g, 0, 'N@c4', 1200)).toBe(false)
    line(g, 'N@e4')
    expect(pocket(g).white.knight).toBe(0)
  })
  it('permits mating drops and immediately ends both boards', () => {
    const g = setup({}, '7k/5K2/8/8/8/8/8/8[Q] w - - 0 1')
    line(g, 'Q@g7')
    expect(g.result).toMatchObject({ winner: 0, board: 0, reason: 'checkmate' })
    expect(play(g, 1, 'a2a4', 2000)).toBe(false)
  })
})

describe('king safety', () => {
  const mate = 'f2f3 e7e5 g2g4 d8h4'
  // Nc7 attacks e8. Black can play Qh4 only by leaving their king en prise.
  const knightCheck = 'f2f3 e7e5 g2g4 c7c6 b1c3 a7a6 c3d5 a6a5 d5c7'
  it.each([0, 1])('keeps the king capture available against a mating reply on board %i', (board) => {
    const g = setup()
    line(g, knightCheck, board)
    expect(readPosition(g.boards[board].fen).isCheck()).toBe(true)
    line(g, 'd8h4', board)
    expect(readPosition(g.boards[board].fen).isCheckmate()).toBe(true)
    expect(g.result).toBeUndefined()
    expect(g.moves.at(-1)?.san).toBe('Qh4')
    line(g, 'e2e4', 1 - board)
    line(g, 'c7e8', board)
    expect(g.result).toMatchObject({ winner: board, board, reason: 'king' })
    expect(pocket(g, 1 - board).size()).toBe(0)
    expect(play(g, board, 'h4e1', 3000)).toBe(false)
  })
  it('lets the opponent take the king if the original attacker plays something else', () => {
    const g = setup({ players: 3 })
    line(g, knightCheck + ' d8h4 a2a3')
    expect(g.result).toBeUndefined()
    line(g, 'h4e1')
    expect(g.result).toMatchObject({ winner: 1, reason: 'king' })
  })
  it('applies the same exception to a mating pocket drop and to either color', () => {
    const g = setup({}, 'r1bqkbnr/ppppp2p/5p2/6p1/8/8/2n5/4K3[Q] w - - 0 1')
    expect(readPosition(g.boards[0].fen).isCheck()).toBe(true)
    line(g, 'Q@h5')
    expect(readPosition(g.boards[0].fen).isCheckmate()).toBe(true)
    expect(g.result).toBeUndefined()
    expect(g.moves[0].san).toBe('Q@h5')
    line(g, 'c2e1')
    expect(g.result).toMatchObject({ winner: 1, reason: 'king' })
  })
  it('ends immediately if the mating move also removes the check', () => {
    const g = setup({}, '3q3k/8/8/8/6PR/5P2/PPPPP2P/RNBQKBN1[] b KQ - 0 1')
    expect(readPosition(g.boards[0].fen).isCheck()).toBe(true)
    line(g, 'd8h4')
    expect(g.result).toMatchObject({ winner: 1, reason: 'checkmate' })
    expect(g.moves[0].san).toBe('Qxh4#')
  })
  it('requires an existing attack, not one first exposed by the mating move', () => {
    const g = setup({}, 'R2qk3/8/8/8/6P1/5P2/PPPPP2P/1NBQKBNR[] b K - 0 1')
    expect(readPosition(g.boards[0].fen).isCheck()).toBe(false)
    line(g, 'd8h4')
    expect(g.result).toMatchObject({ winner: 1, reason: 'checkmate' })
  })
  it('requires an answer to the knight check under standard Crazyhouse rules', () => {
    const g = setup({ players: 2 })
    line(g, knightCheck)
    expect(play(g, 0, 'd8h4', 2200)).toBe(false)
    expect(g.result).toBeUndefined()
    const custom = setup({ players: 2, capture: true })
    line(custom, knightCheck + ' d8h4 c7e8')
    expect(custom.result).toMatchObject({ winner: 0, reason: 'king' })
  })
  it('computers avoid a false mate and take an exposed king when offered', () => {
    const g = setup()
    line(g, knightCheck)
    expect(pickMove(g.boards[0].fen, g.options)).not.toBe('d8h4')
    line(g, 'd8h4')
    expect(pickMove(g.boards[0].fen, g.options)).toBe('c7e8')
  })
  it.each([true, false])('stops exactly at mate with capture=%s', (capture) => {
    const g = setup({ capture })
    line(g, mate)
    expect(g.result).toMatchObject({ winner: 1, reason: 'checkmate' })
    expect(g.moves.at(-1)?.san).toBe('Qh4#')
  })
  it('counts a piece that arrived before the mating move as a legal defense', () => {
    const g = setup()
    line(g, 'f2f3 e7e5 g2g4')
    line(g, 'e2e4 d7d5 e4d5 d8d5', 1)
    line(g, 'd8h4')
    expect(g.result).toBeUndefined()
    line(g, 'P@g3')
  })
  it('suppresses nonterminal checks, allows ignored checks and wins on king capture', () => {
    const g = setup()
    line(g, 'e2e4 d7d5 f1b5')
    expect(g.moves.at(-1)?.san).toBe('Bb5')
    line(g, 'a7a6 b5e8')
    expect(g.result).toMatchObject({ winner: 0, reason: 'king' })
    expect(pocket(g, 1).size()).toBe(0)
    expect(pocket(g).size()).toBe(0)
  })
  it('does not end on mate with only king capture enabled', () => {
    const g = setup({ checkmate: false })
    line(g, mate)
    expect(g.result).toBeUndefined()
    expect(g.moves.at(-1)?.san).toBe('Qh4')
    line(g, 'a2a3 h4e1')
    expect(g.result?.reason).toBe('king')
  })
  it('waits for material on a checked board with both switches off', () => {
    const g = setup({ checkmate: false, capture: false })
    line(g, mate)
    expect(g.result).toBeUndefined()
    expect(play(g, 0, 'a2a3', 1550)).toBe(false)
    line(g, 'e2e4 d7d5 e4d5 d8d5', 1)
    line(g, 'P@g3')
  })
  it('enforces check with capture disabled', () => {
    const g = setup({ capture: false })
    line(g, 'e2e4 d7d5 f1b5')
    expect(g.moves.at(-1)?.san).toBe('Bb5+')
    expect(play(g, 0, 'a7a6', 1500)).toBe(false)
    line(g, 'c7c6')
  })
  it('permits walking into danger only with capture on', () => {
    const fen = 'k3r3/8/8/8/8/8/8/3K4[] w - - 0 1'
    for (const capture of [true, false])
      expect(play(setup({ capture }, fen), 0, 'd1e1', 1200)).toBe(capture)
  })
  it('castles through clear safe squares only, even under capture rules', () => {
    const g = setup({}, '4kr2/8/8/8/8/8/8/R3K2R[] w KQ - 0 1')
    expect(play(g, 0, 'e1g1', 1100)).toBe(false)
    line(g, 'e1c1')
    expect(g.boards[0].fen).toContain('2KR3R')
    expect(g.moves[0].san).toBe('O-O-O')
  })
  it('separates a stalemate from a checkmate', () => {
    const g = setup({ players: 2, capture: false }, 'k7/8/2K5/1Q6/8/8/8/8[] w - - 0 1')
    line(g, 'b5b6')
    expect(g.result).toMatchObject({ winner: null, reason: 'stalemate' })
  })
  it('does not allow pawn drops on vacant back rank or drops onto occupied squares', () => {
    const pos = readPosition('4k3/8/8/8/8/8/8/4K3[PN] w - - 0 1')
    const uci = legalMoves(pos, true).map(makeUci)
    expect(uci).toContain('N@a1')
    for (const move of ['P@a1', 'P@a8', 'N@e1', 'N@e8', 'B@f5']) expect(uci).not.toContain(move)
    expect(uci.filter((m) => m.startsWith('P@'))).toHaveLength(48)
  })
})

describe('independent clocks', () => {
  it('uses increment, honors a simultaneous turn, freezes all clocks on resignation or flag', () => {
    const g = setup({ seconds: 60, increment: 2 })
    expect(play(g, 0, 'e2e4', 2500)).toBe(true)
    expect(timeLeft(g, 0, 'white', 4100)).toBe(60500)
    expect(timeLeft(g, 0, 'black', 4100)).toBe(58400)
    expect(timeLeft(g, 1, 'white', 4100)).toBe(56900)
    expect(play(g, 0, 'a7a6', 61000)).toBe(false)
    expect(g.result).toMatchObject({ winner: 0, reason: 'flag', board: 1, at: 61000 })
    expect(timeLeft(g, 0, 'black', 75000)).toBe(1500)
  })
  it('resolves a simultaneous opposite-team flag as a draw', () => {
    const g = setup({ seconds: 60 })
    flag(g, 90000)
    expect(g.result).toMatchObject({ reason: 'flag', winner: null, at: 61000 })
  })
  it('awards both flags on the same team to the other team', () => {
    const g = setup({ seconds: 60 })
    play(g, 1, 'a2a3', 1000)
    flag(g, 90000)
    expect(g.result?.winner).toBe(1)
  })
  it('does not run clocks in unlimited games', () => {
    const g = setup({ seconds: 0 })
    flag(g, 999999999)
    expect(g.result).toBeUndefined()
    expect(play(g, 0, 'e2e4', 999999999)).toBe(true)
  })
  it('rejects moves before the start and illegality without applying increment', () => {
    const g = setup({ increment: 3 })
    expect(play(g, 0, 'e2e4', 900)).toBe(false)
    for (const s of ['e2e5', 'e1e2', 'e1a1', 'B@a3', 'e2e4k', 'a2a3n', 'a4', 'e7e6', 'b2b4q'])
      expect(play(g, 0, s, 1200)).toBe(false)
    expect(g.moves).toHaveLength(0)
    expect(g.boards[0].since).toBe(1000)
  })
})

it('draws at the third matching Crazyhouse position, never on its first return', () => {
  const g = startGame(defaults(2), 1000)
  const round = 'g1f3 g8f6 f3g1 f6g8'
  line(g, round)
  expect(g.result).toBeUndefined()
  line(g, round)
  expect(g.result).toMatchObject({ reason: 'repetition', winner: null })
})

it('conserves all 64 pieces across alternating captures and drops in a long Bughouse game', () => {
  const g = setup({ capture: false, seconds: 0 })
  let seed = 2026
  let drops = 0
  for (let i = 0; i < 400 && !g.result; i++) {
    const board = i % 2
    const moves = legalMoves(readPosition(g.boards[board].fen), false)
    seed = (seed * 16807) % 2147483647
    const uci = makeUci(moves[seed % moves.length])
    if (uci.includes('@')) drops++
    expect(play(g, board, uci, 1200 + i)).toBe(true)
    const total = g.boards.reduce((n, b) => {
      const p = readPosition(b.fen)
      return n + p.board.occupied.size() + p.pockets!.size()
    }, 0)
    expect(total).toBe(64)
  }
  expect(drops).toBeGreaterThan(5)
})

it('allows bishops and pawns on every empty square of ranks two and seven for both colors', () => {
  for (const color of ['w', 'b'])
    for (const capture of [false, true])
      for (const role of ['B', 'P'])
        for (const rank of ['2', '7'])
          for (const file of 'abcdefgh') {
            const g = setup({ capture, players: 4 }, '4k3/8/8/8/8/8/8/4K3[BPbp] ' + color + ' - - 0 1')
            expect(play(g, 0, role + '@' + file + rank, 1200), role + '@' + file + rank + ' ' + color).toBe(
              true,
            )
            expect(pocket(g).size()).toBe(3)
          }
})
