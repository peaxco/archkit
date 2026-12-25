import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
	plugins: [react()],
	resolve: { tsconfigPaths: true },
	// From .env.test, for src/publicEnv.ts.
	envPrefix: 'WAKU_PUBLIC_',
	test: {
		projects: [
			{
				extends: true,
				test: {
					name: 'unit',
					// For a component of the browser, start its test with: // @vitest-environment jsdom
					environment: 'node',
					include: ['src/**/__tests__/*.test.{ts,tsx}'],
					exclude: ['**/*.live.test.ts'],
					globalSetup: './src/testing/setup.ts',
					clearMocks: true,
					restoreMocks: true,
					unstubGlobals: true,
					testTimeout: 15_000,
				},
			},
		],
	},
})
