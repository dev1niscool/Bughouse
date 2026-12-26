import { isDrop, type Color } from 'chessops/types'
import { opposite, parseUci, squareRank } from 'chessops/util'
import { rewindBoard } from './rewind'
import { pickMove } from './bot'
import { applyMove, legalMoves, readPosition } from './rules'
import {
  flag,
  nextFlag,
  play,
  startGame,
  validOptions,
  variantOf,
  type Game,
  type Options,
  type Players,
  type Team,
} from './match'

export type Seat = 'aw' | 'ab' | 'bw' | 'bb'
export type Guest = { key: string; name: string }
type Player = Guest & { bot?: boolean }
export type PublicPlayer = { name: string; bot: boolean; online: boolean; host: boolean }
export type Note = { from: Seat; text: string; at: number }
// The server supplies authors. No seat on an Everyone message means a spectator.
export type RoomNote = { from?: Seat; name: string; text: string; at: number }
interface Swap {
  id: string
  from: Seat
  to: Seat
}
interface Takeback {
  id: string
  from: Seat
  to: Seat
  board: number
  plies: number
}
interface Common {
  options: Options
  round: number
  game?: Game
  draw: Seat[]
  rematch: Seat[]
  messages: Note[]
  everyone?: RoomNote[]
}
export interface Room extends Common {
  swaps?: Swap[]
  takebacks?: (Takeback & { otherFen?: string })[]
  host: string
  seats: Partial<Record<Seat, Player>>
  expires: number
  // Never included in public or player snapshots.
  premoves?: Partial<Record<number, { seat: Seat; uci: string }>>
}
export interface View extends Common {
  takebacks?: Takeback[]
  spectators?: number
  swap?: Swap
  you?: Seat
  host: boolean
  seats: Partial<Record<Seat, PublicPlayer>>
}
export type Command =
  | { type: 'swap'; seat: Seat; round: number }
  | { type: 'answerSwap'; id: string; accept: boolean }
  | { type: 'sit'; seat: Seat; name?: string }
  | { type: 'remove' | 'bot'; seat: Seat }
  | { type: 'start' | 'leave' | 'fill' | 'host' }
  | { type: 'resign' | 'rematch' | 'draw' | 'lobby'; round: number }
  | { type: 'takeback'; board: number; ply: number; generation?: number; round: number }
  | { type: 'answerTakeback'; id: string; accept: boolean; round: number }
  | {
      type: 'move' | 'premove'
      board: number
      ply: number
      generation?: number
      uci: string
      round: number
    }
  | { type: 'chat' | 'allChat'; text: string; round: number }
  | { type: 'settings'; options: Options }
  | { type: 'rename'; name: string }

export const roomTTL = 24 * 60 * 60 * 1000
export const countdown = 2200
const aiDelay = 1600
const allSeats: Seat[] = ['aw', 'ab', 'bw', 'bb']
const botNames: Record<Seat, string> = { aw: 'Willow', ab: 'Cedar', bw: 'Aspen', bb: 'Rowan' }
export const seatsFor = (players: Players) => allSeats.slice(0, players)
export function seatFor(players: Players, board: number, color: Color): Seat {
  if (board === 0) return color === 'white' ? 'aw' : 'ab'
  if (color === 'white') return players === 2 ? 'ab' : 'bw'
  return players === 4 ? 'bb' : 'aw'
}
export function team(seat: Seat): Team {
  return seat === 'aw' || seat === 'bb' ? 0 : 1
}
export function seatBoard(seat: Seat) {
  return seat === 'aw' || seat === 'ab' ? 0 : 1
}
export function playsBothBoards(o: Options, seat: Seat) {
  return variantOf(o) === 'bughouse' && (o.players === 2 || (o.players === 3 && seat === 'aw'))
}
export function rematchCount(view: View) {
  const humans = seatsFor(view.options.players).filter((s) => view.seats[s] && !view.seats[s]?.bot)
  return view.rematch.length + '/' + humans.length
}
export function seatTitle(seat: Seat, o: Options) {
  const { players } = o
  if (playsBothBoards(o, seat)) return seat === 'aw' ? 'White A + Black B' : 'Black A + White B'
  const color = seat === 'aw' || seat === 'bw' ? 'White' : 'Black'
  return players === 2 ? color : color + (seatBoard(seat) === 0 ? ' A' : ' B')
}

export function cleanName(name: unknown) {
  if (typeof name !== 'string') return ''
  return Array.from(
    name
      .replace(/[\p{Cc}\p{Cf}]/gu, '')
      .replace(/\s+/g, ' ')
      .trim(),
  )
    .slice(0, 20)
    .join('')
}

function safeOptions(o: Options) {
  const { players, seconds, increment, checkmate, capture } = o
  return { players, variant: variantOf(o), seconds, increment, checkmate, capture }
}
export function createRoom(options: Options, host: Guest, now: number): Room {
  if (!validOptions(options)) throw new Error('Invalid settings')
  return {
    host: host.key,
    options: safeOptions(options),
    seats: { aw: { key: host.key, name: cleanName(host.name) || 'Guest' } },
    round: 0,
    expires: now + roomTTL,
    draw: [],
    rematch: [],
    messages: [],
  }
}

function sameChat(r: Room, a: Seat, b: Seat) {
  return r.options.players === 2 || team(a) === team(b)
}

function seatOf(r: Room, key: string) {
  return seatsFor(r.options.players).find((s) => r.seats[s]?.key === key && !r.seats[s]?.bot)
}

// Only the personalized projection crosses the wire. The seat secrets,
// clock bookkeeping for bots and opponent messages stay in the room.
export function snapshot(r: Room, key: string, online: Set<string>): View {
  const you = seatOf(r, key)
  const seats: View['seats'] = {}
  let spectators = online.size
  for (const seat of seatsFor(r.options.players)) {
    const p = r.seats[seat]
    if (p) {
      if (!p.bot && online.has(p.key)) spectators--
      seats[seat] = {
        name: p.name,
        online: !!p.bot || online.has(p.key),
        host: p.key === r.host,
        bot: !!p.bot,
      }
    }
  }
  const messages = r.messages.filter((m) => you && sameChat(r, m.from, you))
  const game = r.game && { ...r.game, repetitions: undefined }
  return {
    seats,
    spectators,
    takebacks:
      you && !r.game?.result
        ? (r.takebacks ?? [])
            .filter((t) => t.from === you || t.to === you)
            .map(({ otherFen: _, ...offer }) => offer)
        : [],
    everyone: r.everyone ?? [],
    host: r.host === key,
    swap: you ? pendingSwap(r, you) : undefined,
    you,
    options: r.options,
    round: r.round,
    game,
    draw: r.draw,
    rematch: r.rematch,
    messages,
  }
}

function reset(r: Room, now?: number) {
  delete r.swaps
  delete r.takebacks
  delete r.premoves
  r.messages = []
  r.everyone = []
  r.rematch = []
  r.draw = []
  r.game = now === undefined ? undefined : startGame(r.options, now + countdown)
  if (r.game) r.round++
}

// A vote survives a brief disconnect. Do not start the clocks until all
// seated players have accepted and are back in the room.
export function rejoin(r: Room, online: Set<string>, now: number) {
  if (!r.game?.result || !r.rematch.length) return false
  for (const seat of seatsFor(r.options.players)) {
    const player = r.seats[seat]
    if (!player || (!player.bot && (!online.has(player.key) || !r.rematch.includes(seat)))) return false
  }
  reset(r, now)
  r.expires = now + roomTTL
  return true
}

function toggle(arr: Seat[], s: Seat) {
  if (arr.includes(s)) arr.splice(arr.indexOf(s), 1)
  else arr.push(s)
}

// Resolve a single pending reply at the same timestamp as the move it
// follows. Both moves go through the normal rules, transfers and clocks.
function playWithReply(r: Room, i: number, uci: string, now: number) {
  const game = r.game!
  const before = game.moves.length
  if (!play(game, i, uci, now)) return false
  const reply = r.premoves?.[i]
  if (reply) {
    delete r.premoves![i]
    if (
      !game.result &&
      seatFor(r.options.players, i, game.boards[i].turn) === reply.seat &&
      play(game, i, reply.uci, now)
    )
      r.draw = []
  }
  if (r.takebacks?.length) {
    // A same-board move declines the request. On the other board, validate
    // only the new moves against the pocket without the disputed transfer.
    r.takebacks = r.takebacks.filter((t) => {
      if (t.board === i || game.result) return false
      if (!t.otherFen) return true
      for (const move of game.moves.slice(before)) {
        const next = applyMove(t.otherFen, move.uci, game.options, game.boards[t.board].fen)
        if (!next || next.mate || next.stalemate || next.king) return false
        t.otherFen = next.fen
      }
      return true
    })
  }
  return true
}

export function takebackFor(game: Game, board: number, seat: Seat) {
  const b = game.boards[board]
  if (!b || !Number.isInteger(board)) return
  const white = seatFor(game.options.players, board, 'white'),
    black = seatFor(game.options.players, board, 'black')
  if (seat !== white && seat !== black) return
  const plies = seatFor(game.options.players, board, b.turn) === seat ? 2 : 1
  if (b.ply < plies) return
  return { board, from: seat, to: seat === white ? black : white, plies }
}

function otherPosition(game: Game, rewound: Game, board: number) {
  const i = 1 - board
  const fen = rewound.boards[i]?.fen
  return fen !== game.boards[i]?.fen ? fen : undefined
}

function acceptTakeback(r: Room, game: Game, board: number, now: number) {
  r.game = game
  r.draw = []
  r.takebacks = r.takebacks?.filter((t) => {
    if (t.board === board) return false
    const preview = rewindBoard(game, t.board, t.plies, now)
    if (!preview) return false
    t.otherFen = otherPosition(game, preview, t.board)
    return true
  })
  if (!r.premoves) return
  delete r.premoves[board]
  const index = 1 - board
  const waiting = r.premoves[index]
  if (waiting) {
    const move = parseUci(waiting.uci)
    const other = game.boards[index]
    if (move && isDrop(move) && !readPosition(other.fen).pockets![opposite(other.turn)][move.role])
      delete r.premoves[index]
  }
}

function pendingSwap(r: Room, s: Seat) {
  return r.swaps?.find((x) => x.from === s || x.to === s)
}
function cancelSwap(r: Room, s: Seat) {
  const request = pendingSwap(r, s)
  if (!request) return false
  r.swaps = r.swaps!.filter((x) => x !== request)
  return true
}
export function disconnect(r: Room, key: string) {
  const s = seatOf(r, key)
  let changed = s ? cancelSwap(r, s) : false
  if (s && r.takebacks?.some((t) => t.from === s || t.to === s)) {
    r.takebacks = r.takebacks.filter((t) => t.from !== s && t.to !== s)
    changed = true
  }
  for (const index of r.game?.boards.keys() ?? []) {
    const reply = r.premoves?.[index]
    if (reply && r.seats[reply.seat]?.key === key) {
      delete r.premoves![index]
      changed = true
    }
  }
  return changed
}

const denied = 'That action is unavailable.'
const dependent = 'Cannot take back this move. The other board needs the captured piece.'
const bot = (seat: Seat): Player => ({ key: 'bot-' + seat, name: botNames[seat], bot: true })
function apply(r: Room, guest: Guest, c: Command, online: Set<string>, now: number): string | undefined {
  if (!c || typeof c !== 'object') return denied
  const seats = seatsFor(r.options.players)
  const mine = seatOf(r, guest.key)
  const host = guest.key === r.host
  const game = r.game
  const others = seats.filter((s) => r.seats[s] && !r.seats[s]!.bot)
  const ready = seats.every((s) => r.seats[s] && (r.seats[s]!.bot || online.has(r.seats[s]!.key)))
  if (c.type === 'host' && mine && !online.has(r.host) && (!game || game.result)) {
    r.host = guest.key
    return
  }
  if (!game) {
    if (c.type === 'swap' && mine && c.round === r.round && seats.includes(c.seat) && c.seat !== mine) {
      const target = r.seats[c.seat]
      if (!target) return denied
      if (pendingSwap(r, mine) || pendingSwap(r, c.seat)) return 'There’s already a pending swap.'
      if (target.bot) {
        r.seats[c.seat] = r.seats[mine]!
        r.seats[mine] = bot(mine)
        return
      }
      if (!online.has(target.key)) return 'That player is offline.'
      r.swaps ??= []
      r.swaps.push({ from: mine, to: c.seat, id: crypto.randomUUID() })
      return
    }
    if (c.type === 'answerSwap' && mine && typeof c.accept === 'boolean') {
      const request = pendingSwap(r, mine)
      if (!request || request.id !== c.id) return 'That swap request has expired.'
      if (c.accept) {
        const { from, to } = request
        if (mine !== to || !r.seats[from] || !online.has(r.seats[from]!.key)) return denied
        const original = r.seats[to]!
        r.seats[to] = r.seats[from]!
        r.seats[from] = original
      }
      cancelSwap(r, mine)
      return
    }
    if (c.type === 'sit' && seats.includes(c.seat)) {
      if (r.seats[c.seat]) return 'That seat is already taken.'
      const name = cleanName(c.name) || (mine ? r.seats[mine]!.name : cleanName(guest.name))
      if (!others.length) r.host = guest.key
      if (mine) {
        cancelSwap(r, mine)
        delete r.seats[mine]
      }
      r.seats[c.seat] = { key: guest.key, name: name || 'Guest' }
      return
    }
    if (c.type === 'leave' && mine) {
      cancelSwap(r, mine)
      delete r.seats[mine]
      if (host) {
        const remaining = others.filter((s) => s !== mine)
        const successor = remaining.find((s) => online.has(r.seats[s]!.key)) ?? remaining[0]
        r.host = successor ? r.seats[successor]!.key : ''
      }
      return
    }
    if (!host) return denied
    if (
      c.type === 'settings' &&
      validOptions(c.options) &&
      c.options.players === r.options.players &&
      variantOf(c.options) === variantOf(r.options)
    ) {
      r.options = safeOptions(c.options)
      return
    }
    if (c.type === 'remove' && seats.includes(c.seat) && c.seat !== mine) {
      cancelSwap(r, c.seat)
      delete r.seats[c.seat]
      return
    }
    if (c.type === 'bot' && seats.includes(c.seat) && !r.seats[c.seat]) {
      r.seats[c.seat] = bot(c.seat)
      return
    }
    if (c.type === 'fill' && mine) {
      for (const seat of seats) r.seats[seat] ??= bot(seat)
      return
    }
    if (c.type === 'start' && mine) {
      if (!ready) return 'Fill all seats and wait for everyone to connect.'
      reset(r, now)
      return
    }
    return denied
  }
  if (!('round' in c) || c.round !== r.round) return denied
  if (c.type === 'chat' || c.type === 'allChat') {
    if (typeof c.text !== 'string' || c.text.length > 140) return denied
    const text = c.text.replace(/[\p{Cc}\p{Cf}]/gu, '').trim()
    if (!text) return 'Enter a message.'
    // Public messages have their own log. Neither spectators nor opponents
    // can push private instructions out of a team's conversation.
    if (c.type === 'allChat') {
      const name = mine ? r.seats[mine]!.name : cleanName(guest.name) || 'Guest'
      r.everyone ??= []
      if (r.everyone.length >= 40) r.everyone.shift()
      r.everyone.push({ from: mine, name, text, at: now })
      return
    }
    if (!mine) return denied
    const here = r.messages.filter((m) => sameChat(r, m.from, mine))
    if (here.length >= 40) r.messages.splice(r.messages.indexOf(here[0]), 1)
    r.messages.push({ from: mine, text, at: now })
    return
  }
  if (!mine) return denied
  if (game.result) {
    if (c.type === 'lobby' && host) {
      reset(r)
      return
    }
    if (c.type === 'rematch') {
      toggle(r.rematch, mine)
      rejoin(r, online, now)
      return
    }
    return denied
  }
  if (c.type === 'move' || c.type === 'premove' || c.type === 'takeback') {
    const b = game.boards[c.board]
    if (!Number.isInteger(c.board) || !b) return denied
    if ((c.generation ?? 0) !== (b.generation ?? 0))
      return 'This board changed after a takeback. Try again.'
  }
  if (c.type === 'takeback') {
    const request = takebackFor(game, c.board, mine)
    if (!request || game.boards[c.board].ply !== c.ply || r.takebacks?.some((t) => t.board === c.board))
      return denied
    const opponent = r.seats[request.to]!
    if (!opponent.bot && !online.has(opponent.key)) return 'Your opponent is offline.'
    const next = rewindBoard(game, c.board, request.plies, now)
    if (!next) return dependent
    if (opponent.bot) acceptTakeback(r, next, c.board, now)
    else {
      r.takebacks ??= []
      r.takebacks.push({
        ...request,
        id: crypto.randomUUID(),
        otherFen: otherPosition(game, next, c.board),
      })
    }
    return
  }
  if (c.type === 'answerTakeback' && typeof c.accept === 'boolean') {
    const request = r.takebacks?.find((t) => t.id === c.id)
    if (!request || (mine !== request.to && mine !== request.from))
      return 'That takeback request has expired.'
    if (!c.accept) {
      r.takebacks = r.takebacks!.filter((t) => t !== request)
      return
    }
    if (mine !== request.to || !online.has(r.seats[request.from]!.key)) return denied
    const next = rewindBoard(game, request.board, request.plies, now)
    if (!next) return dependent
    acceptTakeback(r, next, request.board, now)
    return
  }
  if (c.type === 'premove') {
    const b = game.boards[c.board]
    if (
      !Number.isInteger(c.board) ||
      !b ||
      !Number.isInteger(c.ply) ||
      c.ply < 0 ||
      typeof c.uci !== 'string' ||
      c.uci.length > 5
    )
      return denied
    // When the two messages cross on the wire, use receipt time. A late
    // request must never refund clock time or persist into the next turn.
    if (c.ply + 1 === b.ply && seatFor(r.options.players, c.board, b.turn) === mine) {
      if (c.uci && playWithReply(r, c.board, c.uci, now)) r.draw = []
      return
    }
    const color = opposite(b.turn)
    if (c.ply !== b.ply || seatFor(r.options.players, c.board, color) !== mine) return denied
    if (!c.uci) {
      if (r.premoves) delete r.premoves[c.board]
      return
    }
    const move = parseUci(c.uci)
    if (!move) return denied
    const pos = readPosition(b.fen)
    if (isDrop(move)) {
      if (
        !pos.pockets?.[color][move.role] ||
        pos.board[color].has(move.to) ||
        (move.role === 'pawn' && [0, 7].includes(squareRank(move.to)))
      )
        return denied
    } else if (!pos.board[color].has(move.from)) return denied
    r.premoves ??= {}
    r.premoves[c.board] = { seat: mine, uci: c.uci }
    return
  }
  if (c.type === 'move') {
    const b = game.boards[c.board]
    if (
      !Number.isInteger(c.board) ||
      !b ||
      b.ply !== c.ply ||
      seatFor(r.options.players, c.board, b.turn) !== mine
    )
      return 'That move is out of turn.'
    if (!playWithReply(r, c.board, c.uci, now)) return 'Illegal move.'
    r.draw = []
    return
  }
  if (c.type === 'resign') {
    game.result = { winner: team(mine) === 0 ? 1 : 0, reason: 'resign', board: seatBoard(mine), at: now }
    return
  }
  if (c.type === 'draw') {
    toggle(r.draw, mine)
    if (others.every((s) => r.draw.includes(s)))
      game.result = { winner: null, reason: 'agreement', board: 0, at: now }
    return
  }
  return denied
}

export function act(r: Room, guest: Guest, c: Command, online: Set<string>, now: number) {
  if (r.game && flag(r.game, now)) return
  const seat = seatOf(r, guest.key)
  if (c?.type === 'rename' && seat && cleanName(c.name)) {
    r.seats[seat]!.name = cleanName(c.name)
    return
  }
  const error = apply(r, guest, c, online, now)
  if (!error) r.expires = now + roomTTL
  return error
}

function computerTurn(r: Room, i: number) {
  const b = r.game!.boards[i]
  const seat = seatFor(r.options.players, i, b.turn)
  if (!r.seats[seat]?.bot) return
  // With both switches off a computer may have to wait for a partner piece.
  if (!r.options.capture && !r.options.checkmate && !legalMoves(readPosition(b.fen), false).length) return
  return b.since + aiDelay
}

export function nextWake(r: Room, occupied: boolean) {
  const g = r.game
  if (!g || g.result) return r.expires
  let next = Math.min(nextFlag(g) ?? Infinity, r.expires)
  if (occupied) for (const i of g.boards.keys()) next = Math.min(next, computerTurn(r, i) ?? Infinity)
  return next
}

export function wake(r: Room, now: number, occupied: boolean) {
  const g = r.game
  if (!g || g.result) return false
  if (flag(g, now)) return true
  let changed = false
  if (occupied)
    for (const [i, b] of g.boards.entries()) {
      if (g.result || (computerTurn(r, i) ?? Infinity) > now) continue
      const uci = pickMove(b.fen, g.options)
      if (uci && playWithReply(r, i, uci, now)) changed = true
    }
  return changed
}
