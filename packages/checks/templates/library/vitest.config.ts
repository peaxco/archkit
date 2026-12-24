import { defineConfig } from 'vitest/config'

export default defineConfig({
	test: {
		projects: [
			{
				test: {
					name: 'unit',
					include: ['src/**/__tests__/*.test.{ts,tsx}'],
					exclude: ['**/*.live.test.{ts,tsx}'],
					clearMocks: true,
					restoreMocks: true,
				},
			},
		],
	},
})
