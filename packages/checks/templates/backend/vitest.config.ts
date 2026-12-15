import { defineConfig } from 'vitest/config'

export default defineConfig({
	test: {
		projects: [
			{
				test: {
					name: 'unit',
					include: ['src/**/__tests__/*.test.ts'],
					globalSetup: './src/testing/migrateOnce.ts',
					testTimeout: 15_000,
				},
			},
		],
	},
})
