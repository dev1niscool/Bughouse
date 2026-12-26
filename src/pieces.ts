// Original Staunton-style silhouettes on a 100-unit grid. All paths are
// constants. The same artwork is used by Chessground and the pocket buttons.
import type { Role } from 'chessops/types'

const shapes: Record<Role, { body: string; lines?: string; details?: string }> = {
  pawn: {
    body: 'M23 86Q20 86 21 82C22 70 29 64 37 60C26 52 29 39 39 33C31 24 37 12 50 12C63 12 69 24 61 33C71 39 74 52 63 60C71 64 78 70 79 82Q80 86 77 86Z',
  },
  knight: {
    body: 'M20 87V80L25 76C26 64 43 58 45 42L37 49Q33 53 27 53L18 60Q13 61 9 54Q7 50 12 44L22 31Q21 25 31 20L30 9L40 15L46 7L49 15C74 14 86 38 83 75L87 80V87Z',
    lines: 'M25 76H82M56 22Q76 33 76 68M48 33Q48 38 44 43M31 31L36 28M15 50L18 47',
  },
  bishop: {
    body: 'M40 70Q21 70 14 82L15 87Q38 86 50 81Q62 86 85 87L86 82Q79 70 60 70L63 64L70 63V56C82 41 63 25 55 19C62 12 56 5 50 5C44 5 38 12 45 19C37 25 18 41 30 56V63L37 64Z',
    lines: 'M31 55Q50 52 69 55M35 63Q50 61 65 63M38 70Q50 72 62 70M44 40H56M50 34V46',
  },
  rook: {
    body: 'M15 87V78H22V70L29 64V39L20 33V12H33V22H44V12H56V22H67V12H80V33L71 39V64L78 70V78H85V87Z',
    lines: 'M22 33H78M29 39H71M29 64H71M23 70H77M21 78H79',
  },
  queen: {
    body: 'M16 39L26 64L24 69L27 74L22 83Q50 91 78 83L73 74L76 69L74 64L84 39L65 53L71 25L56 47L50 18L44 47L29 25L35 53Z',
    lines: 'M26 64Q50 55 74 64M26 69Q50 61 74 69M28 75Q50 69 72 75',
    details:
      '<circle cx="14" cy="34" r="5.5"/><circle cx="28" cy="20" r="5.5"/><circle cx="50" cy="13" r="5.5"/><circle cx="72" cy="20" r="5.5"/><circle cx="86" cy="34" r="5.5"/>',
  },
  king: {
    body: 'M47 24C38 27 40 39 44 47C30 26 12 34 13 47C13 55 20 61 26 65L24 70L27 76L24 84Q50 91 76 84L73 76L76 70L74 65C80 61 87 55 87 47C88 34 70 26 56 47C60 39 62 27 53 24V18H60V12H53V5H47V12H40V18H47Z',
    lines: 'M44 47L50 56L56 47M26 65Q50 54 74 65M26 70Q50 60 74 70M28 76Q50 69 72 76',
  },
}
function svg(role: Role, white: boolean) {
  const { body, lines, details } = shapes[role]
  const ink = '#111110'
  const ivory = '#fffefa'
  const detail = white ? ink : ivory
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g stroke-linejoin="round" stroke-linecap="round" fill="' +
    (white ? ivory : ink) +
    '" stroke="' +
    ink +
    '" stroke-width="3.7"><path d="' +
    body +
    '"/>' +
    (details ?? '') +
    (lines
      ? '<path d="' +
        lines +
        '" stroke-width="' +
        (white ? '3.4' : '2.8') +
        '" stroke="' +
        detail +
        '" fill="none"/>'
      : '') +
    '</g></svg>'
  )
}
export const pieceCSS = Object.keys(shapes)
  .flatMap((role) =>
    ['white', 'black'].map(
      (color) =>
        '.cg-wrap piece.' +
        color +
        '.' +
        role +
        ', .piece.' +
        color +
        '.' +
        role +
        '{background-image:url("data:image/svg+xml,' +
        encodeURIComponent(svg(role as Role, color === 'white')) +
        '")}',
    ),
  )
  .join('\n')
