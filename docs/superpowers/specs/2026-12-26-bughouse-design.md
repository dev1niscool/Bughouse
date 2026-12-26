# Bughouse for friends

## Goal

Let two, three or four people open a free chess game on the web, share one link and play without installing anything or creating an account. The interface should be as simple as playing on Lichess. The site is an independent implementation, with a link to its open source and credits.

## Approach

GitHub Pages hosts a responsive TypeScript frontend at https://dev1niscool.github.io/Bughouse/. Static hosting cannot settle simultaneous actions or preserve a running clock by itself. A peer-hosted room would depend on the host staying connected. Instead use an authoritative Cloudflare Worker with a small SQLite-backed Durable Object per room and hibernating WebSockets. This fits the Workers Free plan under its quotas and keeps groups independent. No paid plans, upgrades or custom domains. A single invitation link is enough to play. Public matchmaking, ratings, accounts, engine analysis, and permanent cloud history are outside the scope.

Use the Lichess project's Chessground and chessops libraries under their open licenses. Implement the visual design and game rules specific to the site here. Use local assets, publish the corresponding source, and check dependency licenses and security advisories.

## Playing

- Start on an uncluttered dark chess page. Show two side-by-side boards in opposite orientations for Bughouse, one for Crazyhouse. Show useful player/seat designations, clocks, and visible pockets. A setup panel changes mode, player count, time and increment and win conditions. Make boards usable with touch, dragging and click-to-move. Keep play practical on narrow phones. Provide instructions, board appearance, sound and a way to edit a guest name.
- Create a room with an unpredictable, human-typeable code. Joining from a link or code opens the same room. Guests can select seats and see who is connected. Require all player slots to be occupied and connected when the host starts. Four-player and three-player Bughouse rooms may fill unoccupied seats with computer players. Two humans can play Crazyhouse directly or use computers to fill out a Bughouse game. A solo host can also practice this way. Provide a way to watch if seats are full. Seat ownership and reconnect credentials are private. Allow the host to recover a pregame seat when a guest leaves. Give clear feedback on disconnected, invalid, or expired rooms.
- During play allow each participant to control only their own colors. Each board has an independent clock. Start both White clocks together. Apply Fischer increment on an accepted move. The server resolves deadlines in order, including exact ties. Give players a way to resign, coordinate with their partner, see moves, and start another game. Record completed games locally for review.
- Keep the room usable over a refresh or a temporary lost connection. Validate messages, roles, turns, moves and drops on the server. Never trust a client clock, position, or claimed victory. Limit payloads, cleanup stale rooms and keep secrets out of shared URLs and public snapshots.

## Rules

Follow [Lichess Crazyhouse](https://lichess.org/variant/crazyhouse) and [Bughouse](https://en.wikipedia.org/wiki/Bughouse_chess#Rules) except the chosen house rules. Two teams play simultaneously on A and B. White A partners Black B. Black A partners White B. In a three-player room one player controls White A and Black B against two opponents with no other rule changes. One board can decide the entire match. Captures, including en passant, immediately transfer to the partner's pocket. Crazyhouse uses one board and keeps captures in the capturing player's own color. A captured promoted piece returns as a pawn. A drop uses a turn and an empty square. Never drop a pawn on rank one or eight. Allow mating drops, normal castling rights, underpromotion and pawn double steps from home ranks.

Two independent pregame switches govern Bughouse. Both start enabled. Crazyhouse defaults to ordinary checkmate with king capture disabled.

- With capture enabled, allow leaving the king attacked or moving into danger. Suppress check warnings. Taking a king ends the match. Never transfer it. Castling still requires the usual safe path.
- With checkmate enabled, an attack with no orthodox legal defense including current pocket drops wins immediately. If king capture is also enabled and the mating player started the move in check and left their king under attack, play continues. Either player can still win by capturing the opposing king.
- With capture disabled enforce check and normal king safety. With mate disabled in Bughouse, a player without an immediate defense can wait for a transfer while the clock runs. With both disabled use timed games to prevent endless waiting. Handle stalemate and draw scenarios explicitly in the rules displayed to players. Crazyhouse needs at least one way to win on its single board.
- Resignation or running out of time loses for the whole team. If equal first deadlines hit opposite teams, draw. A winner freezes both boards and clocks. The builder can choose precise preset times, layout, draw policy, computer strength and communication controls. Document the choices that affect play.

## Acceptance

Check rule branches and timing against hand-worked positions. Play through transfers, drops, simultaneous turns, resignations, rematches, and reconnects from different clients. Inspect narrow and wide browser layouts. Verify the deployed Worker, the GitHub commit, Pages build and public URL with real gameplay. Record any verified limits.
