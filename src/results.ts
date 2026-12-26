import type { View } from './game/room'
import { team } from './game/room'
import { variantOf, type Result } from './game/match'

export const reasons: Record<Result['reason'], string> = {
  flag: 'time',
  king: 'king capture',
  checkmate: 'checkmate',
  resign: 'resignation',
  stalemate: 'stalemate',
  agreement: 'agreement',
  repetition: 'repetition',
  limit: 'move limit',
}
export function outcome(v: View) {
  const result = v.game?.result
  if (!result || result.winner === null) return 'Draw'
  if (v.you) return team(v.you) === result.winner ? 'You won' : 'You lost'
  if (v.options.players === 3) return result.winner === 0 ? 'Solo player won' : 'Partners won'
  return (
    (variantOf(v.options) === 'crazyhouse'
      ? result.winner === 0
        ? 'White'
        : 'Black'
      : 'Team ' + (result.winner + 1)) + ' won'
  )
}
