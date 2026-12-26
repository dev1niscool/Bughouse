import { Check, Undo2, X } from 'lucide-react'
import { seatFor, takebackFor, type Command, type View } from './game/room'
import { IconButton } from './ui'

export function Takebacks({ v, mobile, send }: { v: View; mobile: number; send: (c: Command) => boolean }) {
  const { game, you, round } = v
  if (!you || !game || game.result) return null
  const boards = game.boards
    .map((_, i) => i)
    .filter(
      (i) =>
        seatFor(v.options.players, i, 'white') === you || seatFor(v.options.players, i, 'black') === you,
    )
  return (
    <div className="takebacks">
      {boards.map((i) => {
        const board = game.boards[i],
          letter = i ? 'B' : 'A'
        const suffix = game.boards.length === 1 ? '' : ' on Board ' + letter
        const pending = v.takebacks?.find((t) => t.board === i)
        const choice = takebackFor(game, i, you)
        const receiving = pending?.to === you
        const plies = pending?.plies ?? choice?.plies
        const moves = plies
          ? game.moves
              .filter((m) => m.board === i)
              .slice(-plies)
              .map((m) => m.san)
              .join(' ')
          : ''
        const opponent = choice && v.seats[choice.to]
        const answer = (accept: boolean) =>
          pending && send({ type: 'answerTakeback', id: pending.id, round, accept })
        const title = !choice
          ? 'Play a move first'
          : !opponent?.online
            ? 'Your opponent is offline'
            : (opponent.bot ? 'Undo ' : 'Ask to undo ') + moves + suffix
        return (
          <div
            key={i}
            className={
              'takeback' +
              (boards.length === 2 && i !== mobile ? ' other-tab' : '') +
              (pending ? ' pending' : '')
            }
          >
            {!pending ? (
              <button
                aria-label={'Request takeback' + suffix}
                title={title}
                disabled={!choice || !opponent?.online}
                onClick={() =>
                  send({ type: 'takeback', board: i, ply: board.ply, generation: board.generation, round })
                }
              >
                <Undo2 size={16} /> Takeback{suffix ? ' ' + letter : ''}
              </button>
            ) : (
              <>
                <span title={v.seats[pending.from]!.name + ' requests a takeback' + suffix}>
                  {suffix && <b>{letter}</b>}
                  {receiving ? 'Undo ' : 'Sent · '}
                  {moves}
                  {receiving ? '?' : ''}
                </span>
                {receiving && (
                  <IconButton
                    className="accept"
                    label={'Accept takeback' + suffix}
                    onClick={() => answer(true)}
                  >
                    <Check />
                  </IconButton>
                )}
                <IconButton
                  className="decline"
                  label={(receiving ? 'Decline' : 'Cancel') + ' takeback' + suffix}
                  onClick={() => answer(false)}
                >
                  <X />
                </IconButton>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
