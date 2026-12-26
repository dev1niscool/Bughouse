import { play, startGame, type Game, type RecordMove } from './match'

// A board's ply count can go backwards. Each accepted request also records
// when its restored clock restarted, without changing the other board's time.
function rebuild(source: Game, moves: RecordMove[]) {
  const copy = startGame(source.options, source.started)
  for (const move of moves) {
    const board = copy.boards[move.board]
    const restart = source.boards[move.board].restarts?.[board.ply]
    const elapsed = source.options.seconds
      ? board.remaining[board.turn] + source.options.increment * 1000 - move.ms
      : 0
    const at = (restart ?? board.since) + elapsed
    // The other board may have moved during the removed line. Hold the
    // restored clock still up to the acceptance time in historical positions.
    for (const [i, b] of copy.boards.entries()) {
      const resumed = source.boards[i].restarts?.[b.ply]
      if (resumed !== undefined) b.since = Math.min(resumed, at)
    }
    if (!play(copy, move.board, move.uci, at)) return
  }
  return copy
}

export function replay(game: Game, n: number) {
  if (n >= game.moves.length) return game
  return rebuild(game, game.moves.slice(0, n)) ?? game
}

export function rewindBoard(game: Game, index: number, plies: number, now: number): Game | undefined {
  const current = game.boards[index]
  if (game.result || !current || ![1, 2].includes(plies) || plies > current.ply || now < current.since)
    return
  const target = current.ply - plies
  let count = 0
  const moves = game.moves.filter((m) => m.board !== index || ++count <= target)
  const restarts: Record<number, number> = {}
  if (game.options.seconds) {
    for (const [ply, at] of Object.entries(current.restarts ?? {})) if (+ply < target) restarts[+ply] = at
    restarts[target] = now
  }
  const source = { ...game, boards: game.boards.map((b, i) => (i === index ? { ...b, restarts } : b)) }
  // Re-run the real rules in chronological order. A retained drop must
  // have its piece at that instant. A later capture cannot pay for it.
  const next = rebuild(source, moves)
  if (!next || next.result) return
  for (const [i, b] of next.boards.entries()) {
    if (i === index) {
      b.since = now
      b.generation = (current.generation ?? 0) + 1
      if (game.options.seconds) b.restarts = restarts
    } else {
      // Only the pocket on the other board can have changed.
      next.boards[i] = { ...game.boards[i], fen: b.fen }
    }
  }
  return next
}
