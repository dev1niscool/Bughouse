import { defineConfig } from 'vitest/config'
import { cloudflareTest } from '@cloudflare/vitest-plugin'
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'rules', include: ['tests/*.test.ts'] } },
      {
        plugins: [cloudflareTest({ config: './cloudflare.config.ts' })],
        test: { name: 'rooms', include: ['tests/cloud/*.test.ts'] },
      },
    ],
  },
})
