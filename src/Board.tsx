import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { Dests, Key, MoveMetadata } from '@lichess-org/chessground/types'
import { isDrop, type Color, type Role } from 'chessops/types'
import {
  makeSquare,
  makeUci,
  opposite,
  parseSquare,
  roleToChar,
  squareFile,
  squareRank,
} from 'chessops/util'
import { Bot, UserRound, UsersRound } from 'lucide-react'
import { timeLeft, type Game } from './game/match'
import { legalMoves, pocketRoles, promotions, readPosition } from './game/rules'
import { seatFor, team, type View } from './game/room'
import { clock, type Preferences } from './user'
import { Piece, useTime } from './ui'

interface BoardProps {
  i: number
  game: Game
  view?: View
  live: boolean
  active: boolean
  flipped: boolean
  prefs: Preferences
  offset: number
  revision: number
  onMove: (uci: string) => void
}

function locationOnBoard(sq: number, orientation: Color) {
  const white = orientation === 'white'
  return {
    left: (white ? squareFile(sq) : 7 - squareFile(sq)) * 12.5 + '%',
    top: (white ? 7 - squareRank(sq) : squareRank(sq)) * 12.5 + '%',
  }
}

function Clock({
  color,
  i,
  game,
  live,
  offset,
}: { color: Color } & Pick<BoardProps, 'game' | 'live' | 'i' | 'offset'>) {
  const b = game.boards[i],
    running = live && b.turn === color && !!game.options.seconds && !game.result
  const now = useTime(offset, running)
  const ms = running || game.result ? timeLeft(game, i, color, now) : b.remaining[color]
  return (
    <div
      className={
        'clock' +
        (running && now >= game.started ? ' running' : '') +
        (ms < 10000 && game.options.seconds ? ' low' : '')
      }
      aria-label={color + ' clock'}
    >
      {game.options.seconds ? clock(ms) : '∞'}
    </div>
  )
}

export function Board({
  i,
  game,
  view,
  live,
  active,
  flipped,
  prefs,
  offset,
  revision,
  onMove,
}: BoardProps) {
  const b = game.boards[i],
    { players, capture } = game.options
  const bottom: Color = (i === 0) === (view?.you ? team(view.you) === 0 : true) ? 'white' : 'black'
  const orientation = flipped ? opposite(bottom) : bottom
  const practice = !view
  const controlled = practice ? b.turn : view.you === seatFor(players, i, bottom) ? bottom : undefined
  const canMove = active && !!controlled && !game.result
  const ground = useRef<HTMLDivElement>(null)
  const chess = useRef<Api | null>(null)
  const [promote, setPromote] = useState<string>()
  const [drop, setDrop] = useState<Role>()
  const [target, setTarget] = useState<Key>()
  const [predrop, setPredrop] = useState<string>()
  const [ghost, setGhost] = useState<{ x: number; y: number; role: Role; color: Color; size: number }>()
  const dragging = useRef<{ x: number; y: number; role: Role; color: Color; dragged: boolean } | null>(null)
  const pos = useMemo(() => readPosition(b.fen), [b.fen])
  const moves = useMemo(() => (canMove ? legalMoves(pos, capture) : []), [pos, capture, canMove])
  const dests = useMemo(() => {
    const dests: Dests = new Map()
    for (const move of moves)
      if (!isDrop(move) && (!move.promotion || move.promotion === 'queen')) {
        const from = makeSquare(move.from)
        const list = dests.get(from) ?? []
        list.push(makeSquare(move.to))
        dests.set(from, list)
      }
    return dests
  }, [moves])
  const latest = useRef(onMove)
  latest.current = onMove
  const premove = canMove && !practice && prefs.premoves
  const ourTurn = controlled === b.turn
  const pre = premove && !ourTurn

  useLayoutEffect(() => {
    const api = Chessground(ground.current!, {
      fen: b.fen,
      orientation,
      coordinates: prefs.coords,
      ranksPosition: 'left',
      movable: { free: false, rookCastle: false },
      animation: { duration: 155, enabled: !matchMedia('(prefers-reduced-motion: reduce)').matches },
      disableContextMenu: true,
      drawable: { enabled: true },
      draggable: { showGhost: true },
    })
    chess.current = api
    return () => {
      api.destroy()
      chess.current = null
    }
  }, [prefs.coords])

  useLayoutEffect(() => {
    setDrop(undefined)
    setTarget(undefined)
    setPromote(undefined)
  }, [b.ply, capture, game.options.checkmate])

  useLayoutEffect(() => {
    const api = chess.current!
    if (!canMove) {
      api.cancelMove()
      dragging.current = null
      setGhost(undefined)
      setDrop(undefined)
      setPromote(undefined)
      setPredrop(undefined)
    }
    if (!premove) {
      api.cancelPremove()
      setPredrop(undefined)
    }
    function after(orig: Key, dest: Key, meta: MoveMetadata) {
      const uci = orig + dest
      const isPromotion = moves.some(
        (m) => !isDrop(m) && !!m.promotion && makeSquare(m.from) === orig && makeSquare(m.to) === dest,
      )
      if (isPromotion && !prefs.queen && !meta.premove) {
        setPromote(uci)
        return
      }
      latest.current(uci + (isPromotion ? 'q' : ''))
    }
    const last = b.last
    api.set({
      fen: b.fen,
      orientation,
      turnColor: b.turn,
      lastMove: last
        ? last[1] === '@'
          ? [last.slice(2, 4) as Key]
          : [last.slice(0, 2) as Key, last.slice(2, 4) as Key]
        : undefined,
      check: !capture && pos.isCheck() ? b.turn : false,
      movable: {
        color: canMove ? controlled : undefined,
        dests,
        showDests: prefs.hints,
        events: { after },
      },
      premovable: {
        enabled: premove,
        showDests: prefs.hints,
        events: { set: () => setPredrop(undefined) },
      },
      blockTouchScroll: canMove,
    })
    if (canMove && ourTurn && premove) {
      if (predrop) {
        if (moves.some((m) => makeUci(m) === predrop)) latest.current(predrop)
        setPredrop(undefined)
      } else api.playPremove()
    }
  }, [
    b.fen,
    b.turn,
    b.last,
    canMove,
    orientation,
    capture,
    controlled,
    moves,
    dests,
    prefs.coords,
    prefs.queen,
    prefs.hints,
    premove,
    ourTurn,
    revision,
    pos,
  ])

  function cancel() {
    chess.current?.cancelMove()
    chess.current?.set({ fen: b.fen, turnColor: b.turn, movable: { dests } })
    setPromote(undefined)
    dragging.current = null
    setTarget(undefined)
    setDrop(undefined)
    setGhost(undefined)
    setPredrop(undefined)
  }
  useLayoutEffect(() => {
    function esc(e: KeyboardEvent) {
      if (e.key === 'Escape') cancel()
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [b.fen, b.turn, dests])
  function choose(role: Role) {
    chess.current?.cancelMove()
    setPredrop(undefined)
    setTarget(undefined)
    setDrop((current) => (current === role ? undefined : role))
  }
  // Chessground caches its bounds until a resize or scroll. A pocket row,
  // status or toolbar can shift the whole board without either event.
  function refreshBounds() {
    chess.current?.state.dom.bounds.clear()
  }
  function squareAt(x: number, y: number) {
    refreshBounds()
    return chess.current?.getKeyAtDomPos([x, y])
  }
  function dropAt(role: Role, square: Key | undefined) {
    setTarget(undefined)
    setDrop(undefined)
    if (!square || !canMove) return
    const uci = roleToChar(role).toUpperCase() + '@' + square
    if (pre) {
      if (role === 'pawn' && /[18]$/.test(square)) return
      chess.current?.cancelMove()
      setPredrop(uci)
    } else if (moves.some((m) => makeUci(m) === uci)) latest.current(uci)
  }
  function drag(e: PointerEvent<HTMLButtonElement>) {
    const d = dragging.current
    if (!d) return
    if (!d.dragged && Math.hypot(d.x - e.clientX, d.y - e.clientY) > 5) {
      d.dragged = true
      chess.current?.cancelMove()
      setDrop(d.role)
      setPredrop(undefined)
    }
    if (d.dragged) {
      setTarget(squareAt(e.clientX, e.clientY))
      setGhost({
        x: e.clientX,
        y: e.clientY,
        role: d.role,
        color: d.color,
        size: (ground.current?.offsetWidth ?? 400) / 8,
      })
    }
  }
  function finish(e: PointerEvent<HTMLButtonElement>) {
    const d = dragging.current
    if (!d) return
    const square = squareAt(e.clientX, e.clientY)
    if (d.dragged || square) dropAt(d.role, square)
    else choose(d.role)
    dragging.current = null
    setGhost(undefined)
  }

  function bar(color: Color) {
    const seat = seatFor(players, i, color)
    const p = view?.seats[seat],
      you = view?.you === seat
    const sameTeam = team(seat) === (view?.you ? team(view.you) : 0)
    const label = practice
      ? sameTeam
        ? i === 0 || players !== 4
          ? 'You'
          : 'Partner'
        : 'Opponent'
      : you
        ? 'You'
        : (p?.name ?? 'Open seat')
    return (
      <div className={'player-bar' + (sameTeam ? ' teammate' : '') + (p && !p.online ? ' offline' : '')}>
        <div className="player" title={p?.name || label}>
          <span className="portrait">
            {p?.bot ? <Bot /> : practice && label === 'Partner' ? <UsersRound /> : <UserRound />}
          </span>
          <span>{label}</span>
        </div>
        <div className={'pocket ' + color} aria-label={color + ' pocket'}>
          {pocketRoles.map((role) => {
            const count = pos.pockets![color][role]
            const enabled = count > 0 && canMove && controlled === color && (ourTurn || pre) && !promote
            return (
              <button
                key={role}
                title={count ? count + ' ' + role + (count > 1 ? 's' : '') : undefined}
                disabled={!enabled}
                className={'reserve' + (count ? ' has' : '') + (enabled && drop === role ? ' picked' : '')}
                aria-label={'Drop ' + color + ' ' + role}
                onClick={(e) => {
                  if (e.detail === 0) choose(role)
                }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  dragging.current = { x: e.clientX, y: e.clientY, color, role, dragged: false }
                }}
                onPointerMove={drag}
                onPointerUp={finish}
                onPointerCancel={() => {
                  dragging.current = null
                  setGhost(undefined)
                  setTarget(undefined)
                  setDrop(undefined)
                }}
              >
                <Piece role={role} color={color} />
                {count > 1 && <b>{count}</b>}
              </button>
            )
          })}
        </div>
        <Clock game={game} color={color} live={live} i={i} offset={offset} />
      </div>
    )
  }
  const queued = predrop?.slice(2)
  const highlighted =
    target &&
    drop &&
    (pre
      ? drop !== 'pawn' || !/[18]$/.test(target)
      : moves.some((m) => isDrop(m) && m.role === drop && makeSquare(m.to) === target))
  return (
    <article
      className="board-card"
      aria-label={'Board ' + (i === 0 ? 'A' : 'B')}
      data-board={i}
      data-orientation={orientation}
      data-active={active}
      data-ply={b.ply}
    >
      {bar(opposite(orientation))}
      <div
        className="board-surface"
        onPointerDownCapture={refreshBounds}
        onPointerUpCapture={refreshBounds}
        onContextMenu={(e) => {
          e.preventDefault()
          if (drop || predrop || promote) cancel()
        }}
        onPointerDown={() => {
          if (!drop) setPredrop(undefined)
        }}
      >
        <div className="cg-wrap" ref={ground} />
        {Array.from(pos.board.promoted, (sq) => {
          const p = pos.board.get(sq)!
          return (
            <span
              key={sq}
              className={'promoted ' + p.color + ' ' + p.role}
              style={locationOnBoard(sq, orientation)}
              aria-label={'Promoted ' + p.role}
            />
          )
        })}
        {queued && (
          <span
            className="queued"
            style={locationOnBoard((Number(queued[1]) - 1) * 8 + queued.charCodeAt(0) - 97, orientation)}
          />
        )}
        {drop && (
          <div
            className="drop-layer"
            onPointerMove={(e) => setTarget(squareAt(e.clientX, e.clientY))}
            onPointerLeave={() => setTarget(undefined)}
            onPointerDown={(e) => {
              e.preventDefault()
              if (e.button === 0) dropAt(drop, squareAt(e.clientX, e.clientY))
              else cancel()
            }}
          >
            {target && (
              <span
                className={'drop-target' + (highlighted ? '' : ' blocked')}
                data-square={target}
                style={locationOnBoard(parseSquare(target)!, orientation)}
              />
            )}
            {prefs.hints &&
              !pre &&
              moves.map((m) =>
                isDrop(m) && m.role === drop ? (
                  <i key={m.to} style={locationOnBoard(m.to, orientation)} />
                ) : null,
              )}
          </div>
        )}
        {promote && (
          <div className="promote" onClick={cancel}>
            <div className="promotion-menu" onClick={(e) => e.stopPropagation()}>
              {promotions.map((role) => (
                <button
                  key={role}
                  aria-label={'Promote to ' + role}
                  onClick={() => {
                    setPromote(undefined)
                    latest.current(promote + roleToChar(role))
                  }}
                >
                  <Piece role={role} color={b.turn} />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {bar(orientation)}
      {ghost &&
        createPortal(
          <div
            className="drop-ghost"
            style={{ top: ghost.y, left: ghost.x, width: ghost.size, height: ghost.size }}
          >
            <Piece role={ghost.role} color={ghost.color} />
          </div>,
          document.body,
        )}
    </article>
  )
}
