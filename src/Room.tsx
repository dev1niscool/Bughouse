import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Bot,
  Check,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Flag,
  Handshake,
  GitBranch,
  History,
  Link2,
  LogOut,
  Eye,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  Swords,
  Trophy,
  UsersRound,
  X,
} from 'lucide-react'
import type { Analysis } from './analysis'
import { Chat, humanContact } from './Chat'
import type { Game, Options } from './game/match'
import {
  playsBothBoards,
  rematchCount,
  seatFor,
  seatsFor,
  seatTitle,
  team,
  type Command,
  type Seat,
  type View,
} from './game/room'
import { Controls } from './Setup'
import { outcome, reasons } from './results'
import { speed, variant } from './user'
import { Dialog, IconButton, Piece } from './ui'
import { pocketRoles } from './game/rules'

interface RoomProps {
  v: View
  send: (c: Command) => boolean
  leave: () => void
}

function HostClaim({ v, send }: Pick<RoomProps, 'v' | 'send'>) {
  if (v.host || !v.you || Object.values(v.seats).some((p) => p.host && p.online)) return null
  return (
    <button className="secondary wide" onClick={() => send({ type: 'host' })}>
      Take over as host
    </button>
  )
}
function summary(o: Options) {
  return (
    [o.checkmate && 'Checkmate', o.capture && 'King capture'].filter(Boolean).join(' · ') ||
    'Time or resignation'
  )
}
function ruleLine(o: Options) {
  return variant(o) + ' · ' + o.players + ' players · ' + speed(o)
}

function useShare(notice: (message: string) => void) {
  const [copied, mark] = useState('')
  const [manual, setManual] = useState<{ data: string; label: string }>()
  async function copy(data: string, label: string) {
    try {
      await navigator.clipboard.writeText(data)
      mark(data)
      notice(label + ' copied')
      window.setTimeout(() => mark(''), 1800)
    } catch {
      setManual({ data, label })
    }
  }
  const dialog = manual && (
    <Dialog title={'Share ' + manual.label.toLowerCase()} compact close={() => setManual(undefined)}>
      <label className="field">
        {manual.label === 'Spectator link' ? 'Copy spectator link' : 'Copy this invite'}
        <input data-focus readOnly value={manual.data} onFocus={(e) => e.target.select()} />
      </label>
    </Dialog>
  )
  return { copy, copied, dialog }
}

export function Lobby({
  v,
  code,
  send,
  leave,
  notice,
  watch,
}: RoomProps & { code: string; watch: boolean; notice: (s: string) => void }) {
  const [editing, edit] = useState<Options>()
  const { copy, copied, dialog } = useShare(notice)
  const players = v.options.players,
    seats = seatsFor(players)
  const swap = v.swap
  const receiving = swap?.to === v.you
  const other = swap && (receiving ? swap.from : swap.to)
  const empty = seats.filter((s) => !v.seats[s])
  const ready = seats.every((s) => v.seats[s]?.online)

  function row(s: Seat) {
    const player = v.seats[s],
      title = seatTitle(s, v.options)
    return (
      <div key={s} className={'seat' + (s === v.you ? ' mine' : '')} data-seat={title}>
        <div>
          <span className={'stone ' + s} />
          {title}
        </div>
        {player ? (
          <div>
            {player.bot ? (
              <Bot size={16} />
            ) : (
              <Circle className={player.online ? 'online' : 'away'} size={8} fill="currentColor" />
            )}
            <b title={player.name}>{player.name}</b>
            {v.you === s && <small>You</small>}
            {v.you && v.you !== s && player.online && !swap && (
              <button
                className="text-btn seat-swap"
                title={
                  player.bot ? 'Trade places with this computer' : 'Ask ' + player.name + ' to trade seats'
                }
                aria-label={(player.bot ? 'Swap with computer at ' : 'Request swap with ') + title}
                onClick={() => send({ type: 'swap', seat: s, round: v.round })}
              >
                Swap
              </button>
            )}
            {v.host && v.you !== s && (
              <IconButton label={'Remove ' + title} onClick={() => send({ type: 'remove', seat: s })}>
                <X />
              </IconButton>
            )}
          </div>
        ) : watch ? (
          <div className="detail">Open</div>
        ) : (
          <div>
            <button
              className="text-btn"
              aria-label={'Join as ' + title}
              onClick={() => send({ type: 'sit', seat: s })}
            >
              {v.you ? 'Switch' : 'Join'}
            </button>
            {v.host && (
              <IconButton label={'Add computer as ' + title} onClick={() => send({ type: 'bot', seat: s })}>
                <Bot />
              </IconButton>
            )}
          </div>
        )}
      </div>
    )
  }
  return (
    <section className="panel lobby">
      <h2>
        <UsersRound />
        Game room
        <span className="counter">
          {seats.length - empty.length} / {players}
        </span>
      </h2>
      {!watch && (
        <div className="invite">
          <button
            className="code"
            onClick={() => copy(code, 'Room code')}
            aria-label="Copy room code"
            title="Copy room code"
          >
            {code}
            {copied === code ? <Check /> : <Copy />}
          </button>
          <button aria-label="Copy invite link" onClick={() => copy(location.href, 'Invite link')}>
            {copied === location.href ? <Check /> : <Link2 />}Invite
          </button>
        </div>
      )}
      <div className="summary">
        <div>
          <strong>{ruleLine(v.options)}</strong>
          <span>{summary(v.options)}</span>
        </div>
        {v.host && (
          <IconButton label="Edit room settings" onClick={() => edit(v.options)}>
            <Settings2 />
          </IconButton>
        )}
      </div>
      <div className="seat-list">
        {players === 2 ? (
          <>
            <h3>{variant(v.options) === 'Bughouse' ? 'Both players control two boards' : 'Players'}</h3>
            {seats.map(row)}
          </>
        ) : (
          [0, 1].map((t) => (
            <div key={t}>
              <h3>{players === 3 ? (t === 0 ? 'Solo player' : 'Partners') : 'Team ' + (t + 1)}</h3>
              {seats.filter((s) => team(s) === t).map(row)}
            </div>
          ))
        )}
      </div>
      {swap && other && (
        <div className="swap-offer" role="region" aria-label="Seat swap">
          <strong>{receiving ? 'Swap seats with ' + v.seats[other]!.name + '?' : 'Swap requested'}</strong>
          <p>
            {receiving
              ? 'You’ll play ' + seatTitle(other, v.options) + '.'
              : 'Waiting for ' + v.seats[other]!.name + ' · ' + seatTitle(other, v.options)}
          </p>
          <div>
            {receiving && (
              <button
                className="primary"
                onClick={() => send({ type: 'answerSwap', id: swap.id, accept: true })}
              >
                Accept swap
              </button>
            )}
            <button
              className="secondary"
              onClick={() => send({ type: 'answerSwap', id: swap.id, accept: false })}
            >
              {receiving ? 'Decline' : 'Cancel request'}
            </button>
          </div>
        </div>
      )}
      {!v.you && (
        <p className="detail">
          {watch
            ? 'Spectating · Waiting for the host to start.'
            : empty.length
              ? 'Choose a seat to play.'
              : 'All seats are taken. You can watch this game.'}
        </p>
      )}
      <div className="actions">
        <HostClaim v={v} send={send} />
        {v.host && v.you && (
          <>
            {empty.length > 0 && (
              <button className="secondary" onClick={() => send({ type: 'fill' })}>
                <Bot />
                Fill with computers
              </button>
            )}
            <button className="primary" disabled={!ready} onClick={() => send({ type: 'start' })}>
              <Play />
              Start game
            </button>
            {!ready && !empty.length && <p className="detail">Waiting for everyone to reconnect.</p>}
          </>
        )}
        {!v.host && v.you && <p className="detail">Waiting for the host to start the game.</p>}
        <button className="text-btn" onClick={leave}>
          <LogOut />
          Leave room
        </button>
      </div>
      {editing && (
        <Dialog title="Room settings" close={() => edit(undefined)} compact>
          <Controls options={editing} change={edit} locked />
          <button
            className="primary wide"
            onClick={() => {
              send({ type: 'settings', options: editing })
              edit(undefined)
            }}
          >
            Save settings
          </button>
        </Dialog>
      )}
      {dialog}
    </section>
  )
}

function Moves({
  game,
  current,
  go,
  from,
}: {
  game: Game
  current?: number
  go?: (i: number) => void
  from?: number
}) {
  const active = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const selected = current ?? game.moves.length
  const moves = game.moves.map((m, i) => ({ ...m, num: i + 1 }))
  const lines = game.boards.map((_, i) => moves.filter((m) => m.board === i))
  const rows = Math.ceil(Math.max(...lines.map((l) => l.length)) / 2)
  const reviewing = !!go
  useLayoutEffect(() => {
    const el = active.current,
      parent = list.current
    if (!parent) return
    // The two boards can be many moves apart. Only scroll the notation,
    // never a scrollable ancestor (especially the page itself).
    const reveal = () => {
      if (!el) {
        parent.scrollTop = 0
        return
      }
      const top = el.offsetTop,
        bottom = top + el.offsetHeight
      if (reviewing) parent.scrollTop = top - (parent.clientHeight - el.offsetHeight) / 2
      else if (top < parent.scrollTop) parent.scrollTop = top
      else if (bottom > parent.scrollTop + parent.clientHeight)
        parent.scrollTop = bottom - parent.clientHeight
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [selected, game.moves.length, reviewing])
  return (
    <div className={'notation' + (lines.length === 1 ? ' single' : '')}>
      <div className="notation-heading">
        <span>#</span>
        <span>{lines.length === 1 ? 'Moves' : 'Board A'}</span>
        {lines.length === 2 && <span>Board B</span>}
      </div>
      <div className="moves" ref={list}>
        {rows === 0 && <p>Moves will appear here</p>}
        {Array.from({ length: rows }, (_, row) => (
          <div className="notation-row" key={row}>
            <span>{row + 1}</span>
            {lines.map((line, i) => (
              <div key={i}>
                {[line[row * 2], line[row * 2 + 1]].map((m, j) =>
                  m ? (
                    <button
                      key={j}
                      className={
                        (m.num === selected ? 'chosen' : '') +
                        (from !== undefined && m.num > from ? ' variation' : '')
                      }
                      aria-current={m.num === selected ? 'step' : undefined}
                      title={
                        (lines.length === 2 ? 'Board ' + (i ? 'B' : 'A') + ' · ' : '') +
                        'Move ' +
                        m.num +
                        ' · ' +
                        m.san
                      }
                      ref={m.num === selected ? active : null}
                      disabled={!go}
                      onClick={() => go?.(m.num)}
                    >
                      {m.san}
                    </button>
                  ) : (
                    <span key={j} />
                  ),
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

export function Requests({
  v,
  send,
  notice,
}: Pick<RoomProps, 'v' | 'send'> & { notice: (message: string) => void }) {
  if (v.options.players === 2 || !humanContact(v)) return null
  return (
    <div className="requests" role="group" aria-label="Request a piece from your partner">
      <span>Need</span>
      {pocketRoles.map((role) => (
        <button
          key={role}
          title={'Request ' + role}
          aria-label={'Request ' + role}
          onClick={() => {
            if (send({ type: 'chat', text: 'Need a ' + role, round: v.round }))
              notice('Asked for a ' + role)
          }}
        >
          <Piece role={role} color="white" />
        </button>
      ))}
    </div>
  )
}

interface Timeline {
  current: number
  go: (n: number) => void
}

function ReviewControls({ current, last, go }: Timeline & { last: number }) {
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (
        document.querySelector('dialog[open]') ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]'))
      )
        return
      if (e.key === 'ArrowLeft') go(Math.max(0, current - 1))
      if (e.key === 'ArrowRight') go(Math.min(last, current + 1))
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [go, current, last])
  return (
    <div className="review-controls">
      <IconButton label="Starting position" disabled={!current} onClick={() => go(0)}>
        <ChevronFirst />
      </IconButton>
      <IconButton label="Previous move" disabled={!current} onClick={() => go(current - 1)}>
        <ChevronLeft />
      </IconButton>
      <span>
        {current} / {last}
      </span>
      <IconButton label="Next move" disabled={current === last} onClick={() => go(current + 1)}>
        <ChevronRight />
      </IconButton>
      <IconButton label="Final position" disabled={current === last} onClick={() => go(last)}>
        <ChevronLast />
      </IconButton>
    </div>
  )
}

export function Playing({
  v,
  send,
  leave,
  code,
  notice,
  current,
  go,
}: RoomProps & Timeline & { code: string; notice: (s: string) => void }) {
  const { copy, copied, dialog } = useShare(notice)
  const watchLink = location.origin + location.pathname + '#watch/' + code
  const [confirm, setConfirm] = useState(false)
  const g = v.game!
  const yours = g.boards
    .map((b, i) => (seatFor(g.options.players, i, b.turn) === v.you ? i : -1))
    .filter((i) => i !== -1)
  const disconnected = Object.values(v.seats)
    .filter((s) => !s.online)
    .map((s) => s.name)
  const draw = v.you && v.draw.includes(v.you)
  const last = g.moves.length
  const rewound = !v.you && current < last
  const status = !v.you
    ? rewound
      ? 'Replay'
      : 'Spectating live'
    : yours.length === 2
      ? 'Your move on both boards'
      : yours.length
        ? 'Your move' +
          (v.you && playsBothBoards(v.options, v.you) ? ' on ' + (yours[0] === 0 ? 'A' : 'B') : '')
        : 'Opponent’s move'
  return (
    <section className={'panel playing' + (!v.you ? ' watching' : '')}>
      <h2>
        {v.you ? <Swords /> : <Eye />}
        {variant(v.options)}
        <span className="counter">{speed(v.options)}</span>
      </h2>
      <div className="game-info">
        <div className="match-status">
          <strong className={yours.length ? 'accent' : ''}>{status}</strong>
          {rewound && (
            <button
              className="to-live"
              aria-label="Back to live"
              title={last - current + ' moves ahead'}
              onClick={() => go(last)}
            >
              <span className="status-dot" /> Back to live (+{last - current})
            </button>
          )}
        </div>
        <span>{summary(v.options)}</span>
      </div>
      <div className="watch-tools">
        <span>
          <Eye size={15} /> {v.spectators ?? 0} watching
        </span>
        <button
          className="text-btn"
          aria-label="Copy spectator link"
          title="Copy link to watch the game"
          onClick={() => copy(watchLink, 'Spectator link')}
        >
          {copied === watchLink ? <Check /> : <Link2 />} {copied === watchLink ? 'Copied' : 'Watch link'}
        </button>
      </div>
      {dialog}
      {disconnected.length > 0 && (
        <p role="status" className="offline-alert">
          <Circle size={8} fill="currentColor" />
          {disconnected.join(', ')} disconnected. {v.options.seconds > 0 && 'Clocks keep running.'}
        </p>
      )}
      <Moves game={g} current={v.you ? undefined : current} go={v.you ? undefined : go} />
      {!v.you && <ReviewControls current={current} last={last} go={go} />}
      <Chat v={v} send={send} />
      {v.you ? (
        <div className="actions">
          {v.draw.length > 0 && (
            <p className="detail">
              {v.draw.length} {v.draw.length === 1 ? 'player wants' : 'players want'} a draw. A human move
              cancels the offer.
            </p>
          )}
          <div className="match-actions">
            <button className="secondary" onClick={() => send({ type: 'draw', round: v.round })}>
              <Handshake />
              {draw ? 'Cancel offer' : v.draw.length ? 'Accept draw' : 'Offer draw'}
            </button>
            <button className="secondary resign" onClick={() => setConfirm(true)}>
              <Flag />
              Resign
            </button>
          </div>
        </div>
      ) : (
        <button className="text-btn leave-spectator" onClick={leave}>
          <LogOut /> Leave room
        </button>
      )}
      {confirm && (
        <Dialog title="Resign game?" close={() => setConfirm(false)} compact>
          <p>
            {v.options.players === 2 ? 'Your opponent will win.' : 'Your whole team will lose this match.'}
          </p>
          <button
            className="primary danger wide"
            onClick={() => {
              send({ type: 'resign', round: v.round })
              setConfirm(false)
            }}
          >
            Confirm resignation
          </button>
          <button className="text-btn wide" onClick={() => setConfirm(false)}>
            Keep playing
          </button>
        </Dialog>
      )}
    </section>
  )
}

export function RematchProgress({ v }: { v: View }) {
  const people = seatsFor(v.options.players).filter((s) => v.seats[s] && !v.seats[s]?.bot)
  if (!v.rematch.length) return null
  const waiting = people.filter((s) => !v.rematch.includes(s))
  const names = waiting.map((s) => (s === v.you ? 'you' : v.seats[s]!.name))
  return (
    <div className="rematch-progress" aria-live="polite">
      <div>
        <strong>Rematch {rematchCount(v)}</strong>
        <div aria-hidden="true">
          {people.map((s) => (
            <span key={s} className={v.rematch.includes(s) ? 'accepted' : ''} title={v.seats[s]!.name} />
          ))}
        </div>
      </div>
      <span>{names.length ? 'Waiting for ' + names.join(', ') : 'Waiting for everyone to reconnect.'}</span>
    </div>
  )
}

export function Finished({
  v,
  send,
  leave,
  reviewing,
  current,
  go,
  showHistory,
  analyze,
  endAnalysis,
  analysis,
}: RoomProps & {
  reviewing: boolean
  current: number
  go: (n: number) => void
  analysis?: Analysis
  showHistory: () => void
  analyze: () => void
  endAnalysis: (restore: boolean) => void
}) {
  const g = analysis?.variation?.game ?? v.game!,
    result = v.game!.result!,
    last = g.moves.length
  const voted = v.you && v.rematch.includes(v.you)
  return (
    <section className="panel finished">
      {analysis ? (
        <>
          <h2>
            <GitBranch />
            Analysis
          </h2>
          <div className="game-info">
            <strong>
              {analysis.variation
                ? analysis.variation.from
                  ? 'Variation from move ' + analysis.variation.from
                  : 'Variation from the start'
                : 'Original game'}
            </strong>
            <span>
              Step through moves or try a different move for either side. Your saved game stays intact.
            </span>
          </div>
        </>
      ) : (
        <>
          <div className="result-heading">
            <h2>
              <Trophy />
              {outcome(v)}
            </h2>
            <button type="button" aria-label="Match history" className="text-btn" onClick={showHistory}>
              <History />
              History
            </button>
          </div>
          <div className="game-info">
            <strong>
              By {reasons[result.reason]}
              {g.boards.length === 2 && result.winner !== null && result.reason !== 'resign'
                ? ' on Board ' + (result.board === 0 ? 'A' : 'B')
                : ''}
            </strong>
            <span>{ruleLine(v.options)}</span>
          </div>
        </>
      )}
      <Moves game={g} current={current} go={go} from={analysis?.variation?.from} />
      <ReviewControls current={current} last={last} go={go} />
      <div className="actions">
        {!reviewing && <RematchProgress v={v} />}
        {analysis && (
          <>
            {analysis.variation && (
              <button className="primary" onClick={() => endAnalysis(true)}>
                <RotateCcw />
                Original moves
              </button>
            )}
            <button className="secondary" onClick={() => endAnalysis(false)}>
              <X />
              Exit analysis
            </button>
          </>
        )}
        {!reviewing && v.you && (!analysis || v.rematch.length > 0) && (
          <>
            <HostClaim v={v} send={send} />
            <button
              className={voted ? 'secondary' : 'primary'}
              onClick={() => send({ type: 'rematch', round: v.round })}
            >
              <RotateCcw />
              {voted ? 'Cancel rematch' : 'Rematch'}
            </button>
          </>
        )}
        {!analysis && (
          <>
            <button className={reviewing || !v.you ? 'primary' : 'secondary'} onClick={analyze}>
              <GitBranch />
              Analyze game
            </button>
            <div className="finished-footer">
              {!reviewing && <Chat v={v} send={send} finished />}
              {!reviewing && v.host && (
                <button className="text-btn" onClick={() => send({ type: 'lobby', round: v.round })}>
                  Back to room
                </button>
              )}
              <button className="text-btn" onClick={leave}>
                <Plus />
                New game
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
