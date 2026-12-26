import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeftRight,
  CircleAlert,
  Eye,
  Maximize2,
  Minimize2,
  LoaderCircle,
  RotateCcw,
  Undo2,
  RefreshCcw,
  MousePointer2,
  X,
} from 'lucide-react'
import { Board } from './Board'
import { Takebacks } from './Takebacks'
import { analyzeFrom, startingStep, tryMove, type Analysis } from './analysis'
import { Games, Header } from './Header'
import { Lobby, Playing, Finished, Requests } from './Room'
import { Join, Setup } from './Setup'
import { defaults, play, startGame, timeLeft, variantOf, type Options, type Game } from './game/match'
import { playsBothBoards, seatBoard, seatFor, type View } from './game/room'
import {
  clickSound,
  clock,
  initial,
  palettes,
  read,
  replay,
  save,
  unlockSound,
  type Preferences,
} from './user'
import { useRoom } from './useRoom'
import { IconButton, useTime } from './ui'
import { reasons } from './results'

function BackgroundClock({ game, i, offset }: { game: Game; i: number; offset: number }) {
  const mobile = useMemo(() => matchMedia('(max-width:700px)'), [])
  const [small, setSmall] = useState(mobile.matches)
  useEffect(() => {
    const query = mobile
    const update = () => setSmall(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [mobile])
  const turn = game.boards[i].turn
  const now = useTime(offset, small)
  if (!small) return null
  const ms = timeLeft(game, i, turn, now)
  return (
    <time className={'background-time ' + turn + (ms < 10000 ? ' low' : '')} aria-label={turn + ' to move'}>
      {clock(ms)}
    </time>
  )
}

function Title({ game, i, view, expand }: { game: Game; i: number; view?: View; expand?: () => void }) {
  const o = game.options
  const seat = view ? view.you : 'aw'
  const descriptor = !seat
    ? 'Board ' + (i ? 'B' : 'A')
    : playsBothBoards(o, seat)
      ? seatFor(o.players, i, 'white') === seat
        ? 'You · White'
        : 'You · Black'
      : seatBoard(seat) === i
        ? 'Your board'
        : 'Partner’s board'
  return (
    <div className="board-title">
      <span>{i ? 'B' : 'A'}</span>
      <h2>{descriptor}</h2>
      {expand && (
        <IconButton className="expand-board" label={'Expand board ' + (i ? 'B' : 'A')} onClick={expand}>
          <Maximize2 />
        </IconButton>
      )}
    </div>
  )
}

function useStart(game: Game | undefined, offset: number) {
  const [, setTick] = useState(Date.now)
  const at = game?.started
  useEffect(() => {
    if (!at) return
    setTick(Date.now())
    const timer = window.setInterval(() => {
      const now = Date.now()
      setTick(now)
      if (now + offset >= at) window.clearInterval(timer)
    }, 50)
    return () => window.clearInterval(timer)
  }, [at, offset])
  return game && !game.result ? Math.max(0, Math.ceil((game.started - Date.now() - offset) / 1000)) : 0
}

export function App() {
  const [prefs, setPrefs] = useState<Preferences>(() => ({ ...initial, ...read('preferences', {}) }))
  const [options, configure] = useState<Options>(() => defaults(4))
  const [demo, setDemo] = useState(() => startGame(options, 0))
  const [historyOpen, setHistoryOpen] = useState(false)
  const [review, setReview] = useState<View>()
  const [study, setStudy] = useState<Analysis>()
  const [step, setStep] = useState<number>()
  const [flip, setFlip] = useState(false)
  const [mobile, showBoard] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const arena = useRef<HTMLDivElement>(null)
  function expandBoard(i: number) {
    showBoard(i)
    setExpanded(true)
  }
  useLayoutEffect(() => {
    if (expanded && matchMedia('(max-width:700px)').matches)
      arena.current?.scrollIntoView({ block: 'center', behavior: 'instant' })
  }, [expanded, mobile])
  const [joining, join] = useState(false)
  const [toast, setToast] = useState('')
  const wait = useRef<number | undefined>(undefined)
  function notice(message: string) {
    setToast(message)
    window.clearTimeout(wait.current)
    wait.current = window.setTimeout(() => setToast(''), 3000)
  }
  const conn = useRoom(prefs, notice)
  const { code, online, failed, send, offset } = conn
  const view = code ? conn.view : review
  const live = !!view?.game && !view.game.result
  const watching = live && !view?.you
  const countdown = useStart(view?.game, offset)
  const analysis = view?.game?.result ? study : undefined
  const timeline = analysis?.variation?.game ?? view?.game
  const last = timeline?.moves.length ?? 0
  const current = Math.min(last, step ?? last)
  const rewound = watching && current < last
  // A removed move no longer indexes the same position in the spectator timeline.
  useLayoutEffect(() => {
    if (watching) setStep(undefined)
  }, [watching, view?.game?.boards[0].generation, view?.game?.boards[1]?.generation])
  const game = useMemo(() => {
    if (timeline) return analysis ? analyzeFrom(timeline, current) : replay(timeline, current)
    return view ? startGame(view.options, 0) : demo
  }, [analysis, timeline, view, demo, current])
  const home = !view && !code
  const active = analysis ? !game.result : home ? !demo.result : live && !!view?.you && online && !countdown
  const settings = view?.options ?? options
  const single = game.boards.length === 1
  const [light, dark] = palettes[prefs.board] ?? palettes.Brown
  const vars = { '--square-light': light, '--square-dark': dark } as CSSProperties
  useLayoutEffect(() => {
    if (code && review) setReview(undefined)
    setStudy(undefined)
    setHistoryOpen(false)
    setStep(undefined)
    setFlip(false)
    setExpanded(false)
    showBoard(
      view?.you === 'ab' && !single && settings.players === 2 ? 1 : view?.you ? seatBoard(view.you) : 0,
    )
  }, [code, view?.round, view?.you, review, live, single])
  useEffect(() => {
    if (live) window.scrollTo(0, 0)
  }, [live])
  useEffect(() => {
    document.documentElement.classList.toggle('light', prefs.light)
    const sound = () => {
      if (prefs.sound) unlockSound()
    }
    window.addEventListener('pointerdown', sound)
    return () => window.removeEventListener('pointerdown', sound)
  }, [prefs])
  useEffect(() => {
    const yourTurn = view?.game?.boards.some((b, i) => seatFor(settings.players, i, b.turn) === view.you)
    document.title =
      (watching ? 'Spectating • ' : live && yourTurn ? 'Your move • ' : '') +
      (single ? 'Crazyhouse' : 'Bughouse') +
      (code ? ' • ' + code : ' • Play online')
  }, [code, live, single, settings, view, watching])
  function updatePrefs(p: Preferences) {
    if (code && view && p.name !== prefs.name) send({ type: 'rename', name: p.name || 'Guest' })
    setPrefs(p)
    save('preferences', p)
  }
  function reset(next = options) {
    setDemo(startGame(next, 0))
    setStep(undefined)
  }
  function change(next: Options) {
    if (
      next.players !== options.players ||
      variantOf(next) !== variantOf(options) ||
      next.capture !== options.capture ||
      next.checkmate !== options.checkmate
    ) {
      reset(next)
      setFlip(false)
    } else {
      const ms = next.seconds * 1000
      setDemo({
        ...demo,
        options: next,
        moves: demo.moves.map((m) => ({ ...m, ms })),
        boards: demo.boards.map((b) => ({ ...b, remaining: { white: ms, black: ms } })),
      })
    }
    configure(next)
  }
  function go(n: number, line = timeline) {
    setStep(watching && n >= last ? undefined : n)
    const m = line?.moves[n - 1]
    if (m) showBoard(m.board)
  }
  function analyze() {
    const original = view!.game!
    const start = startingStep(original, current)
    setStudy({ entry: current })
    go(start)
    if (start !== current) showBoard(original.result!.board)
    window.scrollTo(0, 0)
  }
  function endAnalysis(restore: boolean) {
    if (!analysis) return
    const n = restore ? analysis.variation!.from : analysis.entry
    setStudy(restore ? { entry: analysis.entry } : undefined)
    go(n, view!.game)
  }
  function move(i: number, uci: string) {
    if (!active) return
    if (analysis) {
      const recorded = timeline?.moves[current]
      if (recorded?.board === i && recorded.uci === uci) go(current + 1)
      else {
        const line = tryMove(game, i, uci)
        if (!line) return
        const from = Math.min(current, analysis.variation?.from ?? current)
        setStudy({ ...analysis, variation: { from, game: line } })
        go(current + 1, line)
      }
      if (prefs.sound) clickSound()
    } else if (home) {
      setDemo((before) => {
        const g = structuredClone(before)
        // A practice move does not consume or earn time.
        g.options = { ...g.options, increment: 0 }
        if (!play(g, i, uci, 0)) return before
        g.options = before.options
        return g
      })
      if (prefs.sound) clickSound()
    } else if (view?.game) {
      send({
        type: 'move',
        board: i,
        ply: game.boards[i].ply,
        generation: game.boards[i].generation,
        uci,
        round: view.round,
      })
    }
  }
  function homePage() {
    if (code) conn.leave()
    setReview(undefined)
    setStudy(undefined)
    setStep(undefined)
    reset()
    window.scrollTo(0, 0)
  }
  function undo() {
    const copy = replay({ ...demo, options: { ...options, increment: 0 } }, demo.moves.length - 1)
    copy.options = options
    setDemo(copy)
  }
  const roomProps = view ? { v: view, send, leave: homePage } : undefined
  return (
    <div className="site" style={vars}>
      <Header
        prefs={prefs}
        change={updatePrefs}
        reviewing={!!review}
        inGame={!!code && !view?.game?.result}
        play={() => {
          if (review) homePage()
          else window.scrollTo({ top: 0, behavior: 'smooth' })
        }}
        showHistory={() => setHistoryOpen(true)}
      />
      {historyOpen && !live && (
        <Games
          close={() => setHistoryOpen(false)}
          review={(v) => {
            setHistoryOpen(false)
            setStudy(undefined)
            setStep(undefined)
            if (!code || v.game?.started !== conn.view?.game?.started) {
              if (code) conn.leave()
              setReview(v)
            }
            window.scrollTo(0, 0)
          }}
        />
      )}
      <main
        className={
          'workspace' +
          (single ? ' solo' : '') +
          (home ? ' home' : '') +
          (home && expanded && !single ? ' expanded' : '') +
          (view && !view.game ? ' waiting' : '')
        }
      >
        <div className="arena" ref={arena}>
          {!single && (
            <div className="mobile-tabs">
              {game.boards.map((b, i) => {
                const turn = live && view?.you === seatFor(settings.players, i, b.turn)
                return (
                  <button
                    key={i}
                    aria-label={'Board ' + (i === 0 ? 'A' : 'B')}
                    aria-pressed={mobile === i}
                    className={
                      live &&
                      mobile !== i &&
                      view?.takebacks?.some((t) => t.board === i && t.to === view.you)
                        ? 'incoming-takeback'
                        : ''
                    }
                    onClick={() => showBoard(i)}
                  >
                    <span>{i === 0 ? 'Board A' : 'Board B'}</span>
                    {turn && <b>Your turn</b>}
                    {live && !rewound && mobile !== i && !!game.options.seconds && (
                      <BackgroundClock game={game} i={i} offset={offset} />
                    )}
                  </button>
                )
              })}
              {home && expanded && (
                <IconButton
                  className="collapse-board"
                  label="Show both boards"
                  onClick={() => setExpanded(false)}
                >
                  <Minimize2 />
                </IconButton>
              )}
            </div>
          )}
          <div className="boards">
            {game.boards.map((_, i) => (
              <div
                className={'board-stack' + (mobile === i ? ' visible' : '')}
                key={i + '-' + (code || 'demo') + '-' + (view?.round || 0) + '-' + (single ? 'c' : 'b')}
              >
                {!single && (
                  <Title view={view} i={i} game={game} expand={home ? () => expandBoard(i) : undefined} />
                )}
                <Board
                  key={view?.game?.boards[i]?.generation ?? 0}
                  i={i}
                  prefs={prefs}
                  game={game}
                  flipped={flip}
                  live={live && !rewound}
                  view={view}
                  active={active}
                  analysis={!!analysis}
                  offset={offset}
                  revision={conn.revision}
                  onMove={(uci) => move(i, uci)}
                  onPremove={(ply, uci) =>
                    !!view?.you &&
                    live &&
                    online &&
                    send({
                      type: 'premove',
                      board: i,
                      ply,
                      generation: game.boards[i].generation,
                      uci,
                      round: view.round,
                    })
                  }
                />
                {countdown > 0 && (
                  <div className="countdown">
                    <span>{countdown}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="board-tools">
            {home ? (
              <div className="practice-label">
                {demo.result ? (
                  <strong>
                    {demo.result.winner === null ? 'Draw' : 'Game over'} by {reasons[demo.result.reason]}
                  </strong>
                ) : (
                  <>
                    <MousePointer2 />
                    {demo.moves.length
                      ? demo.moves.at(-1)?.san + ' · Practice'
                      : single
                        ? 'Try a move on the board'
                        : 'Try a move on either board'}
                  </>
                )}
              </div>
            ) : (
              <div className="practice-label">
                {analysis ? (
                  game.result ? (
                    reasons[game.result.reason]
                  ) : (
                    'Analysis · ' + current + ' / ' + last
                  )
                ) : review ? (
                  'Game review'
                ) : watching && online ? (
                  rewound ? (
                    <button className="resume-live" aria-label="Resume live game" onClick={() => go(last)}>
                      <Eye size={15} /> Back to live
                    </button>
                  ) : (
                    <>
                      <Eye />
                      Spectating
                    </>
                  )
                ) : (
                  code && (
                    <>
                      <span
                        className={'status-dot' + (online ? '' : ' reconnect')}
                        title={online ? 'Connected' : 'Reconnecting…'}
                      />
                      {view?.you && live && online ? (
                        <Takebacks v={view} send={send} mobile={mobile} />
                      ) : (
                        <span className="network-label">{online ? 'Connected' : 'Reconnecting…'}</span>
                      )}
                    </>
                  )
                )}
              </div>
            )}
            {view && live && online && <Requests v={view} send={send} notice={notice} />}
            <div>
              <button
                className="text-btn"
                aria-label="Flip boards"
                title="Flip boards"
                onClick={() => setFlip(!flip)}
              >
                <ArrowLeftRight />
                <span>Flip</span>
              </button>
              {!home && (view?.game?.result || watching) && (
                <div className="mobile-review">
                  <button
                    className="text-btn"
                    disabled={!current}
                    aria-label="Step back"
                    onClick={() => go(current - 1)}
                  >
                    <Undo2 />
                  </button>
                  <button
                    className="text-btn"
                    disabled={current === last}
                    aria-label="Step forward"
                    onClick={() => go(current + 1)}
                  >
                    <Undo2 />
                  </button>
                </div>
              )}
              {home && (
                <>
                  <button
                    className="text-btn"
                    aria-label="Undo move"
                    title="Undo move"
                    onClick={undo}
                    disabled={!demo.moves.length}
                  >
                    <Undo2 />
                    <span>Undo</span>
                  </button>
                  <button
                    className="text-btn"
                    aria-label="Reset boards"
                    title="Reset boards"
                    onClick={() => reset()}
                    disabled={!demo.moves.length}
                  >
                    <RotateCcw />
                    <span>Reset</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        {home ? (
          <Setup
            recent={conn.recent}
            rejoin={(id) => conn.open(undefined, id)}
            dismiss={conn.dismissRecent}
            options={options}
            change={change}
            create={() => {
              reset()
              conn.open(options)
            }}
            join={() => join(true)}
          />
        ) : failed ? (
          <section className="panel lost">
            <CircleAlert />
            <h2>Room unavailable</h2>
            <p>{failed}</p>
            <button className="primary" onClick={conn.retry}>
              <RefreshCcw />
              Retry
            </button>
            <button className="text-btn" onClick={homePage}>
              Back to play
            </button>
          </section>
        ) : !view || !roomProps ? (
          <section className="panel lost">
            <LoaderCircle className="spin" />
            <h2>Connecting…</h2>
            <button className="text-btn" onClick={homePage}>
              Cancel
            </button>
          </section>
        ) : !view.game ? (
          <Lobby {...roomProps} code={code} notice={notice} watch={conn.watch} />
        ) : view.game.result ? (
          <Finished
            {...roomProps}
            reviewing={!!review}
            current={current}
            go={go}
            showHistory={() => setHistoryOpen(true)}
            analysis={analysis}
            analyze={analyze}
            endAnalysis={endAnalysis}
          />
        ) : (
          <Playing {...roomProps} key={view.round} code={code} notice={notice} go={go} current={current} />
        )}
      </main>
      {joining && (
        <Join
          close={() => join(false)}
          join={(id, watch) => {
            join(false)
            conn.open(undefined, id, watch)
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
          <IconButton label="Dismiss" onClick={() => setToast('')}>
            <X size={14} />
          </IconButton>
        </div>
      )}
      {code && view && !online && !failed && (
        <div className="toast" role="status">
          <LoaderCircle className="spin" />
          Reconnecting to room…
        </div>
      )}
    </div>
  )
}
