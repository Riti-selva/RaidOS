// Unit tests only cover plain TypeScript helpers, so no plugins are needed.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
})
