import { DurableObject } from 'cloudflare:workers'
import { validOptions, variantOf } from '../src/game/match'
import {
  act,
  cleanName,
  createRoom,
  disconnect,
  nextWake,
  rejoin,
  snapshot,
  wake,
  type Command,
  type Guest,
  type Room,
} from '../src/game/room'

const origin = 'https://dev1niscool.github.io'

export default {
  async fetch(request, _env, ctx) {
    const { pathname } = new URL(request.url)
    if (pathname === '/health')
      return Response.json({ status: 'ok', protocol: 1 }, { headers: { 'cache-control': 'no-store' } })
    const code = pathname.match(/^\/v1\/([A-HJ-NP-Z2-9]{8})$/)?.[1]
    if (!code) return new Response('Unknown room path', { status: 404 })
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket')
      return new Response('Use a WebSocket', { status: 426 })
    const source = request.headers.get('origin') || ''
    if (source !== origin && !/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(source))
      return new Response('Origin not allowed', { status: 403 })
    return ctx.exports.GameRoom.getByName(code).fetch(request)
  },
} satisfies ExportedHandler<Env>

interface Session {
  guest?: Guest
  watch?: boolean
  publicPosts?: number[]
  window: number
  count: number
}

function send(ws: WebSocket, data: object) {
  try {
    ws.send(JSON.stringify(data))
  } catch {
    /* browser closed mid-broadcast */
  }
}
function error(ws: WebSocket, message: string) {
  send(ws, { type: 'error', message })
}
function end(ws: WebSocket, message: string) {
  send(ws, { type: 'missing', message })
  ws.close(4004, 'Unavailable')
}
const userKey = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

// A spectator joining or leaving never changes whether computers play.
// Timed games keep running offline. Untimed games sleep without players.
function computersActive(r: Room, online: Set<string>) {
  return r.options.seconds > 0 || Object.values(r.seats).some((p) => !p.bot && online.has(p.key))
}

export class GameRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }
  fetch() {
    if (this.ctx.getWebSockets().length >= 24) return new Response('Room full', { status: 429 })
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({ window: Date.now(), count: 0 } satisfies Session)
    return new Response(null, { status: 101, webSocket: client })
  }

  private participants(exclude?: WebSocket) {
    const current = new Map<WebSocket, Guest>()
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === exclude || socket.readyState !== WebSocket.OPEN) continue
      const session: Session | null = socket.deserializeAttachment()
      if (session?.guest) current.set(socket, session.guest)
    }
    return { current, online: new Set(Array.from(current.values(), (v) => v.key)) }
  }

  private schedule(r: Room, occupied: boolean) {
    this.ctx.waitUntil(this.ctx.storage.setAlarm(Math.max(Date.now() + 30, nextWake(r, occupied))))
  }

  // The SQLite read, mutation and persistence run without intervening awaits.
  // Both boards share this boundary, so a transfer never races a reply.
  private publish(r: Room, changed: boolean, exclude?: WebSocket, chatOnly = false) {
    const { current, online } = this.participants(exclude)
    if (changed) this.ctx.storage.kv.put('room', r)
    this.schedule(r, computersActive(r, online))
    const now = Date.now()
    for (const [ws, p] of current) {
      const room = snapshot(r, p.key, online)
      // A chat-only update is delivered only to browsers in that conversation.
      if (chatOnly && room.messages.at(-1) !== r.messages.at(-1)) continue
      send(ws, { type: 'state', now, room })
    }
  }

  webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const now = Date.now()
    const session: Session = ws.deserializeAttachment()
    if (typeof data !== 'string' || data.length > 2048) return ws.close(1009, 'Message too large')
    if (now - session.window >= 1000) {
      session.window = now
      session.count = 0
    }
    if (++session.count > 25) return ws.close(4008, 'Too many messages')
    ws.serializeAttachment(session)
    let packet
    try {
      packet = JSON.parse(data)
    } catch {
      return error(ws, 'Invalid message.')
    }
    if (!packet || typeof packet.type !== 'string') return error(ws, 'Invalid action.')
    if (packet.type === 'sync' && Number.isSafeInteger(packet.t))
      return send(ws, { type: 'sync', now, t: packet.t })
    let room = this.ctx.storage.kv.get<Room>('room')
    if (room && room.expires <= now) return this.expire()
    if (!session.guest) {
      if (packet.type !== 'hello' || typeof packet.key !== 'string' || !userKey.test(packet.key))
        return end(ws, 'Invalid session.')
      // Watch links never inherit a saved seat, even in another tab of a player.
      session.watch = packet.watch === true
      const guest = {
        key: session.watch ? crypto.randomUUID() : packet.key,
        name: cleanName(packet.name) || 'Guest',
      }
      let created = false
      if (!room) {
        if (session.watch || !validOptions(packet.create)) return end(ws, 'Room not found or expired.')
        room = createRoom(packet.create, guest, now)
        created = true
      } else if (packet.create && room.host !== guest.key)
        return end(ws, 'This code is in use. Please create a new room.')
      // An already open first-release tab identifies any pair as Crazyhouse.
      if (
        room.options.players === 2 &&
        variantOf(room.options) === 'bughouse' &&
        packet.twoBoardDuel !== true
      )
        return end(ws, 'Refresh the page to play two-player Bughouse.')
      // Reserve a connection for each player to reconnect during a match.
      if (room.game) {
        const { online } = this.participants()
        const view = snapshot(room, guest.key, online)
        if (!view.you && (view.spectators ?? 0) >= 20)
          return end(ws, 'All spectator spots are taken. Try again later.')
      }
      session.guest = guest
      ws.serializeAttachment(session)
      const { online } = this.participants()
      this.publish(
        room,
        created || rejoin(room, online, now) || wake(room, now, computersActive(room, online)),
      )
      return
    }
    if (!room) return end(ws, 'Room expired.')
    if (
      packet.type === 'rename' &&
      cleanName(packet.name) &&
      !Object.values(room.seats).some((p) => p.key === session.guest!.key)
    ) {
      session.guest.name = cleanName(packet.name)
      ws.serializeAttachment(session)
      return
    }
    if (session.watch && packet.type !== 'allChat')
      return error(ws, 'Spectators can only watch and use Everyone chat.')
    if (packet.type === 'allChat') {
      const recent = (session.publicPosts ?? []).filter((t) => now - t < 5000)
      if (recent.length >= 5) return error(ws, 'Please wait a moment before sending more messages.')
      session.publicPosts = [...recent, now]
      ws.serializeAttachment(session)
    }
    const finished = !!room.game?.result
    const plyCount = room.game?.moves.length
    const problem = act(room, session.guest, packet as Command, this.participants().online, now)
    if (problem) return error(ws, problem)
    // Queueing or canceling is private. Broadcast only if the packet
    // crossed an opponent's move or the clock expired in the meantime.
    if (packet.type === 'premove' && !room.game?.result && room.game?.moves.length === plyCount) {
      this.ctx.storage.kv.put('room', room)
      return
    }
    if (packet.type === 'rename' && cleanName(packet.name)) {
      session.guest.name = cleanName(packet.name)
      ws.serializeAttachment(session)
    }
    this.publish(room, true, undefined, packet.type === 'chat' && (finished || !room.game?.result))
  }

  webSocketClose(ws: WebSocket, code: number) {
    if (code !== 1006 && ws.readyState !== WebSocket.CLOSED) ws.close(1000, 'Closed')
    const room = this.ctx.storage.kv.get<Room>('room')
    if (room) {
      const key = (ws.deserializeAttachment() as Session | null)?.guest?.key
      const changed = !!key && !this.participants(ws).online.has(key) && disconnect(room, key)
      this.publish(room, changed, ws)
    }
  }

  webSocketError(ws: WebSocket) {
    ws.close(1011, 'Connection error')
  }

  private expire() {
    this.ctx.storage.kv.delete('room')
    for (const ws of this.ctx.getWebSockets()) end(ws, 'Room expired.')
  }

  alarm() {
    const r = this.ctx.storage.kv.get<Room>('room')
    if (!r) return
    const now = Date.now()
    if (now >= r.expires) return this.expire()
    const occupied = computersActive(r, this.participants().online)
    if (wake(r, now, occupied)) this.publish(r, true)
    else this.schedule(r, occupied)
  }
}
