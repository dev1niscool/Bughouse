import { useCallback, useEffect, useRef, useState } from 'react'
import type { Options } from './game/match'
import type { Command, View } from './game/room'
import { clickSound, freshCode, parseCode, read, record, save, type Preferences } from './user'

const endpoint = import.meta.env.VITE_ROOMS || 'wss://bughouse-rooms.devinkancherlaawesome-bbc.workers.dev'
const fromHash = () => (location.hash.startsWith('#room/') ? parseCode(location.hash) : '')

function identify(room: string) {
  const id = 'session.' + room
  const key = read(id, '') || crypto.randomUUID()
  save(id, key)
  return key
}

export function useRoom(prefs: Preferences, notice: (s: string) => void) {
  const [code, setCode] = useState(fromHash)
  const [view, setView] = useState<View>()
  const [online, setOnline] = useState(false)
  const [failed, setFailed] = useState('')
  const [offset, setOffset] = useState(0)
  const [revision, setRevision] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const ws = useRef<WebSocket | null>(null)
  const creating = useRef<Options | undefined>(undefined)
  const refs = useRef({ prefs, notice })
  refs.current = { prefs, notice }

  useEffect(() => {
    const change = () => {
      creating.current = undefined
      setFailed('')
      setCode(fromHash())
      setView(undefined)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])

  useEffect(() => {
    if (!code) return
    let disposed = false,
      failures = 0,
      ever = false
    let previous: View | undefined, retry: number | undefined
    let timeout: number | undefined
    const key = identify(code)
    const guestName =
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
            key,
            name: refs.current.prefs.name || guestName,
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
  }, [code, attempt])

  const send = useCallback((cmd: Command) => {
    if (ws.current?.readyState !== WebSocket.OPEN) {
      refs.current.notice('Reconnecting to the room…')
      setRevision((t) => t + 1)
      return false
    }
    ws.current.send(JSON.stringify(cmd))
    return true
  }, [])

  function open(options?: Options, joinCode?: string) {
    const id = joinCode || freshCode()
    creating.current = options
    setView(undefined)
    setFailed('')
    setCode(id)
    history.pushState(null, '', '#room/' + id)
    window.scrollTo(0, 0)
  }
  function leave() {
    if (online && view?.you && !view.game) send({ type: 'leave' })
    creating.current = undefined
    setOnline(false)
    setCode('')
    setView(undefined)
    setFailed('')
    history.replaceState(null, '', location.pathname)
    window.scrollTo(0, 0)
  }
  function retry() {
    setFailed('')
    setAttempt((a) => a + 1)
  }
  return { view, code, online, failed, offset, revision, open, leave, send, retry }
}
export type Connection = ReturnType<typeof useRoom>
