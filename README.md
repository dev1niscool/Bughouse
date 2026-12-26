# Bughouse

[**Play online**](https://dev1niscool.github.io/Bughouse/) · [Rules and design](docs/superpowers/specs/2026-12-26-bughouse-design.md) · [Credits](NOTICE.md)

Play with an invite link. No account, payment or installation is needed.

1. Choose **Bughouse** or **Crazyhouse**, time control and victory rules. Choose **Create room**.
2. Click **Invite** and send the link to your friends. They can also enter the eight-character code under **Join room**.
3. Choose seats. The host can switch seats, edit settings or **Fill with computers**. Choose **Start game** when everyone is connected.

| Who's playing | Setup |
| --- | --- |
| Four people | White A and Black B play together against Black A and White B. |
| Three people | The solo seat controls White A and Black B. The other two players are partners. |
| Two friends on a team | Choose four-player Bughouse. Sit at White A and Black B, then fill both opposing seats with computers. |
| Two friends head-to-head | Choose Crazyhouse, or take White A and Black A in Bughouse and fill board B with computers. |
| One player | Fill all open seats with computers or practice on the starting page. |

## Rules

In Bughouse, a capture puts that piece into your partner's pocket on the other board. In Crazyhouse it changes color and enters your own pocket. Drag a piece or tap it and tap the destination. Drops use a turn, require an empty square and can block check or deliver mate. Pawns cannot drop on ranks 1 and 8. Captured promoted pieces revert to pawns. A win on either Bughouse board ends the match.

Bughouse starts with **Checkmate** and **Capture the king** both enabled. They are independent house rules. With king capture enabled, check warnings are hidden and players may leave a king exposed. Checkmate still wins immediately when enabled, using all legal defenses and currently held pieces. Disable king capture to require normal king safety. With both off, use timed Bughouse and wait for a partner piece if stuck. A flag or resignation loses the match. Crazyhouse starts with checkmate alone.

Both White clocks start together. A setting of 3 + 2 gives each seat three minutes and adds two seconds per move. Simultaneous first flags for opposing teams, stalemate and unanimous human agreement are draws. Crazyhouse also draws on threefold repetition. See **How to play** in the app for details.

## Privacy and hosting

The invite gives access to the room, including spectator access. Only teammates see Bughouse team chat. Keep the link private. A random seat key stays in the browser. Reopen the link **in the same browser profile** to reconnect. The clocks continue during disconnects. Separate people need separate devices or browser profiles.

Cloudflare stores room state, guest names, seat keys and recent chat for up to 24 hours after the last room activity. The browser can store preferences and up to 30 completed games without chat. Clearing site data removes that device's history and seat keys.

GitHub Pages serves the static site. A Cloudflare Worker and a SQLite-backed Durable Object per room validate moves, transfer pieces, support reconnects and enforce deadlines. Both services support free usage within [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) and [Cloudflare quotas](https://developers.cloudflare.com/durable-objects/platform/pricing/). No subscription or API key is needed to play.

## Development

Use Node.js 24 or later. Install with `npm ci --ignore-scripts`. Run `npm test` for game rules, room logic and Worker integration, then `npm run build` for type checks and the static site. Run `npm run e2e` for Chromium multiplayer tests. If Chromium is unavailable, install the test browser with `npx playwright install chromium`.

For an isolated local game, run these in separate terminals.

```sh
npm run serve:worker
VITE_ROOMS=ws://127.0.0.1:4198 npm run dev
```

Open [the local site](http://127.0.0.1:3000/Bughouse/). The development client uses the public game service if VITE_ROOMS is unset. Restart the local Worker after server or rule changes.

## Deployment

Publish `dist/` under `/Bughouse/` using GitHub Pages. To self-host on another origin, adjust `vite.config.ts` and the origin allowlist in `worker/index.ts`. Use your own Cloudflare account and deploy `cloudflare.config.ts` with `npx cf deploy`. Set `VITE_ROOMS` to the resulting wss URL before building the client. Deploy rules changes to both services. Keep Cloudflare credentials outside the repository.

The project uses the [GPL v3 or later](LICENSE). See [credits and licenses](NOTICE.md) for open-source dependencies, including Lichess Chessground and chessops.
