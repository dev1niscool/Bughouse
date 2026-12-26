import { useState } from 'react'
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  History,
  Settings,
  UserRound,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { cleanName, seatsFor, team, type View } from './game/room'
import {
  palettes,
  clearHistory,
  historyEntries,
  temporaryHistory,
  speed,
  unlockSound,
  variant,
  type Preferences,
} from './user'
import { Dialog, IconButton, Switch } from './ui'
import { outcome } from './results'

const source = 'https://github.com/dev1niscool/Bughouse'
type Menu = 'name' | 'settings' | 'rules' | undefined

export function Rules({ close }: { close: () => void }) {
  return (
    <Dialog title="How to play" close={close}>
      <div className="instructions">
        <h3>Play with friends</h3>
        <p>
          Choose a variant and create a room. Share the invite link or code, choose seats, then start when
          everyone is connected. You can fill empty seats with computers. Tap <strong>Swap</strong> to trade
          seats. A human player must accept. A computer trades immediately.
        </p>
        <h3>Bughouse</h3>
        <p>
          Two games run at the same time. White on A partners Black on B. The other two players form the
          opposing team. A win on either board wins the whole match.
        </p>
        <p>
          A captured piece goes to your partner’s pocket. Use the <strong>Need</strong> buttons or team chat
          to ask your partner for a piece.
        </p>
        <p>
          With <strong>three players</strong>, one person plays White A and Black B against a pair. With{' '}
          <strong>two players</strong>, each of you controls a team and sends captures to your own other
          board.
        </p>
        <h3>Crazyhouse</h3>
        <p>
          Two players share one board. Captures switch color and go into your own pocket. Standard checkmate
          is the default.
        </p>
        <h3>Watch a game</h3>
        <p>
          New visitors who open the room link during play can watch both boards. Use{' '}
          <strong>Watch link</strong> to share a spectator view. Select a move or use the arrows to review
          play, then choose <strong>Back to live</strong>. Use the original room link to return to your own
          seat.
        </p>
        <h3>Chat</h3>
        <p>
          <strong>Everyone</strong> includes players and spectators. <strong>Team</strong> and piece
          requests go only to your partner. In a two-player game, <strong>Opponent</strong> is private to
          the two players. A dot marks unread messages. You can still chat from the results screen until the
          next round or lobby.
        </p>
        <h3>Moves and drops</h3>
        <p>
          Drag a piece or tap it and then its destination. You can also drop a piece from your pocket onto
          an empty square. When you drag, the highlighted square shows where you’ll drop it. Red means you
          can’t drop there. A drop uses your turn and can check, block or mate.
        </p>
        <p>
          You can drop pawns on ranks 2 through 7. A captured promoted piece becomes a pawn. A dropped pawn
          can move two squares from its starting rank. Castling always needs a safe path and the original
          unmoved king and rook.
        </p>
        <h3>Premoves</h3>
        <p>
          While your opponent thinks, drag or tap to queue one move or pocket drop per board. Blue squares
          show your choice. If it’s legal after the opponent moves, the server plays it immediately. A
          premoving pawn promotes to a queen.
        </p>
        <p>
          To cancel, tap the blue move by your clock or click the board. Escape clears both boards. You can
          turn premoves off in Settings.
        </p>
        <h3>Takebacks</h3>
        <p>
          Select <strong>Takeback</strong> below the board to ask your opponent to undo your last move. If
          they’ve replied, their reply comes back too. They can accept, decline or play on to dismiss the
          request. You can cancel it. Computers accept automatically.
        </p>
        <p>
          Clocks run while you decide. Accepting restores that board’s position and clocks and adjusts both
          pockets. The other board keeps playing. If a partner has already used a captured piece, take back
          that drop first.
        </p>
        <h3>Win conditions</h3>
        <p>
          <strong>Checkmate</strong> wins immediately if the opponent has no legal defense, including a drop
          from the current pocket.
        </p>
        <p>
          <strong>Capture the king</strong> lets players ignore threats. Check warnings are hidden, and
          taking a king wins.
        </p>
        <p>
          With both switches on, checkmate wins immediately with one exception. If you check your opponent
          and they reply with mate while leaving their own king under attack, you can still capture their
          king and win. Play something else and they can take yours. If their mating move gets their king
          out of check, they win right away.
        </p>
        <p>
          With capture off you must answer check. With both off in timed Bughouse, you can wait for a piece
          if you have no escape. Clocks keep running.
        </p>
        <h3>Time and draws</h3>
        <p>
          3 + 2 means three minutes per player plus two seconds after each move. Both White clocks start
          together. A flag or resignation loses the match, even if a player disconnects. Choose{' '}
          <strong>Rejoin game</strong>
          in the same browser or reopen the room link.
        </p>
        <p>
          Stalemate, simultaneous first flags for opposing teams, or agreement by all human players draws
          the match. Crazyhouse also draws on threefold repetition including pockets.
        </p>
        <h3>After the match</h3>
        <p>
          Vote for a rematch or let the host return everyone to the room to change seats. A count of 2/3
          means two of the three people have voted. Computers join automatically.
        </p>
        <p>
          Open <strong>History</strong> to revisit your last 30 games on this device. Choose{' '}
          <strong>Analyze game</strong>
          and select a move to play a different line on either board. Use <strong>Original moves</strong> to
          return. Your analysis is private.
        </p>
        <h3>Practice</h3>
        <p>
          On the Play page, move for either side without a clock. Undo reverses the latest move on either
          board. On a phone, expand either board with the arrows and switch using the board tabs. Online
          games always start from the normal starting position.
        </p>
        <p className="reference-links">
          <a href="https://lichess.org/variant/crazyhouse" target="_blank" rel="noreferrer">
            Lichess rules <ExternalLink />
          </a>{' '}
          <a href="https://en.wikipedia.org/wiki/Bughouse_chess#Rules" target="_blank" rel="noreferrer">
            Bughouse rules <ExternalLink />
          </a>
        </p>
      </div>
    </Dialog>
  )
}

function Appearance({
  prefs: p,
  change,
  close,
}: {
  prefs: Preferences
  change: (p: Preferences) => void
  close: () => void
}) {
  return (
    <Dialog title="Settings" close={close}>
      <h3>Board color</h3>
      <div className="palettes">
        {Object.entries(palettes).map(([name, [a, b]]) => (
          <button
            key={name}
            aria-pressed={p.board === name}
            onClick={() => change({ ...p, board: name as Preferences['board'] })}
          >
            <i
              style={{
                background: 'conic-gradient(' + b + ' 25%, ' + a + ' 0 50%, ' + b + ' 0 75%, ' + a + ' 0)',
                backgroundSize: '32px 32px',
              }}
            />
            {name}
          </button>
        ))}
      </div>
      <div className="preferences">
        <Switch label="Light theme" on={p.light} change={(v) => change({ ...p, light: v })} />
        <Switch label="Coordinates" on={p.coords} change={(v) => change({ ...p, coords: v })} />
        <Switch label="Legal move hints" on={p.hints} change={(v) => change({ ...p, hints: v })} />
        <Switch
          label="Premoves"
          on={p.premoves}
          change={(v) => change({ ...p, premoves: v })}
          tip="Queue one move or drop per board while your opponent thinks. Tap the blue move to cancel, or press Escape."
        />
        <Switch label="Always promote to queen" on={p.queen} change={(v) => change({ ...p, queen: v })} />
        <Switch label="Move sounds" on={p.sound} change={(v) => change({ ...p, sound: v })} />
      </div>
      <p className="detail">
        Preferences and up to 30 completed games stay in this browser. Rooms expire after 24 hours of
        inactivity.
      </p>
      <p className="reference-links">
        <a href={source} target="_blank" rel="noreferrer">
          Source code <ExternalLink />
        </a>
        <a href={source + '/blob/main/NOTICE.md'} target="_blank" rel="noreferrer">
          Credits & licenses <ExternalLink />
        </a>
      </p>
    </Dialog>
  )
}

function opponentNames(v: View) {
  if (!v.you) return 'Spectator'
  return seatsFor(v.options.players)
    .filter((s) => team(s) !== team(v.you!))
    .map((s) => v.seats[s]?.name)
    .join(' & ')
}

export function Games({ close, review }: { close: () => void; review: (v: View) => void }) {
  const [games, setGames] = useState(historyEntries)
  const [warning, warn] = useState(false)
  const [confirm, setConfirm] = useState(false)
  return (
    <Dialog title="Game history" close={close}>
      <p className="detail">
        {temporaryHistory()
          ? 'Storage is unavailable. New games are available only in this tab until you refresh or close it.'
          : 'Your last 30 completed games on this device.'}
      </p>
      {warning && (
        <p className="detail" role="alert">
          Couldn’t clear saved history in this browser.
        </p>
      )}
      {games.length === 0 ? (
        <div className="empty">
          <History size={32} />
          <strong>No completed games yet</strong>
          <span>Finish a room game to review it here.</span>
        </div>
      ) : (
        <>
          <div className="history-list">
            {games.map((v) => (
              <button
                key={v.game!.started}
                onClick={() => review(v)}
                aria-label={
                  'Review ' + variant(v.options) + ' ' + new Date(v.game!.started).toLocaleString()
                }
              >
                <div>
                  <b>
                    {variant(v.options)} · {speed(v.options)}
                  </b>
                  <span className="opponents" title={opponentNames(v)}>
                    vs {opponentNames(v)}
                  </span>
                  <span>
                    {new Date(v.game!.started).toLocaleString(undefined, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                </div>
                <strong>
                  {outcome(v)}
                  <small>
                    {v.game!.moves.length} {v.game!.moves.length === 1 ? 'move' : 'moves'}
                  </small>
                </strong>
                <ChevronRight />
              </button>
            ))}
          </div>
          <button
            className="text-btn danger-text"
            onClick={() => {
              if (confirm) {
                warn(!clearHistory())
                setGames(historyEntries())
                setConfirm(false)
              } else setConfirm(true)
            }}
          >
            {confirm ? 'Confirm clear history' : 'Clear history'}
          </button>
        </>
      )}
    </Dialog>
  )
}

function Name({
  prefs,
  change,
  close,
}: {
  prefs: Preferences
  change: (p: Preferences) => void
  close: () => void
}) {
  const [name, setName] = useState(prefs.name)
  return (
    <Dialog title="Guest profile" close={close} compact>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          change({ ...prefs, name: cleanName(name) })
          close()
        }}
      >
        <label className="field">
          Display name
          <input
            data-focus
            maxLength={20}
            placeholder="Guest"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <p className="detail">Shown to players in your room. No account needed.</p>
        <button className="primary wide">
          <Check />
          Save
        </button>
      </form>
    </Dialog>
  )
}

export function Header({
  prefs,
  change,
  play,
  showHistory,
  reviewing,
  inGame,
}: {
  prefs: Preferences
  change: (p: Preferences) => void
  play: () => void
  showHistory: () => void
  reviewing: boolean
  inGame: boolean
}) {
  const [menu, open] = useState<Menu>()
  const close = () => open(undefined)
  return (
    <>
      <header className="masthead">
        <div className="header-inner">
          <button className="brand" aria-label="Bughouse home" onClick={play}>
            <img src={import.meta.env.BASE_URL + 'mark.svg'} width="43" height="40" alt="" />
            Bughouse
          </button>
          <nav>
            <button className={reviewing ? '' : 'current'} onClick={play}>
              Play
            </button>
            <button
              className={reviewing ? 'current' : ''}
              disabled={inGame}
              aria-label="Game history"
              onClick={showHistory}
            >
              <History />
              <span>Game history</span>
            </button>
            <button onClick={() => open('rules')} aria-label="How to play">
              <BookOpen />
              <span>How to play</span>
            </button>
          </nav>
          <div className="tools">
            <IconButton
              label={prefs.sound ? 'Mute sound' : 'Enable sound'}
              onClick={() => {
                if (!prefs.sound) unlockSound()
                change({ ...prefs, sound: !prefs.sound })
              }}
            >
              {prefs.sound ? <Volume2 /> : <VolumeX />}
            </IconButton>
            <IconButton label="Settings" onClick={() => open('settings')}>
              <Settings />
            </IconButton>
            <span className="divider" />
            <button
              className="guest"
              aria-label="Edit guest name"
              title="Edit guest name"
              onClick={() => open('name')}
            >
              <span>
                <UserRound />
              </span>
              <b>{prefs.name || 'Guest'}</b>
              <ChevronDown size={16} />
            </button>
          </div>
        </div>
      </header>
      {menu === 'rules' && <Rules close={close} />}
      {menu === 'settings' && <Appearance prefs={prefs} change={change} close={close} />}
      {menu === 'name' && <Name prefs={prefs} change={change} close={close} />}
    </>
  )
}
