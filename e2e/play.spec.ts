import { test, expect, type Browser, type Page } from '@playwright/test'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const toggle = (p: Page, name: string) => p.getByRole('switch', { name, exact: true })
function board(p: Page, i = 0) {
  return p.locator('[data-board="' + i + '"]')
}
async function point(p: Page, sq: string, i = 0) {
  const b = board(p, i)
  const box = await b.locator('cg-board').boundingBox()
  if (!box) throw new Error('Board invisible')
  const w = (await b.getAttribute('data-orientation')) === 'white'
  const file = sq.charCodeAt(0) - 97
  const rank = Number(sq[1]) - 1
  return {
    x: box.x + ((w ? file + 0.5 : 7.5 - file) * box.width) / 8,
    y: box.y + ((w ? 7.5 - rank : rank + 0.5) * box.height) / 8,
  }
}
async function square(p: Page, sq: string, i = 0, touch = false) {
  const { x, y } = await point(p, sq, i)
  if (touch) await p.touchscreen.tap(x, y)
  else await p.mouse.click(x, y)
}
async function move(p: Page, from: string, to: string, i = 0, drag = false, touch = false) {
  const ply = Number(await board(p, i).getAttribute('data-ply'))
  if (drag) {
    const start = await point(p, from, i),
      end = await point(p, to, i)
    await p.mouse.move(start.x, start.y)
    await p.mouse.down()
    await p.mouse.move(end.x, end.y, { steps: 12 })
    await p.mouse.up()
  } else {
    await square(p, from, i, touch)
    await square(p, to, i, touch)
  }
  await expect(board(p, i)).toHaveAttribute('data-ply', String(ply + 1))
}
async function lobby(p: Page) {
  await btn(p, 'Create room').click()
  await expect(btn(p, 'Copy invite link')).toBeVisible()
  expect(new URL(p.url()).hash).toMatch(/^#room\/[A-Z2-9]{8}$/)
}
async function guest(browser: Browser, host: Page, seat: string, byCode = false) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 820 } })
  const p = await context.newPage()
  if (byCode) {
    await p.goto(new URL('.', host.url()).href)
    await btn(p, 'Join room').click()
    await p.getByLabel('Room code or link').fill(new URL(host.url()).hash.slice(6).toLowerCase())
    await btn(p, 'Join').click()
  } else await p.goto(host.url())
  await btn(p, 'Join as ' + seat).click()
  await expect(p.locator('[data-seat="' + seat + '"]')).toContainText(/you/i)
  return p
}
async function start(p: Page) {
  await btn(p, 'Start game').click()
  await expect(btn(p, 'Resign')).toBeVisible()
  await expect(board(p)).toHaveAttribute('data-active', 'true')
}

test('lobby, independent switches, custom clocks, guest and display preferences', async ({ page: p }) => {
  await p.goto('./')
  await expect(p.locator('cg-board')).toHaveCount(2)
  await expect(toggle(p, 'Checkmate')).toBeChecked()
  await expect(toggle(p, 'Capture the king')).toBeChecked()
  await toggle(p, 'Checkmate').click()
  await toggle(p, 'Capture the king').click()
  await expect(toggle(p, 'Checkmate')).not.toBeChecked()
  await expect(toggle(p, 'Capture the king')).not.toBeChecked()
  await btn(p, 'Custom').click()
  await p.getByLabel('Minutes per side').fill('7')
  await p.getByLabel('Increment in seconds').fill('4')
  await btn(p, 'Apply').click()
  await expect(board(p).getByText('07:00')).toHaveCount(2)
  await btn(p, 'Crazyhouse').click()
  await expect(p.locator('cg-board')).toHaveCount(1)
  await expect(toggle(p, 'Checkmate')).toBeChecked()
  await expect(toggle(p, 'Capture the king')).not.toBeChecked()
  await btn(p, 'Settings').click()
  await btn(p, 'Green').click()
  await toggle(p, 'Coordinates').click()
  await btn(p, 'Close').click()
  await btn(p, 'Edit guest name').click()
  await p.getByLabel('Display name').fill('Lin')
  await btn(p, 'Save').click()
  await p.reload()
  await expect(btn(p, 'Edit guest name')).toContainText('Lin')
  await expect(p.locator('coords')).toHaveCount(0)
  await btn(p, 'How to play').click()
  await expect(p.getByRole('dialog')).toContainText(/promot/i)
})

test('free play supports dragging, clicks, transfer, drop, undo, reset and flip', async ({ page: p }) => {
  await p.goto('./')
  await expect(board(p)).toHaveAttribute('data-ply', '0')
  await move(p, 'e2', 'e4', 0, true)
  await move(p, 'd7', 'd5')
  await move(p, 'e4', 'd5')
  await move(p, 'e2', 'e4', 1)
  await board(p, 1).getByRole('button', { name: 'Drop black pawn' }).click()
  await square(p, 'e5', 1)
  await expect(board(p, 1)).toHaveAttribute('data-ply', '2')
  await btn(p, 'Undo move').click()
  await expect(board(p, 1)).toHaveAttribute('data-ply', '1')
  await btn(p, 'Reset boards').click()
  await expect(board(p)).toHaveAttribute('data-ply', '0')
  await btn(p, 'Flip boards').click()
  await expect(board(p)).toHaveAttribute('data-orientation', 'black')
  await move(p, 'g1', 'f3')
})

test('offers underpromotion for a pawn and shows its marker', async ({ page: p }) => {
  await p.goto('./')
  await btn(p, 'Crazyhouse').click()
  for (const m of ['a2a4', 'h7h5', 'a4a5', 'h5h4', 'a5a6', 'h4h3', 'a6b7', 'h3g2'])
    await move(p, m.slice(0, 2), m.slice(2))
  await square(p, 'b7')
  await square(p, 'a8')
  await btn(p, 'Promote to knight').click()
  await expect(p.locator('.promoted.white.knight')).toHaveCount(1)
})

for (const n of [3, 4])
  test(
    n + ' player Bughouse • real seats, partner transfer, reconnect, resignation & rematch',
    async ({ page: p, browser }) => {
      await p.goto('./')
      if (n === 3) await btn(p, '3 players').click()
      await lobby(p)
      const b = await guest(browser, p, 'Black A', true)
      const c = await guest(browser, p, 'White B')
      const d = n === 4 ? await guest(browser, p, 'Black B') : p
      const people = [...new Set([p, b, c, d])]
      await start(p)
      await Promise.all([move(p, 'e2', 'e4'), move(c, 'g2', 'g4', 1)])
      await expect(board(b)).toHaveAttribute('data-ply', '1')
      await move(b, 'd7', 'd5')
      await expect(board(p)).toHaveAttribute('data-ply', '2')
      await move(p, 'e4', 'd5')
      await board(d, 1).getByRole('button', { name: 'Drop black pawn' }).click()
      await square(d, 'e5', 1)
      for (const player of people) await expect(board(player, 1)).toHaveAttribute('data-ply', '2')
      if (n === 4) {
        await p.getByLabel('Message your partner').fill('Need a knight')
        await p.getByLabel('Message your partner').press('Enter')
        await expect(d.getByText(/Need a knight/)).toBeVisible()
        await expect(b.getByText(/Need a knight/)).toHaveCount(0)
      }
      await b.reload()
      await expect(board(b)).toHaveAttribute('data-ply', '3')
      await move(b, 'd8', 'd5')
      await btn(b, 'Resign').click()
      await btn(b, 'Confirm resignation').click()
      for (const player of people) {
        await expect(player.getByText(/by resignation/i)).toBeVisible()
        await btn(player, 'Rematch').click()
      }
      for (const player of people) await expect(board(player, 1)).toHaveAttribute('data-ply', '0')
      await expect(board(p)).toHaveAttribute('data-active', 'true')
      await btn(p, 'Resign').click()
      await btn(p, 'Confirm resignation').click()
      await expect(btn(p, 'New game')).toBeVisible()
      for (const player of people.slice(1)) await player.context().close()
    },
  )

test('Crazyhouse ends on checkmate, saves the game and plays back the line', async ({
  page: p,
  browser,
}) => {
  await p.goto('./')
  await btn(p, 'Crazyhouse').click()
  await lobby(p)
  const b = await guest(browser, p, 'Black')
  await start(p)
  for (const [i, m] of ['f2f3', 'e7e5', 'g2g4', 'd8h4'].entries()) {
    const who = i % 2 ? b : p
    await expect(board(who)).toHaveAttribute('data-ply', String(i))
    await move(who, m.slice(0, 2), m.slice(2))
  }
  await expect(p.getByText(/by checkmate/i)).toBeVisible()
  await expect(b.getByText(/by checkmate/i)).toBeVisible()
  await btn(p, 'New game').click()
  await btn(p, 'Game history').click()
  await p
    .getByRole('button', { name: /Review Crazyhouse/ })
    .first()
    .click()
  await expect(board(p)).toHaveAttribute('data-ply', '4')
  await btn(p, 'Previous move').click()
  await expect(board(p)).toHaveAttribute('data-ply', '3')
  await b.context().close()
})

test('mobile can reach partner board, play with touch and start with computers', async ({
  browser,
  browserName,
  baseURL,
}) => {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: browserName !== 'firefox',
    hasTouch: true,
  })
  await p.goto(baseURL!)
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await btn(p, '3 players').click()
  await lobby(p)
  await btn(p, 'Fill with computers').click()
  await start(p)
  await move(p, 'e2', 'e4', 0, false, true)
  await btn(p, 'Board B').click()
  await expect(board(p, 1)).toBeVisible()
  await expect(board(p, 1)).toHaveAttribute('data-ply', '1')
  await move(p, 'e7', 'e5', 1, false, true)
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await expect(btn(p, 'New game')).toBeVisible()
})

test('practice undo keeps earlier moves after shortening the clock', async ({ page: p }) => {
  await p.goto('./')
  await move(p, 'e2', 'e4')
  await move(p, 'e7', 'e5')
  await btn(p, '1 + 0').click()
  await btn(p, 'Undo move').click()
  await expect(board(p)).toHaveAttribute('data-ply', '1', { timeout: 1200 })
  await expect(board(p).getByText('01:00')).toHaveCount(2)
})

test('two friends can play Bughouse against each other with two computers and capture an exposed king', async ({
  page: p,
  browser,
}) => {
  await p.goto('./')
  await lobby(p)
  const b = await guest(browser, p, 'Black A')
  await btn(p, 'Fill with computers').click()
  await start(p)
  for (const [i, m] of ['e2e4', 'd7d5', 'f1b5', 'a7a6', 'b5e8'].entries()) {
    const who = i % 2 ? b : p
    await expect(board(who)).toHaveAttribute('data-ply', String(i))
    await expect(board(who).locator('square.check')).toHaveCount(0)
    await move(who, m.slice(0, 2), m.slice(2))
  }
  for (const player of [p, b]) await expect(player.getByText(/by king capture/i)).toBeVisible()
  await b.context().close()
})

test('Crazyhouse can premove and queue a reserve drop while the opponent is thinking', async ({
  page: p,
  browser,
}) => {
  await p.goto('./')
  await btn(p, 'Crazyhouse').click()
  await lobby(p)
  const b = await guest(browser, p, 'Black')
  await start(p)
  await expect(board(b)).toHaveAttribute('data-active', 'true')
  await square(b, 'd7')
  await square(b, 'd5')
  await expect(board(b).locator('square.current-premove')).toHaveCount(2)
  await square(p, 'e2')
  await square(p, 'e4')
  await expect(board(p)).toHaveAttribute('data-ply', '2')
  await move(p, 'e4', 'd5')
  await board(p).getByRole('button', { name: 'Drop white pawn' }).click()
  await square(p, 'e5')
  await expect(board(p).locator('.queued')).toBeVisible()
  await square(b, 'd8')
  await square(b, 'd5')
  await expect(board(b)).toHaveAttribute('data-ply', '5')
  await expect(board(p).getByRole('button', { name: 'Drop white pawn' })).toBeDisabled()
  await btn(b, 'Resign').click()
  await btn(b, 'Confirm resignation').click()
  await expect(btn(p, 'New game')).toBeVisible()
  await b.context().close()
})

test('a public guest name does not reuse any part of the seat identifier', async ({ page: p }) => {
  await p.addInitScript(() => {
    const id = crypto.randomUUID()
    crypto.randomUUID = () => ('dead' + id.slice(4)) as ReturnType<Crypto['randomUUID']>
  })
  await p.goto('./')
  await lobby(p)
  await expect(p.locator('[data-seat="White A"]')).not.toContainText('Guest DEAD', { timeout: 1000 })
})

test('two friends vs computers can share a live invite, play on different boards, and rematch', async ({
  page: p,
  browser,
  browserName,
}) => {
  await p.goto('./')
  if (browserName === 'chromium') await p.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await lobby(p)
  await btn(p, 'Copy invite link').click()
  if (browserName === 'chromium')
    await expect.poll(() => p.evaluate(() => navigator.clipboard.readText())).toBe(p.url())
  else {
    const fallback = p.getByLabel('Copy this invite')
    await expect(fallback.or(p.getByText('Invite link copied'))).toBeVisible()
    if (await fallback.isVisible()) {
      await expect(fallback).toHaveValue(p.url())
      await btn(p, 'Close').click()
    }
  }
  const friend = await guest(browser, p, 'Black B')
  await btn(p, 'Fill with computers').click()
  await start(p)
  await expect(board(friend, 1)).toHaveAttribute('data-ply', '1')
  await Promise.all([move(p, 'e2', 'e4'), move(friend, 'e7', 'e5', 1)])
  await p.getByLabel('Message your partner').fill('Ready?')
  await p.getByLabel('Message your partner').press('Enter')
  await expect(friend.getByText(/Ready\?/)).toBeVisible()
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  for (const who of [p, friend]) {
    await expect(who.getByText(/by resignation/i)).toBeVisible()
    await btn(who, 'Rematch').click()
    if (who === p) await expect(friend.locator('.rematch-progress')).toContainText('Rematch 1/2')
  }
  await expect(board(friend, 1)).toHaveAttribute('data-ply', '0')
  await expect(board(p, 0)).toHaveAttribute('data-active', 'true')
  await btn(friend, 'Resign').click()
  await btn(friend, 'Confirm resignation').click()
  await expect(btn(p, 'New game')).toBeVisible()
  await friend.context().close()
})
for (const mate of [true, false])
  test('Bughouse board honors both win switches, mate ' + mate, async ({ page: p, browser }) => {
    await p.goto('./')
    await btn(p, '3 players').click()
    await lobby(p)
    await btn(p, 'Edit room settings').click()
    await toggle(p, mate ? 'Capture the king' : 'Checkmate').click()
    await btn(p, 'Save settings').click()
    const b = await guest(browser, p, 'Black A')
    await btn(p, 'Fill with computers').click()
    await start(p)
    for (const [i, m] of ['f2f3', 'e7e5', 'g2g4', 'd8h4'].entries()) {
      const who = i % 2 ? b : p
      await expect(board(who)).toHaveAttribute('data-ply', String(i))
      await move(who, m.slice(0, 2), m.slice(2))
    }
    if (!mate) {
      await expect(board(p)).toHaveAttribute('data-ply', '4')
      await expect(board(p).locator('square.check')).toHaveCount(0)
      await move(p, 'a2', 'a3')
      await expect(board(b)).toHaveAttribute('data-ply', '5')
      await move(b, 'h4', 'e1')
    }
    for (const who of [p, b])
      await expect(who.getByText(mate ? /by checkmate/i : /by king capture/i)).toBeVisible()
    await b.context().close()
  })

test('home page can recover an active seat after going back, and forgets completed games', async ({
  page: p,
  browser,
}) => {
  await p.goto('./')
  await btn(p, 'Crazyhouse').click()
  await lobby(p)
  const b = await guest(browser, p, 'Black')
  await start(p)
  await move(p, 'e2', 'e4')
  const url = p.url()
  await p.goBack()
  await expect(btn(p, 'Rejoin game')).toBeVisible({ timeout: 1800 })
  await expect(b.getByText(/disconnected/i)).toBeVisible()
  await move(b, 'e7', 'e5')
  await p.reload()
  await btn(p, 'Rejoin game').click()
  await expect(p).toHaveURL(url)
  await expect(board(p)).toHaveAttribute('data-ply', '2')
  await move(p, 'g1', 'f3')
  await expect(b.getByText(/disconnected/i)).toHaveCount(0)
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await btn(p, 'New game').click()
  await expect(btn(p, 'Rejoin game')).toHaveCount(0)
  await b.context().close()
})

test('a spectator cannot accidentally replace a saved player seat', async ({ page: p, browser }) => {
  await p.goto('./')
  await lobby(p)
  const own = p.url()
  await p.goBack()
  const another = await browser.newPage()
  await another.goto(new URL('.', own).href)
  await lobby(another)
  await p.goto(another.url())
  await expect(btn(p, 'Join as White B')).toBeVisible()
  await btn(p, 'Leave room').click()
  await expect(btn(p, 'Rejoin room')).toBeVisible({ timeout: 1800 })
  await btn(p, 'Rejoin room').click()
  await expect(p).toHaveURL(own)
  await btn(p, 'Leave room').click()
  await expect(btn(p, 'Rejoin room')).toHaveCount(0)
  await another.close()
})

test('mobile practice expands either board, shows a playable pocket, and keeps positions when collapsed', async ({
  browser,
  browserName,
  baseURL,
}) => {
  const p = await browser.newPage({
    viewport: { width: 350, height: 760 },
    isMobile: browserName !== 'firefox',
    hasTouch: true,
  })
  await p.goto(baseURL!)
  await expect(btn(p, 'Expand board A')).toBeVisible({ timeout: 1500 })
  await btn(p, 'Expand board A').tap()
  const size = await board(p).locator('cg-board').boundingBox()
  expect(size?.width).toBeGreaterThan(300)
  for (const uci of ['e2e4', 'd7d5', 'e4d5']) await move(p, uci.slice(0, 2), uci.slice(2), 0, false, true)
  await btn(p, 'Board B').tap()
  await move(p, 'd2', 'd4', 1, false, true)
  const pawn = board(p, 1).getByRole('button', { name: 'Drop black pawn' })
  const box = await pawn.boundingBox()
  expect(box?.width).toBeGreaterThanOrEqual(32)
  expect(box?.height).toBeGreaterThanOrEqual(32)
  await pawn.tap()
  await square(p, 'd2', 1, true)
  await expectDroppedPiece(p, 1, 'black pawn', 'd2')
  await expect(board(p, 1)).toHaveAttribute('data-ply', '2')
  await btn(p, 'Show both boards').tap()
  await expect(board(p)).toBeVisible()
  await expect(board(p, 1)).toBeVisible()
  await expect(board(p)).toHaveAttribute('data-ply', '3')
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(350)
})

test('teammates can ask for each pocket piece from the board and other players never see requests', async ({
  page: p,
  browser,
}) => {
  await p.goto('./')
  await lobby(p)
  const friend = await guest(browser, p, 'Black B')
  const opponent = await guest(browser, p, 'Black A')
  await btn(p, 'Fill with computers').click()
  await start(p)
  await p.setViewportSize({ width: 320, height: 768 })
  await expect(btn(p, 'Request pawn')).toBeVisible({ timeout: 1500 })
  await expect(btn(p, 'Board B').locator('time')).toBeVisible()
  for (const role of ['pawn', 'knight', 'bishop', 'rook', 'queen']) {
    await btn(p, 'Request ' + role).click()
    await expect(friend.locator('.messages')).toContainText('Need a ' + role)
    await expect(friend.getByRole('status')).toContainText('requested a ' + role)
    await expect(opponent.getByText('Need a ' + role)).toHaveCount(0)
    await expect(btn(opponent, 'Request ' + role)).toHaveCount(0)
  }
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await expect(btn(friend, 'New game')).toBeVisible()
  await friend.context().close()
  await opponent.context().close()
})

test('two-player Bughouse lets both friends play and transfer on both boards without computers', async ({
  page: p,
  browser,
}) => {
  await p.goto('./')
  await expect(btn(p, '2 players')).toBeVisible({ timeout: 1200 })
  await btn(p, '2 players').click()
  await expect(toggle(p, 'Checkmate')).toBeChecked()
  await expect(toggle(p, 'Capture the king')).toBeChecked()
  await expect(p.locator('cg-board')).toHaveCount(2)
  await lobby(p)
  const friend = await guest(browser, p, 'Black A + White B')
  await expect(btn(p, 'Fill with computers')).toHaveCount(0)
  await start(p)
  await expect(board(friend, 1)).toHaveAttribute('data-active', 'true')
  await Promise.all([move(friend, 'd2', 'd4', 1), move(p, 'e2', 'e4')])
  await expect(board(friend)).toHaveAttribute('data-ply', '1')
  await move(friend, 'd7', 'd5')
  await expect(board(p)).toHaveAttribute('data-ply', '2')
  await move(p, 'e4', 'd5')
  await board(p, 1).getByRole('button', { name: 'Drop black pawn' }).click()
  await square(p, 'e5', 1)
  await expect(board(friend, 1)).toHaveAttribute('data-ply', '2')
  await move(friend, 'd8', 'd5')
  await board(friend, 1).getByRole('button', { name: 'Drop white pawn' }).click()
  await square(friend, 'c5', 1)
  await expect(board(p, 1)).toHaveAttribute('data-ply', '3')
  await expect(p.getByLabel('Message your opponent')).toBeVisible()
  await btn(friend, 'Resign').click()
  await btn(friend, 'Confirm resignation').click()
  await expect(p.getByRole('heading', { name: 'You won' })).toBeVisible()
  await btn(p, 'New game').click()
  await btn(p, 'Game history').click()
  await p
    .getByRole('button', { name: /Review Bughouse/ })
    .first()
    .click()
  await btn(p, 'Previous move').click()
  await expect(board(p, 1)).toHaveAttribute('data-ply', '2')
  await btn(p, 'Final position').click()
  await expect(board(p, 1)).toHaveAttribute('data-ply', '3')
  await friend.context().close()
})

test('a guest can set their name after opening the invite, before taking a seat', async ({
  page: p,
  browser,
}) => {
  await p.goto('./')
  await lobby(p)
  const guestPage = await browser.newPage()
  await guestPage.goto(p.url())
  await expect(btn(guestPage, 'Join as Black A')).toBeVisible()
  await btn(guestPage, 'Edit guest name').click()
  await guestPage.getByLabel('Display name').fill('Nora')
  await btn(guestPage, 'Save').click()
  await btn(guestPage, 'Join as Black A').click()
  await expect(p.locator('[data-seat="Black A"]')).toContainText('Nora', { timeout: 2000 })
  await guestPage.reload()
  await expect(guestPage.locator('[data-seat="Black A"]')).toContainText('Nora')
  await guestPage.close()
})

test('a disconnected player flags on server time and reconnects to the same result', async ({
  page: p,
  browser,
}) => {
  test.setTimeout(65000)
  await p.goto('./')
  await btn(p, 'Crazyhouse').click()
  await btn(p, 'Custom').click()
  await p.getByLabel('Minutes per side').fill('0.25')
  await btn(p, 'Apply').click()
  await expect(board(p).getByText('00:15')).toHaveCount(2)
  await lobby(p)
  const b = await guest(browser, p, 'Black')
  const url = b.url()
  await start(p)
  await move(p, 'e2', 'e4')
  await expect(board(b)).toHaveAttribute('data-ply', '1')
  await b.goto('about:blank')
  await expect(p.getByText(/disconnected/i)).toBeVisible()
  await expect(p.getByRole('heading', { name: 'You won' })).toBeVisible({ timeout: 26000 })
  await expect(p.getByText(/By time/)).toBeVisible()
  await b.goto(url)
  await expect(b.getByRole('heading', { name: 'You lost' })).toBeVisible()
  await expect(b.getByText(/By time/)).toBeVisible()
  await b.context().close()
})

const captures = ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'f1b5', 'c8d7', 'b5d7', 'b8d7']
const openRanks = ['e2e4', 'd7d5', 'c2c4', 'f7f5']
const drops = [
  ['white pawn', 'd7'],
  ['black bishop', 'e2'],
  ['white bishop', 'f7'],
  ['black pawn', 'c2'],
]

async function expectDroppedPiece(p: Page, i: number, role: string, dest: string) {
  const b = board(p, i)
  const target = await point(p, dest, i)
  // Chessground retains hidden highlights for reuse after ordinary moves.
  const last = b.locator('square.last-move:visible')
  await expect(last).toHaveCount(1)
  const actual = await last.boundingBox()
  expect(Math.abs(actual!.x + actual!.width / 2 - target.x)).toBeLessThan(2)
  expect(Math.abs(actual!.y + actual!.height / 2 - target.y)).toBeLessThan(2)
  await expect
    .poll(() =>
      b.locator('cg-board piece.' + role.replace(' ', '.')).evaluateAll(
        (pieces, center) =>
          pieces.some((piece) => {
            const rect = piece.getBoundingClientRect()
            return (
              Math.abs(rect.x + rect.width / 2 - center.x) < 2 &&
              Math.abs(rect.y + rect.height / 2 - center.y) < 2
            )
          }),
        target,
      ),
    )
    .toBe(true)
}

// A toolbar or player status can move the board without resizing it.
async function dropAfterShift(
  p: Page,
  i: number,
  role: string,
  dest: string,
  shift: number,
  drag: boolean,
) {
  const b = board(p, i)
  const ply = Number(await b.getAttribute('data-ply'))
  const reserve = b.getByRole('button', { name: 'Drop ' + role })
  await expect(reserve).toBeEnabled()
  if (drag) {
    await reserve.hover()
    await p.mouse.down()
  } else await reserve.click()
  await b.evaluate((a, dy) => {
    a.style.transform = 'translateY(' + dy + 'px)'
  }, shift)
  const target = await point(p, dest, i)
  await p.mouse.move(target.x, target.y, { steps: drag ? 10 : 1 })
  await expect(b.locator('.drop-target:not(.blocked)')).toHaveAttribute('data-square', dest)
  if (drag) {
    // The piece follows the pointer within a square, even if the board moved
    // after the start of the drag. Only the square highlight stays snapped.
    const ghost = p.locator('.drop-ghost')
    const end = { x: Math.round(target.x) - 6, y: Math.round(target.y) + 7 }
    await p.mouse.move(end.x, end.y)
    await expect
      .poll(async () => {
        const rect = await ghost.boundingBox()
        return rect
          ? Math.hypot(rect.x + rect.width / 2 - end.x, rect.y + rect.height / 2 - end.y)
          : Infinity
      })
      .toBeLessThan(2)
    await p.mouse.up()
    await expect(ghost).toHaveCount(0)
  } else await p.mouse.click(target.x, target.y)
  await expect(b).toHaveAttribute('data-ply', String(ply + 1))
  await expectDroppedPiece(p, i, role, dest)
}

test('pawns and bishops land on the exact second and seventh rank squares after layout shifts', async ({
  page: p,
}) => {
  await p.goto('./')
  for (const m of captures) await move(p, m.slice(0, 2), m.slice(2))
  for (const m of openRanks) await move(p, m.slice(0, 2), m.slice(2), 1)
  for (const [n, [role, dest]] of drops.entries()) {
    if (n === 2) await btn(p, 'Flip boards').click()
    await dropAfterShift(p, 1, role, dest, [43, -13, 44, -12][n], n === 1 || n === 2)
  }
})

test('online opponents see each pawn and bishop drop on the same square', async ({ page: p, browser }) => {
  await p.goto('./')
  await btn(p, '2 players').click()
  await lobby(p)
  const opponent = await guest(browser, p, 'Black A + White B')
  await start(p)
  await expect(board(opponent, 1)).toHaveAttribute('data-active', 'true')
  for (const [i, list] of [captures, openRanks].entries()) {
    for (const [n, m] of list.entries()) {
      const who = n % 2 === i ? p : opponent
      await expect(board(who, i)).toHaveAttribute('data-ply', String(n))
      await move(who, m.slice(0, 2), m.slice(2), i)
    }
  }
  for (const [n, [role, dest]] of drops.entries()) {
    const [who, other] = n % 2 ? [p, opponent] : [opponent, p]
    await expect(board(who, 1)).toHaveAttribute('data-ply', String(4 + n))
    await dropAfterShift(who, 1, role, dest, n < 2 ? 41 : -8, n === 0 || n === 3)
    await expect(board(other, 1)).toHaveAttribute('data-ply', String(5 + n))
    await expectDroppedPiece(other, 1, role, dest)
  }
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await opponent.context().close()
})

test('Crazyhouse supports second and seventh rank pocket drops in standard check mode', async ({
  page: p,
}) => {
  await p.goto('./')
  await btn(p, 'Crazyhouse').click()
  for (const m of [...captures, 'a2a3', 'd7f6']) await move(p, m.slice(0, 2), m.slice(2))
  await dropAfterShift(p, 0, 'white bishop', 'e2', 54, true)
  await dropAfterShift(p, 0, 'black pawn', 'd7', -4, false)
})

test('one private premove per board supports replacing, canceling, flipping and automatic instant replies', async ({
  page: p,
  browser,
}) => {
  await p.goto('./')
  await btn(p, '2 players').click()
  await lobby(p)
  const other = await guest(browser, p, 'Black A + White B')
  await start(p)
  await expect(board(other)).toHaveAttribute('data-active', 'true')
  await move(p, 'e2', 'e4')
  await expect(board(other)).toHaveAttribute('data-ply', '1')
  const cancelA = board(p).getByRole('button', { name: /Cancel premove/ })
  const cancelB = board(p, 1).getByRole('button', { name: /Cancel premove/ })
  await square(p, 'g1')
  await square(p, 'f3')
  await expect(cancelA).toContainText('g1–f3')
  await square(p, 'b1')
  await square(p, 'c3')
  await expect(cancelA).toContainText('b1–c3')
  const startB = await point(p, 'c7', 1),
    endB = await point(p, 'c5', 1)
  await p.mouse.move(startB.x, startB.y)
  await p.mouse.down()
  await p.mouse.move(endB.x, endB.y, { steps: 9 })
  await p.mouse.up()
  await expect(cancelB).toContainText('c7–c5')
  await expect(other.getByRole('button', { name: /Cancel premove/ })).toHaveCount(0)
  await btn(p, 'Flip boards').click()
  await cancelA.click()
  await expect(cancelA).toHaveCount(0)
  await expect(cancelB).toBeVisible()
  await square(p, 'e4')
  await square(p, 'd5')
  await expect(cancelA).toContainText('e4–d5')
  await square(other, 'd7')
  await square(other, 'd5')
  await expect(board(other)).toHaveAttribute('data-ply', '3')
  await expect(cancelA).toHaveCount(0)
  await expect(cancelB).toContainText('c7–c5')
  await square(other, 'd2', 1)
  await square(other, 'd4', 1)
  await expect(board(p, 1)).toHaveAttribute('data-ply', '2')
  await expect(cancelB).toHaveCount(0)
  await board(p, 1).getByRole('button', { name: 'Drop black pawn' }).click()
  await square(p, 'd2', 1)
  await expect(cancelB).toContainText('P@d2')
  await expect(board(p, 1).locator('.queued .piece.black.pawn')).toBeVisible()
  await square(other, 'e2', 1)
  await square(other, 'e4', 1)
  await expect(board(p, 1)).toHaveAttribute('data-ply', '4')
  await expectDroppedPiece(p, 1, 'black pawn', 'd2')
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await expect(btn(p, 'Analyze game')).toBeVisible()
  // Black B never took a turn manually. Both the queued move and the
  // queued drop must preserve every millisecond of that player's clock.
  const remaining = await p.evaluate(() => {
    const game = JSON.parse(localStorage.getItem('bughouse.history')!)[0].game
    return game.boards[1].remaining.black
  })
  expect(remaining).toBe(180000)
  await other.context().close()
})
test('queued moves vanish on Escape, right click, disabled preferences or an illegal reply', async ({
  page: p,
  browser,
}) => {
  await p.goto('./')
  await btn(p, 'Crazyhouse').click()
  await lobby(p)
  const b = await guest(browser, p, 'Black')
  await start(p)
  await expect(board(b)).toHaveAttribute('data-active', 'true')
  const queue = b.getByRole('button', { name: /Cancel premove/ })
  for (const action of ['escape', 'right', 'preference', 'illegal']) {
    await square(b, 'd7')
    await square(b, action === 'illegal' ? 'e6' : 'd5')
    await expect(queue).toBeVisible()
    if (action === 'escape') await b.keyboard.press('Escape')
    if (action === 'right') await board(b).locator('cg-board').click({ button: 'right' })
    if (action === 'preference') {
      await btn(b, 'Settings').click()
      await toggle(b, 'Premoves').click()
      await btn(b, 'Close').click()
      await square(b, 'd7')
      await square(b, 'd5')
      await expect(queue).toHaveCount(0)
      await btn(b, 'Settings').click()
      await toggle(b, 'Premoves').click()
      await btn(b, 'Close').click()
    }
    if (action === 'illegal') await move(p, 'e2', 'e4')
    await expect(queue).toHaveCount(0)
  }
  await expect(board(b)).toHaveAttribute('data-ply', '1')
  await move(b, 'd7', 'd5')
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await b.context().close()
})

test('a full three-player room can trade the solo seat, then show live rematch votes to everyone', async ({
  page: p,
  browser,
}) => {
  await p.goto('./')
  await btn(p, '3 players').click()
  await lobby(p)
  const b = await guest(browser, p, 'Black A')
  const c = await guest(browser, p, 'White B')
  const solo = 'White A + Black B'
  await btn(b, 'Request swap with ' + solo).click()
  await expect(btn(b, 'Cancel request')).toBeVisible()
  await expect(btn(c, 'Accept swap')).toHaveCount(0)
  await btn(p, 'Decline').click()
  await expect(btn(b, 'Cancel request')).toHaveCount(0)
  await btn(p, 'Request swap with Black A').click()
  await btn(b, 'Accept swap').click()
  await expect(p.locator('[data-seat="Black A"]')).toContainText('You')
  await expect(b.locator('[data-seat="' + solo + '"]')).toContainText('You')
  await start(p)
  await expect(board(b)).toHaveAttribute('data-active', 'true')
  await move(b, 'e2', 'e4')
  await move(c, 'c2', 'c4', 1)
  await expect(board(b, 1)).toHaveAttribute('data-ply', '1')
  await move(b, 'e7', 'e5', 1)
  await move(p, 'e7', 'e5')
  await btn(c, 'Resign').click()
  await btn(c, 'Confirm resignation').click()
  const count = async (n: number) => {
    for (const page of [p, b, c])
      await expect(page.locator('.rematch-progress')).toContainText('Rematch ' + n + '/3')
  }
  await btn(b, 'Rematch').click()
  await count(1)
  await expect(c.locator('.toast')).toContainText(/rematch.*1\/3/i)
  await btn(c, 'Rematch').click()
  await count(2)
  await btn(c, 'Cancel rematch').click()
  await count(1)
  await btn(c, 'Rematch').click()
  await count(2)
  await btn(p, 'Rematch').click()
  for (const player of [p, b, c]) await expect(board(player)).toHaveAttribute('data-ply', '0')
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await btn(p, 'Back to room').click()
  await btn(b, 'Request swap with White B').click()
  await btn(c, 'Accept swap').click()
  await expect(c.locator('[data-seat="' + solo + '"]')).toContainText('You')
  await b.context().close()
  await c.context().close()
})

test('analysis can branch on either board, restore the original, and keep the saved match unmodified', async ({
  page: p,
  browser,
}) => {
  await p.goto('./')
  await btn(p, '2 players').click()
  await lobby(p)
  const b = await guest(browser, p, 'Black A + White B')
  await start(p)
  for (const [n, [who, i, uci]] of (
    [
      [p, 0, 'e2e4'],
      [b, 0, 'd7d5'],
      [p, 0, 'e4d5'],
      [b, 1, 'd2d4'],
    ] as const
  ).entries()) {
    await expect(who.locator('.notation-row button')).toHaveCount(n)
    await move(who, uci.slice(0, 2), uci.slice(2), i)
  }
  await expect(board(p, 1)).toHaveAttribute('data-ply', '1')
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await expect(btn(p, 'Game history')).toBeEnabled()
  await btn(p, 'Analyze game').click()
  await expect(p.getByRole('heading', { name: 'Analysis' })).toBeVisible()
  await expect(board(p, 1).getByRole('button', { name: 'Drop black pawn' })).toBeEnabled()
  await board(p, 1).getByRole('button', { name: 'Drop black pawn' }).click()
  await square(p, 'd2', 1)
  await expect(board(p, 1)).toHaveAttribute('data-ply', '2')
  await expect(p.getByText(/Variation from/)).toBeVisible()
  await expect(board(b, 1)).toHaveAttribute('data-ply', '1')
  await btn(p, 'Previous move').click()
  await expect(board(p, 1)).toHaveAttribute('data-ply', '1')
  await p.keyboard.press('ArrowRight')
  await expect(board(p, 1)).toHaveAttribute('data-ply', '2')
  await btn(p, 'Original moves').click()
  await expect(board(p, 1)).toHaveAttribute('data-ply', '1')
  await btn(p, 'Starting position').click()
  await move(p, 'g1', 'f3')
  await move(p, 'g8', 'f6')
  await expect(board(p, 1)).toHaveAttribute('data-ply', '0')
  await btn(p, 'Original moves').click()
  await btn(p, 'Final position').click()
  await expect(board(p)).toHaveAttribute('data-ply', '3')
  await expect(board(p, 1)).toHaveAttribute('data-ply', '1')
  await btn(b, 'Rematch').click()
  await expect(p.locator('.rematch-progress')).toContainText('Rematch 1/2')
  await btn(p, 'Exit analysis').click()
  await btn(p, 'New game').click()
  await p.reload()
  await btn(p, 'Game history').click()
  const saved = p.getByRole('button', { name: /Review Bughouse/ }).first()
  await expect(saved).toContainText('4 moves')
  await saved.click()
  await expect(board(p)).toHaveAttribute('data-ply', '3')
  await expect(board(p, 1)).toHaveAttribute('data-ply', '1')
  await btn(p, 'Analyze game').click()
  await btn(p, 'Previous move').click()
  await move(p, 'c2', 'c4', 1)
  await expect(p.locator('.notation-row button.variation')).toHaveCount(1)
  await b.context().close()
})
test('after checkmate, analysis opens before mate and a different reply leaves the stored result intact', async ({
  page: p,
  browser,
}) => {
  await p.goto('./')
  await btn(p, 'Crazyhouse').click()
  await lobby(p)
  const b = await guest(browser, p, 'Black')
  await start(p)
  for (const [i, m] of ['f2f3', 'e7e5', 'g2g4', 'd8h4'].entries()) {
    const who = i % 2 ? b : p
    await expect(board(who)).toHaveAttribute('data-ply', String(i))
    await move(who, m.slice(0, 2), m.slice(2))
  }
  await btn(p, 'Analyze game').click()
  await expect(board(p)).toHaveAttribute('data-ply', '3')
  await move(p, 'b8', 'c6')
  await expect(p.getByText('Nc6')).toBeVisible()
  await btn(p, 'Exit analysis').click()
  await expect(p.getByText('Qh4#')).toBeVisible()
  await btn(p, 'Game history').click()
  await expect(p.getByRole('button', { name: /Review Crazyhouse/ })).toContainText('You lost')
  await b.context().close()
})

test('phone users can cancel a premove by touch and reopen a match from the result panel', async ({
  browser,
  baseURL,
  browserName,
}) => {
  const p = await browser.newPage({
    viewport: { width: 320, height: 720 },
    hasTouch: true,
    isMobile: browserName !== 'firefox',
  })
  await p.goto(baseURL!)
  await btn(p, '3 players').tap()
  await lobby(p)
  const b = await guest(browser, p, 'Black A')
  const c = await guest(browser, p, 'White B')
  await start(p)
  await btn(p, 'Board B').tap()
  await square(p, 'e7', 1, true)
  await square(p, 'e5', 1, true)
  const cancel = board(p, 1).getByRole('button', { name: /Cancel premove/ })
  await expect(cancel).toContainText('e7–e5')
  await cancel.tap()
  await expect(cancel).toHaveCount(0)
  await move(c, 'd2', 'd4', 1)
  await expect(board(p, 1)).toHaveAttribute('data-ply', '1')
  await move(p, 'e7', 'e6', 1, false, true)
  await btn(c, 'Resign').click()
  await btn(c, 'Confirm resignation').click()
  await btn(p, 'Match history').tap({ timeout: 4500 })
  const saved = p.getByRole('button', { name: /Review Bughouse/ }).first()
  await expect(saved).toContainText('2 moves')
  await saved.tap()
  await btn(p, 'Analyze game').tap()
  await expect(btn(p, 'Board B')).toHaveAttribute('aria-pressed', 'true')
  await btn(p, 'Step back').tap()
  await expect(board(p, 1)).toHaveAttribute('data-ply', '1')
  await move(p, 'c7', 'c5', 1, false, true)
  await expect(p.getByText(/Variation from/)).toBeVisible()
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await btn(p, 'Exit analysis').tap()
  await btn(p, 'Back to room').tap()
  await expect(btn(p, 'Start game')).toBeVisible()
  await b.context().close()
  await c.context().close()
})

test('a replay freezes both boards at the instant of the selected move', async ({ page: p }) => {
  const { defaults, play, startGame } = await import('../src/game/match')
  const { createRoom, snapshot } = await import('../src/game/room')
  const r = createRoom(defaults(4), { name: 'Example', key: 'test' }, 0)
  r.game = startGame(r.options, 1000)
  play(r.game, 0, 'e2e4', 6000)
  play(r.game, 1, 'd2d4', 26000)
  play(r.game, 0, 'e7e5', 31000)
  r.game.result = { winner: 1, at: 32000, board: 0, reason: 'resign' }
  const view = snapshot(r, 'test', new Set(['test']))
  await p.addInitScript((v) => localStorage.setItem('bughouse.history', JSON.stringify([v])), view)
  await p.goto('./')
  await btn(p, 'Game history').click()
  await p
    .getByRole('button', { name: /Review Bughouse/ })
    .first()
    .click()
  await btn(p, 'Previous move').click()
  await expect(board(p).getByLabel('black clock')).toHaveText('02:40', { timeout: 1800 })
  await expect(board(p, 1).getByLabel('white clock')).toHaveText('02:35')
  await btn(p, 'Previous move').click()
  await expect(board(p, 1).getByLabel('white clock')).toHaveText('02:55')
  await btn(p, 'Final position').click()
  await expect(board(p, 1).getByLabel('black clock')).toHaveText('02:54')
})
test('a browser that cannot save history can still analyze until the tab closes', async ({
  page: p,
  browser,
}) => {
  await p.addInitScript(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'bughouse.history') throw new DOMException('Quota', 'QuotaExceededError')
      original.call(this, key, value)
    }
  })
  await p.goto('./')
  await btn(p, 'Crazyhouse').click()
  await lobby(p)
  const b = await guest(browser, p, 'Black')
  await start(p)
  await move(p, 'd2', 'd4')
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await btn(p, 'New game').click()
  await btn(p, 'Game history').click()
  await expect(p.getByRole('dialog')).toContainText('only in this tab', { timeout: 1900 })
  await p.getByRole('button', { name: /Review Crazyhouse/ }).click()
  await expect(board(p)).toHaveAttribute('data-ply', '1')
  await b.context().close()
})

async function boardRects(p: Page) {
  return p.evaluate(async () => {
    await document.fonts.ready
    return Array.from(document.querySelectorAll('cg-board'), (board) => {
      const { x, y, width, height } = board.getBoundingClientRect()
      return [x, y, width, height]
    })
  })
}

test('the boards stay put as notation fills, pockets change and draw offers appear', async ({
  page: p,
  browser,
}) => {
  test.setTimeout(90000)
  await p.setViewportSize({ width: 1280, height: 720 })
  await p.goto('./')
  await btn(p, '2 players').click()
  await lobby(p)
  const b = await guest(browser, p, 'Black A + White B')
  await start(p)
  await expect(board(b)).toHaveAttribute('data-active', 'true')
  const aRects = await boardRects(p),
    bRects = await boardRects(b)
  const line = [
    ...captures,
    'b1c3',
    'd5c6',
    'g1f3',
    'g8f6',
    'd2d4',
    'e7e6',
    'c1e3',
    'f8b4',
    'd1d2',
    'b4c3',
    'b2c3',
    'e8g8',
    'e1g1',
    'f6e4',
    'd2d3',
    'e4f6',
    'f3e5',
    'c6e4',
    'e5d7',
    'f6d7',
    'd3e4',
    'f7f5',
  ]
  for (const [i, m] of line.entries()) {
    const who = i % 2 ? b : p
    await expect(board(who)).toHaveAttribute('data-ply', String(i))
    await move(who, m.slice(0, 2), m.slice(2))
    await expect(board(i % 2 ? p : b)).toHaveAttribute('data-ply', String(i + 1))
    expect(await boardRects(p), 'Host after ' + m).toEqual(aRects)
    expect(await boardRects(b), 'Guest after ' + m).toEqual(bRects)
  }
  await expect
    .poll(() =>
      p
        .locator('.moves')
        .evaluate((el) => el.scrollTop > 0 && el.scrollHeight - el.clientHeight - el.scrollTop < 2),
    )
    .toBe(true)
  // A may be many moves ahead. The latest move on B must stay visible
  // without scrolling the document or displacing the playing surfaces.
  await move(b, 'd2', 'd4', 1)
  await expect(p.locator('.moves .chosen')).toHaveText('d4')
  await expect(p.locator('.moves .chosen')).toBeInViewport({ ratio: 0.95, timeout: 1800 })
  expect(await boardRects(p)).toEqual(aRects)
  await board(p, 1).getByRole('button', { name: 'Drop black pawn' }).click()
  await square(p, 'd2', 1)
  await expect(board(p, 1)).toHaveAttribute('data-ply', '2')
  expect(await boardRects(p)).toEqual(aRects)
  await btn(p, 'Offer draw').click()
  await expect(btn(b, 'Accept draw')).toBeVisible()
  expect(await boardRects(p)).toEqual(aRects)
  expect(await boardRects(b)).toEqual(bRects)
  await btn(p, 'Cancel offer').click()
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await btn(p, 'Analyze game').click()
  expect(await boardRects(p)).toEqual(aRects)
  await btn(p, 'Starting position').click()
  expect(await boardRects(p)).toEqual(aRects)
  await b.context().close()
})
test('compact phone boards never shift when a pocket fills and empties', async ({ page: p }) => {
  await p.setViewportSize({ width: 340, height: 812 })
  await p.goto('./')
  await p.locator('.boards').scrollIntoViewIfNeeded()
  const first = await boardRects(p)
  for (const uci of ['e2e4', 'd7d5', 'e4d5']) {
    await move(p, uci.slice(0, 2), uci.slice(2))
    expect(await boardRects(p), uci).toEqual(first)
  }
  await move(p, 'd2', 'd4', 1)
  await board(p, 1).getByRole('button', { name: 'Drop black pawn' }).click()
  await square(p, 'd2', 1)
  await expect(board(p, 1)).toHaveAttribute('data-ply', '2')
  expect(await boardRects(p)).toEqual(first)
})

async function typeMessage(p: Page, to: string, text: string) {
  const input = p.getByLabel('Message ' + to, { exact: true })
  await input.fill(text)
  await input.press('Enter')
  await expect(p.locator('.messages')).toContainText(text)
}

test('a fifth visitor watches both boards live and can rewind independently of the players', async ({
  page: p,
  browser,
}) => {
  test.setTimeout(90000)
  await p.goto('./')
  await lobby(p)
  const b = await guest(browser, p, 'Black A')
  const c = await guest(browser, p, 'White B')
  const d = await guest(browser, p, 'Black B')
  await start(p)
  const viewer = await browser.newPage({ viewport: { width: 1024, height: 710 } })
  await viewer.goto(p.url())
  await expect(viewer.getByText('Spectating live', { exact: true })).toBeVisible()
  await expect(p.getByText('1 watching')).toBeVisible()
  for (const action of ['Resign', 'Offer draw', 'Request pawn', 'Team chat'])
    await expect(btn(viewer, action)).toHaveCount(0)
  await expect(board(viewer)).toHaveAttribute('data-active', 'false')
  await expect(btn(viewer, 'Leave room')).toBeInViewport({ ratio: 0.99 })
  const fixed = await boardRects(viewer)
  await square(viewer, 'e2')
  await square(viewer, 'e4')
  await expect(board(viewer)).toHaveAttribute('data-ply', '0')
  await move(p, 'e2', 'e4')
  await expect(board(viewer)).toHaveAttribute('data-ply', '1')
  await move(b, 'd7', 'd5')
  await expect(board(p)).toHaveAttribute('data-ply', '2')
  await move(p, 'e4', 'd5')
  await expect(board(viewer, 1).getByLabel('Drop black pawn')).toHaveClass(/has/)
  await expect(board(viewer, 1).getByLabel('Drop black pawn')).toBeDisabled()
  await move(c, 'd2', 'd4', 1)
  await board(d, 1).getByLabel('Drop black pawn').click()
  await square(d, 'd2', 1)
  await expect(board(viewer, 1)).toHaveAttribute('data-ply', '2')
  await btn(viewer, 'Previous move').click()
  await expect(board(viewer, 1)).toHaveAttribute('data-ply', '1')
  await expect(board(viewer, 1).getByLabel('Drop black pawn')).toHaveClass(/has/)
  await move(b, 'd8', 'd5')
  await expect(viewer.locator('.review-controls')).toContainText('4 / 6')
  await expect(board(viewer)).toHaveAttribute('data-ply', '3')
  await btn(viewer, 'Back to live').click()
  await expect(board(viewer)).toHaveAttribute('data-ply', '4')
  await expect(board(viewer, 1)).toHaveAttribute('data-ply', '2')
  expect(await boardRects(viewer)).toEqual(fixed)
  await move(p, 'g1', 'f3')
  await expect(board(viewer)).toHaveAttribute('data-ply', '5')
  await btn(viewer, 'Leave room').click()
  await expect(p.getByText('0 watching')).toBeVisible()
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  for (const q of [viewer, b, c, d]) await q.context().close()
})

test('Everyone includes spectators while Team drafts and requests stay private, even after the result', async ({
  page: p,
  browser,
}) => {
  test.setTimeout(90000)
  await p.goto('./')
  await lobby(p)
  const partner = await guest(browser, p, 'Black B')
  const opponent = await guest(browser, p, 'Black A')
  await btn(p, 'Fill with computers').click()
  await start(p)
  const viewer = await p.context().newPage()
  await viewer.goto(new URL('.', p.url()).href)
  await btn(viewer, 'Join room').click()
  await viewer.getByLabel('Room code or link').fill(p.url().replace('#room/', '#watch/'))
  await btn(viewer, 'Join').click()
  await expect(viewer.getByText('Spectating live', { exact: true })).toBeVisible()
  await expect(btn(viewer, 'Team chat')).toHaveCount(0)
  await expect(btn(p, 'Copy spectator link')).toBeVisible()
  await expect(p.locator('.playing')).toContainText('1 watching')
  const fixed = await boardRects(p)
  await expect(btn(p, 'Team chat')).toHaveAttribute('aria-pressed', 'true')
  await p.getByLabel('Message your partner').fill('Trap on e7')
  await btn(p, 'Everyone chat').click()
  await expect(p.getByLabel('Message everyone')).toHaveValue('')
  await typeMessage(p, 'everyone', 'Ready friends?')
  await expect(viewer.locator('.messages')).toContainText('Ready friends?')
  await expect(opponent.locator('.messages')).toContainText('Ready friends?')
  await expect(btn(partner, 'Everyone chat').getByLabel('Unread messages')).toBeVisible()
  await btn(partner, 'Everyone chat').click()
  await expect(partner.locator('.messages')).toContainText('Ready friends?')
  await btn(p, 'Team chat').click()
  await expect(p.getByLabel('Message your partner')).toHaveValue('Trap on e7')
  await p.getByLabel('Message your partner').press('Enter')
  await btn(p, 'Request knight').click()
  await expect(btn(partner, 'Team chat').getByLabel('Unread messages')).toBeVisible()
  await btn(partner, 'Team chat').click()
  await expect(partner.locator('.messages')).toContainText('Trap on e7')
  await expect(partner.locator('.messages')).toContainText('Need a knight')
  await typeMessage(viewer, 'everyone', 'Nice play')
  await expect(opponent.locator('.messages')).toContainText('Nice play')
  await expect(opponent.locator('.messages')).toContainText('Spectator')
  for (const q of [opponent, viewer])
    await expect(q.locator('.messages')).not.toContainText(/Trap on e7|Need a knight/)
  await expect(p.locator('.messages')).not.toContainText('Nice play')
  expect(await boardRects(p)).toEqual(fixed)
  expect(await p.evaluate(() => JSON.parse(localStorage.getItem('bughouse.recent')!).inGame)).toBe(true)
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await expect(btn(viewer, 'Rematch')).toHaveCount(0)
  await btn(viewer, 'Match chat').click()
  await typeMessage(viewer, 'everyone', 'Good game!')
  await btn(p, 'Match chat').click()
  await btn(p, 'Everyone chat').click()
  await expect(p.locator('.messages')).toContainText('Good game!')
  expect(await p.evaluate(() => localStorage.getItem('bughouse.history'))).not.toMatch(
    /Trap on e7|Nice play|Ready friends/,
  )
  await btn(p, 'Close').click()
  await btn(p, 'Back to room').click()
  await expect(viewer.locator('.lobby')).toContainText('Spectating')
  await btn(p, 'Remove White B').click()
  await expect(viewer.getByRole('button', { name: /Join as/ })).toHaveCount(0)
  await viewer.close()
  for (const q of [partner, opponent]) await q.context().close()
})

test('a watch link works on phones, survives rematch and leaves opponent chat private in Crazyhouse', async ({
  page: p,
  browser,
  browserName,
}) => {
  test.setTimeout(90000)
  await p.goto('./')
  await btn(p, 'Crazyhouse').click()
  await lobby(p)
  const b = await guest(browser, p, 'Black')
  await start(p)
  const link = p.url().replace('#room/', '#watch/')
  // Exercise the manual share fallback for browsers without clipboard permission.
  await p.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
  })
  await btn(p, 'Copy spectator link').click()
  await expect(p.getByRole('dialog').getByRole('textbox')).toHaveValue(link)
  await btn(p, 'Close').click()
  const watcher = await browser.newPage({
    viewport: { width: 360, height: 760 },
    isMobile: browserName !== 'firefox',
    hasTouch: true,
  })
  await watcher.goto(link)
  await expect(watcher.getByText('Spectating live')).toBeVisible()
  await expect(btn(watcher, 'Opponent chat')).toHaveCount(0)
  await typeMessage(p, 'your opponent', 'My private greeting')
  await expect(b.locator('.messages')).toContainText('My private greeting')
  await btn(b, 'Everyone chat').click()
  await typeMessage(b, 'everyone', 'Hello folks')
  await expect(watcher.locator('.messages')).toContainText('Hello folks')
  await expect(watcher.locator('.messages')).not.toContainText('My private greeting')
  await move(p, 'e2', 'e4')
  await expect(board(watcher)).toHaveAttribute('data-ply', '1')
  await watcher.getByLabel('Message everyone').fill('Interesting opening')
  await watcher.getByLabel('Message everyone').press('ArrowLeft')
  await expect(board(watcher)).toHaveAttribute('data-ply', '1')
  await btn(watcher, 'Step back').tap()
  await expect(board(watcher)).toHaveAttribute('data-ply', '0')
  await expect(watcher.locator('.clock.running')).toHaveCount(0)
  await move(b, 'e7', 'e5')
  await expect(watcher.locator('.review-controls')).toContainText('0 / 2')
  await btn(watcher, 'Resume live game').tap()
  await expect(board(watcher)).toHaveAttribute('data-ply', '2')
  await expect(watcher.locator('.clock.running')).toHaveCount(1)
  await expect(watcher.getByLabel('Message everyone')).toHaveValue('Interesting opening')
  await watcher.reload()
  await expect(board(watcher)).toHaveAttribute('data-ply', '2')
  await expect(watcher.locator('.messages')).toContainText('Hello folks')
  await expect(watcher.locator('.messages')).not.toContainText('My private greeting')
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await expect(watcher.getByText('Black won')).toBeVisible()
  await btn(b, 'Rematch').click()
  await expect(watcher.locator('.rematch-progress')).toContainText('Rematch 1/2')
  await btn(p, 'Rematch').click()
  await expect(watcher.getByText('Spectating live')).toBeVisible()
  await expect(board(watcher)).toHaveAttribute('data-ply', '0')
  await expect(watcher.locator('.messages')).not.toContainText('Hello folks')
  await expect(p.locator('.messages')).not.toContainText('My private greeting')
  await expect(btn(watcher, 'Resign')).toHaveCount(0)
  expect(await watcher.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await watcher.close()
  await b.context().close()
})

test('the solo player has Everyone chat and never receives partner-only requests', async ({
  page: p,
  browser,
}) => {
  await p.goto('./')
  await btn(p, '3 players').click()
  await lobby(p)
  const b = await guest(browser, p, 'Black A')
  const c = await guest(browser, p, 'White B')
  await start(p)
  await expect(btn(p, 'Team chat')).toHaveCount(0)
  await expect(p.getByLabel('Message everyone')).toBeVisible()
  await typeMessage(p, 'everyone', 'Two boards today')
  await btn(b, 'Request bishop').click()
  await expect(c.locator('.messages')).toContainText('Need a bishop')
  await btn(c, 'Everyone chat').click()
  await expect(c.locator('.messages')).toContainText('Two boards today')
  await typeMessage(c, 'everyone', 'Good luck')
  await expect(p.locator('.messages')).toContainText('Good luck')
  await expect(p.locator('.messages')).not.toContainText('Need a bishop')
  await btn(b, 'Resign').click()
  await btn(b, 'Confirm resignation').click()
  await expect(p.getByText('You won')).toBeVisible()
  await b.context().close()
  await c.context().close()
})

test('opponent consent rewinds only Board A and returns a transferred piece while a spectator watches', async ({
  page: p,
  browser,
}) => {
  test.setTimeout(90000)
  await p.goto('./')
  await lobby(p)
  const b = await guest(browser, p, 'Black A'),
    c = await guest(browser, p, 'White B'),
    d = await guest(browser, p, 'Black B')
  await start(p)
  const viewer = await browser.newPage()
  await viewer.goto(p.url())
  await expect(viewer.getByText('Spectating live')).toBeVisible()
  const fixed = await boardRects(p)
  const request = btn(p, 'Request takeback on Board A')
  await expect(request).toBeDisabled({ timeout: 1500 })
  await expect(btn(p, 'Request takeback on Board B')).toHaveCount(0)
  await move(p, 'e2', 'e4')
  await expect(board(b)).toHaveAttribute('data-ply', '1')
  await move(b, 'd7', 'd5')
  await expect(board(p)).toHaveAttribute('data-ply', '2')
  await move(p, 'e4', 'd5')
  await request.click()
  await expect(btn(b, 'Accept takeback on Board A')).toBeVisible()
  await expect(b.locator('.takebacks')).toContainText('exd5')
  for (const q of [c, d, viewer]) await expect(btn(q, 'Accept takeback on Board A')).toHaveCount(0)
  expect(await boardRects(p)).toEqual(fixed)
  await move(c, 'd2', 'd4', 1)
  const transferred = board(d, 1).getByLabel('Drop black pawn')
  await expect(transferred).toBeEnabled()
  await transferred.hover()
  await d.mouse.down()
  const squareD2 = await point(d, 'd2', 1)
  await d.mouse.move(squareD2.x, squareD2.y, { steps: 8 })
  await expect(d.locator('.drop-ghost')).toBeVisible()
  await expect(board(d, 1).locator('.drop-layer')).toBeVisible()
  await expect(board(viewer, 1)).toHaveAttribute('data-ply', '1')
  await btn(viewer, 'Previous move').click()
  await expect(board(viewer, 1)).toHaveAttribute('data-ply', '0')
  await btn(b, 'Accept takeback on Board A').click()
  await expect(board(d, 1).locator('.drop-layer')).toHaveCount(0)
  await expect(d.locator('.drop-ghost')).toHaveCount(0)
  await d.mouse.up()
  await expect(viewer.getByText('Spectating live')).toBeVisible()
  for (const q of [p, b, c, d, viewer]) {
    await expect(board(q)).toHaveAttribute('data-ply', '2')
    await expect(board(q, 1)).toHaveAttribute('data-ply', '1')
    await expect(board(q, 1).getByLabel('Drop black pawn')).not.toHaveClass(/has/)
    await expect(q.locator('.moves')).not.toContainText('exd5')
  }
  expect(await boardRects(p)).toEqual(fixed)
  await move(p, 'e4', 'd5')
  await board(d, 1).getByLabel('Drop black pawn').click()
  await square(d, 'd2', 1)
  await expect(board(p, 1)).toHaveAttribute('data-ply', '2')
  await request.click()
  await expect(p.getByRole('status')).toContainText('other board')
  await expect(btn(b, 'Accept takeback on Board A')).toHaveCount(0)
  await btn(d, 'Request takeback on Board B').click()
  await btn(c, 'Accept takeback on Board B').click()
  await expect(board(p, 1)).toHaveAttribute('data-ply', '1')
  await expect(board(d, 1).getByLabel('Drop black pawn')).toBeEnabled()
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await btn(p, 'Starting position').click()
  await btn(p, 'Final position').click()
  await expect(board(p)).toHaveAttribute('data-ply', '3')
  await expect(board(p, 1)).toHaveAttribute('data-ply', '1')
  await expect(p.locator('.moves .notation-row button')).toHaveCount(4)
  await btn(p, 'New game').click()
  await p.reload()
  await btn(p, 'Game history').click()
  const saved = p.getByRole('button', { name: /Review Bughouse/ }).first()
  await expect(saved).toContainText('4 moves')
  await saved.click()
  await btn(p, 'Analyze game').click()
  await expect(board(p, 1).getByLabel('Drop black pawn')).toBeEnabled()
  await board(p, 1).getByLabel('Drop black pawn').click()
  await square(p, 'e5', 1)
  await expect(board(p, 1)).toHaveAttribute('data-ply', '2')
  await btn(p, 'Previous move').click()
  await expect(board(p, 1)).toHaveAttribute('data-ply', '1')
  await btn(p, 'Original moves').click()
  await expect(p.locator('.moves .notation-row button')).toHaveCount(4)
  for (const who of [b, c, d, viewer]) await who.context().close()
})

test('a solo player can cancel or request separate takebacks on both boards on a phone', async ({
  page: p,
  browser,
}) => {
  await p.setViewportSize({ width: 320, height: 740 })
  await p.goto('./')
  await btn(p, '3 players').click()
  await lobby(p)
  const b = await guest(browser, p, 'Black A'),
    c = await guest(browser, p, 'White B')
  await start(p)
  const fixed = await boardRects(p)
  await move(p, 'd2', 'd4')
  await move(c, 'e2', 'e4', 1)
  await btn(p, 'Request takeback on Board A').click()
  await expect(btn(b, 'Accept takeback on Board A')).toBeVisible()
  await btn(p, 'Cancel takeback on Board A').click()
  await expect(btn(b, 'Accept takeback on Board A')).toHaveCount(0)
  await expect(board(b)).toHaveAttribute('data-ply', '1')
  await move(b, 'g8', 'f6')
  await expect(board(p)).toHaveAttribute('data-ply', '2')
  await btn(p, 'Request takeback on Board A').click()
  await expect(b.locator('.takebacks')).toContainText('d4 Nf6')
  await btn(p, 'Board B').click()
  await move(p, 'e7', 'e5', 1)
  await btn(p, 'Request takeback on Board B').click()
  await btn(c, 'Decline takeback on Board B').click()
  await expect(btn(p, 'Request takeback on Board B')).toBeEnabled()
  await expect(board(p, 1)).toHaveAttribute('data-ply', '2')
  await btn(b, 'Accept takeback on Board A').click()
  await expect(board(p)).toHaveAttribute('data-ply', '0')
  await expect(board(p, 1)).toHaveAttribute('data-ply', '2')
  await btn(p, 'Board A').click()
  expect(await boardRects(p)).toEqual(fixed)
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await move(p, 'e2', 'e4')
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await expect(p.locator('.moves')).not.toContainText('Nf6')
  await b.context().close()
  await c.context().close()
})

test('Crazyhouse takebacks restore both pockets and cancel stale premoves', async ({
  page: p,
  browser,
}) => {
  await p.goto('./')
  await btn(p, 'Crazyhouse').click()
  await lobby(p)
  const b = await guest(browser, p, 'Black')
  await start(p)
  const ask = btn(p, 'Request takeback')
  const accept = btn(b, 'Accept takeback')
  await move(p, 'e2', 'e4')
  await expect(board(b)).toHaveAttribute('data-ply', '1')
  await move(b, 'd7', 'd5')
  await expect(board(p)).toHaveAttribute('data-ply', '2')
  await move(p, 'e4', 'd5')
  await board(p).getByLabel('Drop white pawn').click()
  await square(p, 'e5')
  await expect(board(p).locator('.queued')).toBeVisible()
  await ask.click()
  await accept.click()
  for (const q of [p, b]) {
    await expect(board(q)).toHaveAttribute('data-ply', '2')
    await expect(board(q).getByLabel('Drop white pawn')).not.toHaveClass(/has/)
    await expect(board(q).locator('.queued')).toHaveCount(0)
  }
  await move(p, 'e4', 'd5')
  await expect(board(b)).toHaveAttribute('data-ply', '3')
  await move(b, 'd8', 'd5')
  await expect(board(p)).toHaveAttribute('data-ply', '4')
  await expect(board(p).getByLabel('Drop black pawn')).toHaveClass(/has/)
  await ask.click()
  await expect(b.locator('.takebacks')).toContainText('exd5 Qxd5')
  await accept.click()
  await expect(board(p)).toHaveAttribute('data-ply', '2')
  await expect(board(p).getByLabel('Drop black pawn')).not.toHaveClass(/has/)
  await expect(board(p).getByLabel('Drop white pawn')).not.toHaveClass(/has/)
  await move(p, 'g1', 'f3')
  await expect(board(b)).toHaveAttribute('data-ply', '3')
  await b.reload()
  await expect(board(b)).toHaveAttribute('data-ply', '3')
  await move(b, 'g8', 'f6')
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await expect(p.locator('.moves')).not.toContainText('exd5')
  await expect(p.locator('.moves')).toContainText('Nf6')
  await b.context().close()
})

test('two people playing both boards can decide simultaneous takebacks from a phone', async ({
  page: p,
  browser,
}) => {
  await p.setViewportSize({ width: 375, height: 760 })
  await p.goto('./')
  await btn(p, '2 players').click()
  await lobby(p)
  const b = await guest(browser, p, 'Black A + White B')
  await start(p)
  await move(p, 'd2', 'd4')
  await expect(board(b)).toHaveAttribute('data-ply', '1')
  await move(b, 'd7', 'd5')
  await move(b, 'e2', 'e4', 1)
  const otherTab = btn(p, 'Board B')
  await btn(b, 'Request takeback on Board B').click()
  await expect(otherTab).toHaveClass(/incoming-takeback/)
  await expect(btn(p, 'Accept takeback on Board B')).toBeHidden()
  await btn(b, 'Request takeback on Board A').click()
  await btn(p, 'Decline takeback on Board A').click()
  await expect(btn(b, 'Request takeback on Board A')).toBeEnabled()
  await expect(otherTab).toHaveClass(/incoming-takeback/)
  await otherTab.click()
  await btn(p, 'Accept takeback on Board B').click()
  await expect(board(b, 1)).toHaveAttribute('data-ply', '0')
  await expect(board(b)).toHaveAttribute('data-ply', '2')
  await expect(otherTab).not.toHaveClass(/incoming-takeback/)
  await move(b, 'd2', 'd4', 1)
  await expect(board(p, 1)).toHaveAttribute('data-ply', '1')
  await btn(b, 'Request takeback on Board B').click()
  await expect(btn(p, 'Accept takeback on Board B')).toBeVisible()
  await move(p, 'c7', 'c5', 1)
  await expect(btn(b, 'Cancel takeback on Board B')).toHaveCount(0)
  await expect(btn(p, 'Accept takeback on Board B')).toHaveCount(0)
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await b.context().close()
})

test('a computer accepts a takeback after replying, and play resumes from the restored position', async ({
  page: p,
}) => {
  await p.goto('./')
  await btn(p, 'Crazyhouse').click()
  await lobby(p)
  await btn(p, 'Fill with computers').click()
  await start(p)
  await move(p, 'e2', 'e4')
  await expect(board(p)).toHaveAttribute('data-ply', '2')
  await btn(p, 'Request takeback').click()
  await expect(board(p)).toHaveAttribute('data-ply', '0')
  await expect(btn(p, 'Request takeback')).toBeDisabled()
  await expect(p.locator('.moves')).not.toContainText('e4')
  await move(p, 'c2', 'c4')
  await expect(board(p)).toHaveAttribute('data-ply', '2')
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await expect(p.locator('.moves')).toContainText('c4')
})

test('a pocket drag crossing the opponent’s turn keeps tracking the pointer and rechecks the drop square', async ({
  page: p,
  browser,
}) => {
  await p.goto('./')
  await btn(p, 'Crazyhouse').click()
  await lobby(p)
  const b = await guest(browser, p, 'Black')
  await start(p)
  await move(p, 'e2', 'e4')
  await expect(board(b)).toHaveAttribute('data-ply', '1')
  await move(b, 'd7', 'd5')
  await expect(board(p)).toHaveAttribute('data-ply', '2')
  await move(p, 'e4', 'd5')
  await expect(board(b)).toHaveAttribute('data-ply', '3')

  const pawn = board(p).getByLabel('Drop white pawn')
  await expect(pawn).toBeEnabled()
  await pawn.hover()
  await p.mouse.down()
  const e5 = await point(p, 'e5')
  await p.mouse.move(e5.x, e5.y, { steps: 8 })
  const target = board(p).locator('.drop-target')
  await expect(target).toHaveAttribute('data-square', 'e5')
  await expect(target).not.toHaveClass(/blocked/)
  // Black occupies what used to be an available predrop square.
  await move(b, 'e7', 'e5')
  await expect(board(p)).toHaveAttribute('data-ply', '4')
  await expect(target).toHaveClass(/blocked/)
  await expect(p.locator('.drop-ghost')).toBeVisible()
  const e2 = await point(p, 'e2')
  await p.mouse.move(e2.x, e2.y, { steps: 6 })
  await expect(target).toHaveAttribute('data-square', 'e2')
  await expect(target).not.toHaveClass(/blocked/)
  await p.mouse.up()
  for (const q of [p, b]) {
    await expect(board(q)).toHaveAttribute('data-ply', '5')
    await expectDroppedPiece(q, 0, 'white pawn', 'e2')
  }
  await expect(p.locator('.drop-ghost')).toHaveCount(0)
  await btn(p, 'Resign').click()
  await btn(p, 'Confirm resignation').click()
  await b.context().close()
})

for (const [name, index, ending, expectedWinner] of [
  ['the knight takes the exposed king', 0, ['c7e8'], 'white'],
  ['passing up the capture lets the queen win', 1, ['a2a3', 'h4e1'], 'black'],
  ['ordinary mate wins immediately', 0, [], 'black'],
] as const)
  test('Bughouse with both switches on • ' + name, async ({ page: p, browser }) => {
    test.setTimeout(90000)
    await p.goto('./')
    await btn(p, '2 players').click()
    await expect(toggle(p, 'Checkmate')).toBeChecked()
    await expect(toggle(p, 'Capture the king')).toBeChecked()
    await lobby(p)
    const friend = await guest(browser, p, 'Black A + White B')
    const [white, black] = index ? [friend, p] : [p, friend]
    await start(p)
    await expect(board(friend, index)).toHaveAttribute('data-active', 'true')
    const line = ending.length ? 'f2f3 e7e5 g2g4 c7c6 b1c3 a7a6 c3d5 a6a5 d5c7 d8h4' : 'f2f3 e7e5 g2g4 d8h4'
    const moves = line.split(' ')
    for (const [ply, uci] of [...moves, ...ending].entries()) {
      const who = ply % 2 ? black : white
      await expect(board(who, index)).toHaveAttribute('data-ply', String(ply))
      if (ply === moves.length) {
        for (const q of [p, friend]) {
          await expect(btn(q, 'Resign')).toBeVisible()
          await expect(board(q, index).locator('square.check')).toHaveCount(0)
          await expect(q.locator('.moves')).toContainText('Qh4')
          await expect(q.locator('.moves')).not.toContainText('Qh4#')
        }
      }
      await move(who, uci.slice(0, 2), uci.slice(2), index)
    }
    for (const who of [white, black]) {
      const won = who === (expectedWinner === 'white' ? white : black)
      await expect(who.getByText(won ? 'You won' : 'You lost', { exact: true })).toBeVisible()
      await expect(who.getByText(ending.length ? /by king capture/i : /by checkmate/i)).toBeVisible()
    }
    if (ending.length === 1) {
      await btn(p, 'Analyze game').click()
      await expect(board(p, index)).toHaveAttribute('data-ply', '10')
      await move(p, 'a2', 'a3', index)
      await move(p, 'h4', 'e1', index)
      await expect(board(p, index)).toHaveAttribute('data-ply', '12')
      await btn(p, 'Original moves').click()
      await btn(p, 'Final position').click()
      await expect(board(p, index)).toHaveAttribute('data-ply', '11')
    }
    await friend.context().close()
  })
