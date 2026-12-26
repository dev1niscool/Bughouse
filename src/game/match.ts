import type { Color } from 'chessops/types'
import { applyMove, initialFen } from './rules'

export type Players = 2 | 3 | 4
export type Team = 0 | 1
export type Variant = 'bughouse' | 'crazyhouse'
export interface Options {
  // Rooms and browser history from the first release inferred this from player count.
  variant?: Variant
  players: Players
  seconds: number
  increment: number
  capture: boolean
  checkmate: boolean
}

export function variantOf(o: Pick<Options, 'variant' | 'players'>): Variant {
  return o.variant ?? (o.players === 2 ? 'crazyhouse' : 'bughouse')
}
export function defaults(players: Players, variant: Variant = variantOf({ players })): Options {
  return { players, variant, seconds: 180, increment: 0, capture: variant === 'bughouse', checkmate: true }
}

export function validOptions(value: unknown): value is Options {
  if (!value || typeof value !== 'object') return false
  const v = value as Options
  return (
    [2, 3, 4].includes(v.players) &&
    (v.variant === undefined ||
      v.variant === 'bughouse' ||
      (v.variant === 'crazyhouse' && v.players === 2)) &&
    Number.isInteger(v.seconds) &&
    (v.seconds === 0 || (v.seconds >= 15 && v.seconds <= 3600)) &&
    Number.isInteger(v.increment) &&
    v.increment >= 0 &&
    v.increment <= 60 &&
    (v.seconds > 0 || v.increment === 0) &&
    typeof v.capture === 'boolean' &&
    typeof v.checkmate === 'boolean' &&
    (v.checkmate || v.capture || (variantOf(v) === 'bughouse' && v.seconds > 0))
  )
}

export interface BoardState {
  fen: string
  turn: Color
  ply: number
  since: number
  remaining: Record<Color, number>
  last?: string
  // Reject stale commands even if a takeback returns to the same ply.
  generation?: number
  restarts?: Record<number, number>
}
export interface RecordMove {
  board: number
  uci: string
  san: string
  ms: number
}
export interface Result {
  winner: Team | null
  reason: 'checkmate' | 'king' | 'flag' | 'resign' | 'stalemate' | 'agreement' | 'repetition' | 'limit'
  board: number
  at: number
}
export interface Game {
  options: Options
  started: number
  boards: BoardState[]
  moves: RecordMove[]
  repetitions?: Record<string, number>
  result?: Result
}

export function teamOf(board: number, color: Color): Team {
  return (board === 0) === (color === 'white') ? 0 : 1
}

export function startGame(options: Options, now: number): Game {
  const ms = options.seconds * 1000
  const boards: BoardState[] = Array.from({ length: variantOf(options) === 'crazyhouse' ? 1 : 2 }, () => ({
    fen: initialFen,
    turn: 'white',
    ply: 0,
    since: now,
    remaining: { white: ms, black: ms },
  }))
  const repetitions =
    variantOf(options) === 'crazyhouse' ? { [initialFen.split(' ').slice(0, 4).join(' ')]: 1 } : undefined
  return { options, started: now, boards, moves: [], repetitions }
}

export function timeLeft(game: Game, index: number, color: Color, now: number) {
  const b = game.boards[index]
  const elapsed = b.turn === color ? Math.max(0, (game.result?.at ?? now) - b.since) : 0
  return Math.max(0, b.remaining[color] - elapsed)
}

function deadlines(game: Game) {
  if (game.result || !game.options.seconds) return []
  return game.boards
    .map((b, board) => ({ board, team: teamOf(board, b.turn), at: b.since + b.remaining[b.turn] }))
    .sort((a, b) => a.at - b.at)
}

export function nextFlag(game: Game): number | undefined {
  return deadlines(game)[0]?.at
}

// Settle the first deadline, even if a sleeping client (or a delayed alarm)
// reports after more than one flag has fallen.
export function flag(game: Game, now: number) {
  const [first, second] = deadlines(game)
  if (!first || first.at > now) return false
  const draw = second && first.at === second.at && first.team !== second.team
  game.result = {
    winner: draw ? null : first.team === 0 ? 1 : 0,
    reason: 'flag',
    board: first.board,
    at: first.at,
  }
  return true
}

export function play(game: Game, index: number, uci: string, now: number) {
  if (game.result || now < game.started || flag(game, now)) return false
  const b = game.boards[index]
  if (!Number.isInteger(index) || !b || now < b.since || typeof uci !== 'string' || uci.length > 5)
    return false
  const other = game.boards[1 - index]
  const next = applyMove(b.fen, uci, game.options, other?.fen)
  if (!next) return false
  const team = teamOf(index, b.turn)
  const ms = timeLeft(game, index, b.turn, now) + game.options.increment * 1000
  b.remaining[b.turn] = ms
  b.since = now
  b.fen = next.fen
  b.turn = next.turn
  b.ply++
  b.last = uci
  if (other && next.partnerFen) other.fen = next.partnerFen
  game.moves.push({ board: index, uci, san: next.san, ms })
  if (next.king || next.mate)
    game.result = { winner: team, reason: next.king ? 'king' : 'checkmate', board: index, at: now }
  else if (next.stalemate) game.result = { winner: null, reason: 'stalemate', board: index, at: now }
  else if (next.key && game.repetitions) {
    const n = (game.repetitions[next.key] ?? 0) + 1
    game.repetitions[next.key] = n
    if (n >= 3) game.result = { winner: null, reason: 'repetition', board: index, at: now }
  }
  return true
}
