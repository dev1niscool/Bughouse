import type { Game, Options } from './game/match'
import { startGame, play, validOptions, variantOf } from './game/match'
import type { View } from './game/room'

export function read<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem('bughouse.' + key)
    return value ? (JSON.parse(value) as T) : fallback
  } catch {
    return fallback
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem('bughouse.' + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
export const palettes = {
  Brown: ['#f0d9b5', '#b58863'],
  Green: ['#edeed1', '#81a06a'],
  Blue: ['#dbe4ed', '#7c99b6'],
  Gray: ['#dedede', '#979797'],
}
export interface Preferences {
  name: string
  board: keyof typeof palettes
  light: boolean
  coords: boolean
  hints: boolean
  sound: boolean
  premoves: boolean
  queen: boolean
}
export const initial: Preferences = {
  name: '',
  board: 'Brown',
  light: false,
  coords: true,
  hints: true,
  sound: true,
  premoves: true,
  queen: false,
}
export function freshCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => letters[n % 32]).join('')
}
export function parseCode(input: string) {
  const code = input
    .trim()
    .split(/#(?:room|watch)\//i)
    .at(-1)!
    .replace(/[-\s]/g, '')
    .toUpperCase()
  return /^[A-HJ-NP-Z2-9]{8}$/.test(code) ? code : ''
}
export const variant = (options: Options) =>
  variantOf(options) === 'crazyhouse' ? 'Crazyhouse' : 'Bughouse'
export function minutes(t: number) {
  return t === 15 ? '¼' : t === 30 ? '½' : t === 45 ? '¾' : (t / 60).toString()
}
export function speed(o: Options) {
  return o.seconds ? minutes(o.seconds) + ' + ' + o.increment : 'Unlimited'
}
export function clock(ms: number) {
  if (ms < 10000)
    return (
      '0:' +
      Math.floor(ms / 1000)
        .toString()
        .padStart(2, '0') +
      '.' +
      Math.floor((ms % 1000) / 100)
    )
  const seconds = Math.ceil(ms / 1000)
  return (
    Math.floor(seconds / 60)
      .toString()
      .padStart(2, '0') +
    ':' +
    (seconds % 60).toString().padStart(2, '0')
  )
}
let temporary: View[] | undefined
export function historyEntries(): View[] {
  const games = temporary ?? read<unknown>('history', [])
  if (!Array.isArray(games)) return []
  // A damaged entry should not prevent the current match from ending.
  return games
    .filter(
      (v: View) =>
        v?.game?.result &&
        v.seats &&
        validOptions(v.options) &&
        Array.isArray(v.game.moves) &&
        Array.isArray(v.game.boards) &&
        v.game.boards.length > 0,
    )
    .slice(0, 30)
}
export function temporaryHistory() {
  return temporary !== undefined
}
export function clearHistory() {
  temporary = undefined
  try {
    localStorage.removeItem('bughouse.history')
    return true
  } catch {
    return false
  }
}
export function record(view: View) {
  if (!view.game?.result || !view.you) return
  const games = historyEntries()
  const entry = { ...view, messages: [], everyone: [], spectators: 0, draw: [], rematch: [] }
  const next = [entry, ...games.filter((h) => h.game!.started !== entry.game!.started)].slice(0, 30)
  // Preserve a reviewable copy if storage is unavailable or full. Never
  // remove a previously saved game to recover from a failed write.
  temporary = save('history', next) ? undefined : next
}
export function replay(g: Game, n: number) {
  if (n >= g.moves.length) return g
  const copy = startGame(g.options, g.started)
  for (const m of g.moves.slice(0, n)) {
    const b = copy.boards[m.board]
    const elapsed = g.options.seconds ? b.remaining[b.turn] + g.options.increment * 1000 - m.ms : 0
    play(copy, m.board, m.uci, b.since + elapsed)
  }
  return copy
}

// Short percussive clicks, synthesized on the device after user interaction.
let audio: AudioContext | undefined
export function unlockSound() {
  if (!window.AudioContext) return
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume().catch(() => {})
  } catch {
    /* Browsers can deny audio in private tabs. */
  }
}
export function clickSound(capture = false) {
  if (audio?.state !== 'running') return
  const ctx = audio,
    t = ctx.currentTime
  const samples = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.08), ctx.sampleRate)
  const data = samples.getChannelData(0)
  let a = 0,
    b = 0
  for (let i = 0; i < data.length; i++) {
    a = 0.55 * a + 0.45 * (2 * Math.random() - 1)
    b = 0.65 * b + 0.35 * a
    const x = i / ctx.sampleRate
    data[i] = (0.55 * b + 0.22 * Math.sin(x * (capture ? 2300 : 3550))) * Math.exp(-x * 65)
  }
  const strike = ctx.createBufferSource()
  strike.buffer = samples
  strike.connect(ctx.destination)
  strike.start(t)
}
