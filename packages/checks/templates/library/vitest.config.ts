import { defineConfig } from 'vitest/config'

export default defineConfig({
	test: {
		projects: [
			{
				test: {
					name: 'unit',
					include: ['src/**/__tests__/*.test.ts'],
					exclude: ['**/*.live.test.ts'],
					clearMocks: true,
					restoreMocks: true,
				},
			},
		],
	},
})
