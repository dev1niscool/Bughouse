import { it, expect } from 'vitest'
import { defaults, play, startGame } from '../src/game/match'
import { analyzeFrom, tryMove, startingStep } from '../src/analysis'
import { readPosition } from '../src/game/rules'
import { replay } from '../src/user'

it('keeps the original move list, pockets and clocks intact while exploring a different continuation', () => {
  const game = startGame({ ...defaults(4), increment: 3 }, 100)
  for (const [i, [board, uci]] of (
    [
      [0, 'e2e4'],
      [1, 'e2e4'],
      [0, 'd7d5'],
      [0, 'e4d5'],
      [1, 'P@e2'],
    ] as const
  ).entries())
    expect(play(game, board, uci, 200 + i * 50)).toBe(true)
  game.result = { reason: 'resign', winner: 1, at: 600, board: 1 }
  const original = structuredClone(game)
  const base = analyzeFrom(game, 4)
  expect(readPosition(base.boards[1].fen).pockets!.black.pawn).toBe(1)
  expect(tryMove(base, 1, 'P@e1')).toBeUndefined()
  const variation = tryMove(base, 1, 'P@d4')!
  expect(variation.boards[1].last).toBe('P@d4')
  expect(readPosition(variation.boards[1].fen).pockets!.black.pawn).toBe(0)
  const early = replay(variation, 3)
  expect(readPosition(early.boards[1].fen).pockets!.black.pawn).toBe(0)
  expect(tryMove(analyzeFrom(game, 5), 0, 'd8d5')!.moves.length).toBe(6)
  expect(game).toEqual(original)
})
it('reopens the deciding board position before checkmate but can still display the mating move', () => {
  const game = startGame(defaults(2), 10)
  for (const m of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) play(game, 0, m, 20)
  expect(startingStep(game, 4)).toBe(3)
  expect(startingStep(game, 1)).toBe(1)
  expect(analyzeFrom(game, 4).result?.reason).toBe('checkmate')
  const copy = tryMove(analyzeFrom(game, 3), 0, 'b8c6')!
  expect(copy.moves.at(-1)!.san).toBe('Nc6')
  expect(game.moves.at(-1)!.san).toBe('Qh4#')
})
