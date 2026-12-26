import { play, type Game } from './game/match'
import { replay } from './user'

export interface Analysis {
  entry: number
  variation?: { from: number; game: Game }
}

export function startingStep(game: Game, current: number) {
  const terminal = game.result && ['king', 'checkmate', 'stalemate'].includes(game.result.reason)
  return terminal && current === game.moves.length ? Math.max(0, current - 1) : current
}

export function analyzeFrom(game: Game, current: number) {
  const position = replay(game, current)
  // A resignation or flag ends the match without ending the position.
  if (position.result && !['king', 'checkmate', 'stalemate'].includes(position.result.reason))
    return { ...position, result: undefined }
  return position
}

export function tryMove(position: Game, board: number, uci: string) {
  // A line lives only in this tab. Play it with both clocks stopped,
  // using the same move validation and pocket transfers as a real game.
  const next = structuredClone(position)
  next.options = { ...next.options, seconds: 0, increment: 0 }
  next.started = 0
  for (const b of next.boards) b.since = 0
  if (play(next, board, uci, 0)) return next
}
