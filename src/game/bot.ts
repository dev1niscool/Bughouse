import type { Role } from 'chessops/types'
import { isDrop } from 'chessops/types'
import { makeUci, squareFile, squareRank } from 'chessops/util'
import type { Options } from './match'
import { capturedRole, isWinningMate, legalMoves, readPosition } from './rules'

const value: Record<Role, number> = {
  pawn: 100,
  knight: 335,
  bishop: 325,
  rook: 500,
  queen: 900,
  king: 100000,
}

// Lightweight one-ply practice opponent. It uses the same legal move list
// as a human, including pocket blocks, pins and king-capture opportunities.
export function pickMove(fen: string, options: Options) {
  const pos = readPosition(fen)
  const us = pos.turn
  const moverWasChecked = pos.isCheck()
  const moves = legalMoves(pos, options.capture)
  let best: string | undefined
  let high = -Infinity
  for (const move of moves) {
    const take = capturedRole(pos, move)
    if (take === 'king') return makeUci(move)
    const next = pos.clone()
    next.play(move)
    if (isWinningMate(next, options, moverWasChecked)) return makeUci(move)
    const to = move.to
    const target = next.board.get(to)!
    const attacked = next.kingAttackers(to, next.turn, next.board.occupied).nonEmpty()
    const defended = next.kingAttackers(to, us, next.board.occupied).nonEmpty()
    const ownKing = next.board.kingOf(us)!
    const danger = next.kingAttackers(ownKing, next.turn, next.board.occupied).nonEmpty()
    const central = 7 - Math.abs(squareFile(to) - 3.5) - Math.abs(squareRank(to) - 3.5)
    let score = central * 7 + Math.random() * 32
    if (take) score += value[take] * 1.25
    if (danger) score -= 50000
    if (attacked) score -= value[target.role] * (defended ? 0.65 : 1)
    if (isDrop(move)) score += 16
    else if (move.promotion) score += value[move.promotion] - 100
    else if (target.role === 'king') score += Math.abs(move.from - to) === 2 ? 70 : -45
    else if (['knight', 'bishop'].includes(target.role) && [0, 7].includes(squareRank(move.from)))
      score += 19
    if (next.isCheck()) score += 55
    if (score > high) {
      best = makeUci(move)
      high = score
    }
  }
  return best
}
