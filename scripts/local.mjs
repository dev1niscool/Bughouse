import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
const server = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    scriptPath: '.worker/index.js',
    compatibilityDate: '2026-12-17',
    durableObjects: { ROOMS: { className: 'GameRoom', useSQLite: true } },
    host: '127.0.0.1',
    port: 4198,
  }),
)
console.log('Local game service', String(await server.ready))
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.dispose())
