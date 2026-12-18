import { defineConfig } from 'vitest/config'

export default defineConfig({
	test: {
		projects: [
			{
				resolve: { tsconfigPaths: true },
				test: {
					name: 'unit',
					include: ['src/**/__tests__/*.test.ts'],
					exclude: ['**/*.live.test.ts'],
					globalSetup: './src/testing/setup.ts',
					clearMocks: true,
					restoreMocks: true,
					testTimeout: 15_000,
				},
			},
		],
	},
})
