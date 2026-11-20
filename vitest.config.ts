import {defineConfig} from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    env: {
      // Keep API tests independent of the developer's local .env / limits.
      RATE_LIMIT_MAX: '1000',
      AUDIT_ACCESS_TOKEN: '',
      GEMINI_API_KEY: 'test-key',
    },
  },
});
