import { useCallback, useEffect, useRef, useState } from 'react'
import type { Options } from './game/match'
import { pocketRoles } from './game/rules'
import { rematchCount, seatTitle, roomTTL, type Command, type View } from './game/room'
import { clickSound, freshCode, parseCode, read, record, save, type Preferences } from './user'

const endpoint = import.meta.env.VITE_ROOMS || 'wss://bughouse-rooms.devinkancherlaawesome-bbc.workers.dev'
const fromHash = () => (/^#(?:room|watch)\//i.test(location.hash) ? parseCode(location.hash) : '')
const watchLink = () => /^#watch\//i.test(location.hash)

export interface RecentRoom {
  code: string
  inGame: boolean
  expires: number
}

function recentRoom(): RecentRoom | undefined {
  const saved = read<RecentRoom | null>('recent', null)
  if (
    saved &&
    typeof saved.code === 'string' &&
    parseCode(saved.code) === saved.code &&
    saved.expires > Date.now()
  )
    return saved
}

function forget(code: string) {
  if (recentRoom()?.code === code) save('recent', null)
}

function identify(room: string) {
  const id = 'session.' + room
  const key = read(id, '') || crypto.randomUUID()
  save(id, key)
  return key
}

export function useRoom(prefs: Preferences, notice: (s: string) => void) {
  const [code, setCode] = useState(fromHash)
  const [watch, setWatch] = useState(watchLink)
  const [view, setView] = useState<View>()
  const [recent, setRecent] = useState(recentRoom)
  const [online, setOnline] = useState(false)
  const [failed, setFailed] = useState('')
  const [offset, setOffset] = useState(0)
  const [revision, setRevision] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const ws = useRef<WebSocket | null>(null)
  const dismissedTakeback = useRef('')
  const alias = useRef('Guest')
  const creating = useRef<Options | undefined>(undefined)
  const refs = useRef({ prefs, notice })
  refs.current = { prefs, notice }

  useEffect(() => {
    const change = () => {
      creating.current = undefined
      setFailed('')
      setCode(fromHash())
      setWatch(watchLink())
      setAttempt((n) => n + 1)
      setView(undefined)
      setRecent(recentRoom())
    }
    const refresh = () => setRecent(recentRoom())
    window.addEventListener('storage', refresh)
    window.addEventListener('hashchange', change)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('hashchange', change)
    }
  }, [])

  useEffect(() => {
    if (!code) return
    let disposed = false,
      failures = 0,
      ever = false
    let previous: View | undefined, retry: number | undefined
    let timeout: number | undefined
    const key = watch ? crypto.randomUUID() : identify(code)
    alias.current =
      'Guest ' + String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, '0')
    const connect = () => {
      window.clearTimeout(retry)
      const socket = new WebSocket(endpoint + '/v1/' + code)
      ws.current = socket
      let ready = false,
        fatal = false
      timeout = window.setTimeout(() => {
        if (!ready) socket.close()
      }, 10000)
      socket.onopen = () => {
        if (disposed) return socket.close()
        socket.send(
          JSON.stringify({
            type: 'hello',
            twoBoardDuel: true,
            watch,
            key,
            name: refs.current.prefs.name || alias.current,
            create: creating.current,
          }),
        )
        socket.send(JSON.stringify({ type: 'sync', t: Date.now() }))
      }
      socket.onmessage = (e) => {
        if (disposed || socket !== ws.current) return
        const last = Date.now()
        if (e.data === 'pong') return
        const msg = JSON.parse(e.data)
        if (msg.type === 'missing') {
          fatal = true
          if (!watch) forget(code)
          setFailed(msg.message)
          setOnline(false)
          socket.close()
        } else if (msg.type === 'error') {
          refs.current.notice(msg.message)
          setRevision((t) => t + 1)
        } else if (msg.type === 'sync') {
          if (last - msg.t < 3000) setOffset(Math.round(msg.now - (msg.t + last) / 2))
        } else if (msg.type === 'state') {
          window.clearTimeout(timeout)
          const next: View = msg.room
          if (!ready) setOffset(msg.now - last)
          if (next.you && !next.game?.result) {
            // Keep the most recent seat, never a room opened as a spectator.
            const saved = recentRoom()
            if (
              !ready ||
              previous?.you !== next.you ||
              !!previous?.game !== !!next.game ||
              previous?.round !== next.round ||
              (saved?.code === code && saved.expires < last + roomTTL - 60000)
            ) {
              save('recent', { code, inGame: !!next.game, expires: last + roomTTL } satisfies RecentRoom)
            }
          } else if (!watch) forget(code)
          if (next.game?.result && next.you && (!previous?.game?.result || next.round !== previous.round))
            record(next)
          if (
            ready &&
            refs.current.prefs.sound &&
            next.game &&
            next.game.moves.length > (previous?.game?.moves.length ?? 0)
          ) {
            clickSound(next.game.moves.at(-1)?.san.includes('x'))
          }
          if (ready && previous?.game && next.game && !next.game.result && previous.round === next.round) {
            for (const [i, board] of next.game.boards.entries()) {
              const before = previous.game.boards[i]
              const where = next.game.boards.length === 1 ? '' : ' · Board ' + (i ? 'B' : 'A')
              const was = previous.takebacks?.find((t) => t.board === i)
              const offer = next.takebacks?.find((t) => t.board === i)
              if (board.generation !== before.generation) refs.current.notice('Takeback accepted' + where)
              else if (offer && offer.id !== was?.id && offer.to === next.you)
                refs.current.notice(next.seats[offer.from]!.name + ' requested a takeback' + where)
              else if (was && !offer && was.id !== dismissedTakeback.current) {
                const changed = previous.game.moves.length !== next.game.moves.length
                const offline = !next.seats[was.from]?.online || !next.seats[was.to]?.online
                const reason =
                  changed && board.ply === before.ply
                    ? 'The other board needs this capture'
                    : changed || offline
                      ? 'Takeback expired'
                      : was.from === next.you
                        ? 'Takeback declined'
                        : 'Takeback canceled'
                refs.current.notice(reason + where)
              }
            }
          }
          if (ready && previous && next.you) {
            if (!next.game && next.swap?.to === next.you && previous.swap?.id !== next.swap.id) {
              refs.current.notice(next.seats[next.swap.from]!.name + ' wants to swap seats')
            } else if (!next.game && previous.you && next.you !== previous.you) {
              refs.current.notice('Your seat · ' + seatTitle(next.you, next.options))
            } else if (!next.game && previous.swap && !next.swap) {
              refs.current.notice('Seat swap canceled')
            }
            if (next.game?.result && next.round === previous.round) {
              const voted = next.rematch.find((s) => !previous!.rematch.includes(s))
              const withdrawn = previous.rematch.find((s) => !next.rematch.includes(s))
              if (voted && voted !== next.you)
                refs.current.notice(
                  next.seats[voted]!.name + ' requested a rematch · ' + rematchCount(next),
                )
              if (withdrawn && withdrawn !== next.you)
                refs.current.notice(
                  next.seats[withdrawn]!.name + ' canceled · Rematch ' + rematchCount(next),
                )
              if (withdrawn === next.you)
                refs.current.notice('Rematch vote canceled · ' + rematchCount(next))
            } else if (previous.game?.result && next.game && next.round !== previous.round)
              refs.current.notice('Rematch starting')
          }
          const latest = next.messages.at(-1)
          if (
            ready &&
            latest &&
            next.you &&
            latest.from !== next.you &&
            !next.game?.result &&
            previous?.round === next.round &&
            latest.at !== previous.messages.at(-1)?.at &&
            next.options.players !== 2
          ) {
            const role = pocketRoles.find((r) => latest.text === 'Need a ' + r)
            if (role) refs.current.notice('Partner requested a ' + role)
            else if (
              matchMedia('(max-width: 964px)').matches ||
              ['Sit', 'Go', 'Trade', 'No trades'].includes(latest.text)
            )
              refs.current.notice('Partner · ' + latest.text)
          }
          ready = true
          ever = true
          creating.current = undefined
          failures = 0
          setFailed('')
          setOnline(true)
          setView(next)
          previous = next
        }
      }
      socket.onclose = () => {
        if (disposed || socket !== ws.current) return
        window.clearTimeout(timeout)
        setOnline(false)
        if (fatal) return
        if (++failures >= 4 && !ever) {
          setFailed('Could not connect to the game server. Check your connection and try again.')
          return
        }
        retry = window.setTimeout(connect, Math.min(8000, 500 * 2 ** Math.min(4, failures - 1)))
      }
      socket.onerror = () => socket.close()
    }
    // The platform answers "ping" while a room is hibernating. Only resync
    // time when a tab regains focus or the connection is first established.
    const heartbeat = () => {
      if (ws.current?.readyState !== WebSocket.OPEN) return
      const socket = ws.current
      let pong = false
      socket.addEventListener(
        'message',
        () => {
          pong = true
        },
        { once: true },
      )
      socket.send('ping')
      window.setTimeout(() => {
        if (!disposed && !pong && socket === ws.current && document.visibilityState !== 'hidden')
          socket.close()
      }, 9000)
    }
    const resume = () => {
      if (document.visibilityState === 'visible' && ws.current?.readyState === WebSocket.OPEN) {
        ws.current.send(JSON.stringify({ type: 'sync', t: Date.now() }))
        heartbeat()
      }
    }
    connect()
    const keepAlive = window.setInterval(heartbeat, 20000)
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    return () => {
      disposed = true
      window.clearTimeout(retry)
      window.clearTimeout(timeout)
      window.clearInterval(keepAlive)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
      ws.current?.close()
      ws.current = null
      setOnline(false)
    }
  }, [code, watch, attempt])

  const send = useCallback((cmd: Command) => {
    if (ws.current?.readyState !== WebSocket.OPEN) {
      refs.current.notice('Reconnecting to the room…')
      setRevision((t) => t + 1)
      return false
    }
    if (cmd.type === 'answerTakeback' && !cmd.accept) dismissedTakeback.current = cmd.id
    const packet = cmd.type === 'sit' ? { ...cmd, name: refs.current.prefs.name || alias.current } : cmd
    ws.current.send(JSON.stringify(packet))
    return true
  }, [])

  function open(options?: Options, joinCode?: string, watchOnly = false) {
    const id = joinCode || freshCode()
    creating.current = options
    setView(undefined)
    setFailed('')
    setCode(id)
    setWatch(watchOnly)
    history.pushState(null, '', (watchOnly ? '#watch/' : '#room/') + id)
    window.scrollTo(0, 0)
  }
  function leave() {
    if (online && view?.you && !view.game) {
      send({ type: 'leave' })
      forget(code)
    }
    setRecent(recentRoom())
    creating.current = undefined
    setOnline(false)
    setCode('')
    setWatch(false)
    setView(undefined)
    setFailed('')
    history.replaceState(null, '', location.pathname)
    window.scrollTo(0, 0)
  }
  function retry() {
    setFailed('')
    setAttempt((a) => a + 1)
  }
  function dismissRecent() {
    if (recent) forget(recent.code)
    setRecent(undefined)
  }
  return {
    view,
    code,
    watch,
    online,
    failed,
    offset,
    revision,
    open,
    leave,
    send,
    retry,
    recent,
    dismissRecent,
  }
}
export type Connection = ReturnType<typeof useRoom>
