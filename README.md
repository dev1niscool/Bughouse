# Bughouse

[**Play online**](https://dev1niscool.github.io/Bughouse/) · [Rules and design](docs/superpowers/specs/2026-12-26-bughouse-design.md) · [Credits](NOTICE.md)

Free, open-source Bughouse for 2–4 players and 1v1 Crazyhouse. Play by invite link with custom clocks and win conditions, premoves, per-board takebacks, live spectating, team and room chat, and post-game analysis. No account required.

1. Choose **Bughouse** or **Crazyhouse**, time control and victory rules. Choose **Create room**.
2. Click **Invite** to copy the room link. Friends can use the link or enter the eight-character code under **Join room**. Choose your name from the guest menu.
3. Take an open seat, or use **Swap** to trade with someone in a full room. They can accept or decline. Trading with a computer is immediate. The host can edit settings or **Fill with computers**. Choose **Start game** when everyone is connected.

| Who's playing | Setup |
| --- | --- |
| Four people | White A and Black B play together against Black A and White B. |
| Three people | The solo seat controls White A and Black B. The other two players are partners. |
| Two friends on a team | Choose four-player Bughouse. Sit at White A and Black B, then fill both opposing seats with computers. |
| Two friends on both boards | Choose **Bughouse → 2 players**. Play White A and Black B against Black A and White B. Captures move to your own other board. |
| Two friends on one board | Choose **Crazyhouse**. For Bughouse with one computer partner each, choose four players and take opposite seats on board A. |
| One player | Fill all open seats with computers or practice on the starting page. |

## Rules

In Bughouse, a capture puts that piece into your partner's pocket on the other board. In Crazyhouse it changes color and enters your own pocket. Drag a piece or tap it and tap the destination. Drops use a turn, require an empty square and can block check or deliver mate. Dragging from a pocket highlights the current target. Pawns can drop on ranks 2 through 7. Captured promoted pieces revert to pawns. A win on either Bughouse board ends the match.

Bughouse starts with **Checkmate** and **Capture the king** both enabled. With king capture enabled, check warnings are hidden and players may leave a king exposed. Checkmate accounts for defenses using pieces already in the pocket.

**When both switches are on**, checkmate wins immediately with one exception. If you check your opponent and they reply with mate while leaving their own king under attack, you can still take their king and win. Play another move and they can take yours. If their mating move also gets them out of check, they win immediately.

Disable king capture to require normal king safety. With both switches off, use timed Bughouse and wait for a partner piece if stuck. A flag or resignation loses the match. Crazyhouse starts with checkmate alone.

Both White clocks start together. A setting of 3 + 2 gives each seat three minutes and adds two seconds per move. Simultaneous first flags for opposing teams, stalemate and unanimous human agreement are draws. Crazyhouse also draws on threefold repetition. See **How to play** in the app for details.

## During play

- Anyone new opening a room link during play automatically spectates. **Watch link** copies a spectator view even for a browser that has a seat. A regular invite still reconnects you to your own seat. Watchers can follow both boards and clocks, flip the view, or review a move while play continues. Choose **Back to live** to catch up. The number beside the eye shows how many people are watching.
- **Team** goes only to your partner. In a two-player game, **Opponent** is private to the two players. The **Need** buttons and quick signals always go to your partner, even with another tab open. The solo player in a three-person room has no partner.
- **Everyone** includes all players and spectators. Spectator posts are marked. Look for a dot on the other chat tab when a message arrives. Each tab has its own draft. A room keeps the most recent 40 messages per conversation until the lobby reopens, a new game starts or the room expires.
- Queue one move or pocket drop per board while your opponent thinks. If legal, a queued reply plays at the same clock time as the opponent’s move and earns the usual increment. A request arriving after that move uses its arrival time. Premoves promote to a queen. Tap the blue move to cancel it or press Escape to cancel both. Disconnecting clears pending premoves. Premoves, legal hints, automatic promotion, sound, theme and coordinates are in **Settings**.
- Choose **Takeback A** or **Takeback B** under the boards, or **Takeback** in Crazyhouse. Only your opponent on that board can agree to undo your last move and their reply, if any. They can also decline or play on. You can cancel the request. Computers accept automatically.
- Clocks run while a takeback is pending. Accepting restores the position and clocks on that board, clears its premoves and corrects the pockets. The other board keeps its moves and time. If a capture supplied a piece already used on the other board, take back the dependent drop there first.
- On a phone, switch boards using **Board A** and **Board B**. A dot beside a clock shows whose turn it is. A green dot in a tab’s corner marks an incoming takeback. The arrows above either practice board expand it.
- If you lose the page, return to the start screen and select **Rejoin game**. This shortcut remembers your latest active seat in the same browser. You can also reopen the room link.
- A human move withdraws an outstanding draw offer. Computers keep playing during draw discussions. Timed matches continue through disconnections. Untimed computers wait when no seated players are online.

## After a match

- **Chat** on the result screen lets you keep talking until the next round. Messages stay out of saved match history.
- **Rematch** shows a live count of human votes. For example, **2/3** means one person still needs to agree. A vote can be withdrawn until the next game starts. Rematches begin once all human players have accepted and reconnected.
- **Back to room** lets the host reopen the lobby so players can trade seats before the next game. Host privileges stay with the person. Seat changes never affect a game in progress.
- **History** opens the last 30 completed games saved in this browser. If the browser blocks saving, new games remain in the tab until it is refreshed or closed. The move list and arrow keys replay moves, clocks and pocket transfers in sequence across both boards. On phones use the arrows below the board.
- **Analyze game** lets you play alternative moves for either side from a selected position. If the last move ended the game, analysis opens one move earlier. The blue underline marks your variation. Use **Original moves** to restore the recorded line, or **Exit analysis** to return to the result. Exploration stays local and does not change your saved game. Your variation is cleared on exit or rematch.

## Privacy and hosting

The room and watch links both contain the room code. Share them only with people you trust. Anyone with the code can watch a live game, read Everyone chat or join an open seat in the lobby. The watch link itself opens in spectator mode. The browser sends a separate random seat key over an encrypted connection to the room server. The key is excluded from the invite and other players’ game data. Reopen the link **in the same browser profile** to reconnect. The clocks continue during disconnects. Separate people need separate devices or browser profiles.

Cloudflare stores room state, guest names, seat keys and recent chat for up to 24 hours after the last room activity. The browser can store preferences, seat keys, a recent room shortcut and up to 30 completed games without chat. Clearing site data removes that device's history and seat keys.

GitHub Pages serves the static site. A Cloudflare Worker and a SQLite-backed Durable Object per room validate moves, transfer pieces, support reconnects and enforce deadlines. Both services support free usage within [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) and [Cloudflare quotas](https://developers.cloudflare.com/durable-objects/platform/pricing/). No subscription or API key is needed to play.

## Development

Use Node.js 24 or later. Install with `npm ci --ignore-scripts`. Run `npm test` for game rules, room logic and Worker integration, then `npm run build` for type checks and the static site. Run `npm run e2e` for Chromium multiplayer tests. If Chromium is unavailable, install the test browser with `npx playwright install chromium`. To test other engines, install them using `npx playwright install firefox webkit`, then use `TEST_BROWSER=firefox npm run e2e` or `TEST_BROWSER=webkit npm run e2e`. The default suite runs against a local room server. Set `TEST_URL` to a complete deployed site URL ending in a slash for a live check.

For an isolated local game, run these in separate terminals.

```sh
npm run serve:worker
VITE_ROOMS=ws://127.0.0.1:4198 npm run dev
```

Open [the local site](http://127.0.0.1:3000/Bughouse/). The development client uses the public game service if VITE_ROOMS is unset. Restart the local Worker after server or rule changes.

## Deployment

Publish `dist/` under `/Bughouse/` using GitHub Pages. To self-host on another origin, adjust `vite.config.ts` and the origin allowlist in `worker/index.ts`. Use your own Cloudflare account and deploy `cloudflare.config.ts` with `npx cf deploy`. Set `VITE_ROOMS` to the resulting wss URL before building the client. Deploy rules changes to both services. Keep Cloudflare credentials outside the repository.

The project uses the [GPL v3 or later](LICENSE). See [credits and licenses](NOTICE.md) for open-source dependencies, including Lichess Chessground and chessops.
