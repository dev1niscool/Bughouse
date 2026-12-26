import { useState } from 'react'
import {
  Check,
  ChessKnight,
  Layers2,
  LogIn,
  Plus,
  SlidersHorizontal,
  Swords,
  X,
  RotateCcw,
} from 'lucide-react'
import { defaults, validOptions, variantOf, type Options } from './game/match'
import { minutes, parseCode } from './user'
import { Dialog, Switch, IconButton } from './ui'
import type { RecentRoom } from './useRoom'

const presets = [
  [60, 0],
  [180, 0],
  [180, 2],
  [300, 0],
  [300, 3],
]

export function Join({ close, join }: { close: () => void; join: (id: string, watch: boolean) => void }) {
  const [value, set] = useState('')
  const [error, warn] = useState(false)
  return (
    <Dialog title="Join room" close={close} compact>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const id = parseCode(value)
          if (id) join(id, /#watch\//i.test(value))
          else warn(true)
        }}
      >
        <label className="field">
          Room code or link
          <input
            data-focus
            type="text"
            spellCheck={false}
            placeholder="Enter code or paste invite link"
            autoComplete="off"
            value={value}
            onChange={(e) => {
              set(e.target.value)
              warn(false)
            }}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            Enter the eight characters from your invite.
          </p>
        )}
        <button className="primary wide">
          <LogIn />
          Join
        </button>
      </form>
    </Dialog>
  )
}

function CustomTime({
  close,
  options,
  change,
}: {
  close: () => void
  options: Options
  change: (o: Options) => void
}) {
  const [base, setBase] = useState(String(options.seconds / 60 || 3))
  const [increment, setInc] = useState(String(options.increment))
  const [unlimited, setUnlimited] = useState(options.seconds === 0)
  const next = {
    ...options,
    seconds: unlimited ? 0 : Math.round(+base * 60),
    increment: unlimited ? 0 : Number(increment),
  }
  const valid = validOptions(next)
  return (
    <Dialog title="Custom time" close={close} compact>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) {
            change(next)
            close()
          }
        }}
      >
        <div className="time-fields">
          <label className="field">
            Minutes per side
            <input
              data-focus
              type="number"
              inputMode="decimal"
              required
              disabled={unlimited}
              min={0.25}
              max={60}
              step={0.25}
              value={base}
              onChange={(e) => setBase(e.target.value)}
            />
          </label>
          <label className="field">
            Increment in seconds
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={60}
              step={1}
              required
              disabled={unlimited}
              value={increment}
              onChange={(e) => setInc(e.target.value)}
            />
          </label>
        </div>
        <p className="detail">
          Each player starts with their own clock and earns the increment after each move.
        </p>
        <Switch label="Unlimited time" on={unlimited} change={setUnlimited} />
        {unlimited && !valid && <p className="error">Enable a win condition to play without clocks.</p>}
        <button className="wide primary" disabled={!valid}>
          <Check />
          Apply
        </button>
      </form>
    </Dialog>
  )
}

export function Controls({
  options: o,
  change,
  locked = false,
}: {
  options: Options
  change: (o: Options) => void
  locked?: boolean
}) {
  const [custom, setCustom] = useState(false)
  const crazy = variantOf(o) === 'crazyhouse'
  const standard = presets.some(([s, i]) => s === o.seconds && i === o.increment)
  function switchGame(crazyhouse: boolean) {
    if (crazyhouse !== crazy)
      change({ ...defaults(crazyhouse ? 2 : 4), seconds: o.seconds, increment: o.increment })
  }
  function setWin(what: 'capture' | 'checkmate', value: boolean) {
    const next = { ...o, [what]: value }
    if (!next.capture && !next.checkmate && (crazy || next.seconds === 0)) {
      if (crazy) next[what === 'capture' ? 'checkmate' : 'capture'] = true
      else next.seconds = 180
    }
    change(next)
  }
  return (
    <>
      {!locked && (
        <div className="mode-select" role="group" aria-label="Variant">
          <button aria-pressed={!crazy} onClick={() => switchGame(false)}>
            <Layers2 />
            Bughouse
          </button>
          <button aria-pressed={crazy} onClick={() => switchGame(true)}>
            <ChessKnight />
            Crazyhouse
          </button>
        </div>
      )}
      {!locked && !crazy && (
        <section className="form-section">
          <h3>Players</h3>
          <div className="choices players">
            {([4, 3, 2] as const).map((players) => (
              <button
                key={players}
                aria-pressed={o.players === players}
                onClick={() => change({ ...o, variant: 'bughouse', players })}
              >
                {players} players
              </button>
            ))}
          </div>
          {o.players === 2 && (
            <p className="detail">Each player controls both boards. Captures go to your other board.</p>
          )}
          {o.players === 3 && (
            <p className="detail">One player controls both boards against a team of two.</p>
          )}
        </section>
      )}
      {!locked && crazy && (
        <div className="mode-note">
          <strong>1 vs 1</strong>
          <span>Keep the pieces you capture and drop them back on your board.</span>
        </div>
      )}
      <section className="form-section">
        <h3>Time control</h3>
        <div className="choices speeds">
          {presets.map(([seconds, increment]) => (
            <button
              key={seconds + '+' + increment}
              onClick={() => change({ ...o, seconds, increment })}
              aria-pressed={o.seconds === seconds && o.increment === increment}
            >
              {seconds / 60} <span>+</span> {increment}
            </button>
          ))}
          <button
            className="custom"
            aria-label="Custom"
            aria-pressed={!standard}
            onClick={() => setCustom(true)}
          >
            {standard ? (
              <>
                <SlidersHorizontal />
                Custom
              </>
            ) : o.seconds ? (
              minutes(o.seconds) + ' + ' + o.increment
            ) : (
              'Unlimited'
            )}
          </button>
        </div>
      </section>
      <section className="form-section wins">
        <h3>Win conditions</h3>
        <Switch
          label="Checkmate"
          on={o.checkmate}
          change={(v) => setWin('checkmate', v)}
          tip={
            o.capture
              ? 'Mate wins immediately unless you ignore a check and leave your king open to capture.'
              : 'A check with no legal escape wins immediately. Pieces already in a pocket can block a check.'
          }
        />
        <Switch
          label="Capture the king"
          on={o.capture}
          change={(v) => setWin('capture', v)}
          tip="No check warnings. Kings can move into danger. Capture an exposed king to win."
        />
        {!o.capture && !o.checkmate && (
          <p className="detail">
            King safety applies. Wait for a partner piece if stuck. Win on time or resignation.
          </p>
        )}
      </section>
      {custom && <CustomTime options={o} close={() => setCustom(false)} change={change} />}
    </>
  )
}

export function Setup({
  options,
  change,
  create,
  join,
  recent,
  rejoin,
  dismiss,
}: {
  recent?: RecentRoom
  rejoin: (code: string) => void
  dismiss: () => void
  options: Options
  change: (o: Options) => void
  create: () => void
  join: () => void
}) {
  return (
    <section className="panel setup" aria-label="Game setup">
      <h2>
        <Swords />
        New game
      </h2>
      {recent && (
        <div className="recent-room">
          <button
            aria-label={recent.inGame ? 'Rejoin game' : 'Rejoin room'}
            onClick={() => rejoin(recent.code)}
          >
            <RotateCcw size={17} />
            {recent.inGame ? 'Rejoin game' : 'Rejoin room'}
            <span>{recent.code}</span>
          </button>
          <IconButton onClick={dismiss} label="Dismiss rejoin shortcut">
            <X />
          </IconButton>
        </div>
      )}
      <Controls options={options} change={change} />
      <div className="actions">
        <button className="primary" onClick={create}>
          <Plus />
          Create room
        </button>
        <button className="secondary" onClick={join}>
          <LogIn />
          Join room
        </button>
      </div>
    </section>
  )
}
