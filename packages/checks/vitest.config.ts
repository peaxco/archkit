import { defineConfig } from 'vitest/config'

const MINUTE = 60_000

export default defineConfig({
	test: {
		projects: [
			{ test: { name: 'unit', include: ['src/**/__tests__/*.test.ts'], testTimeout: 30_000 } },
			{
				test: {
					// Generates real projects and runs the real tools on them, so it takes minutes.
					name: 'acceptance',
					include: ['acceptance/*.test.ts'],
					testTimeout: 10 * MINUTE,
					hookTimeout: 5 * MINUTE,
					fileParallelism: false,
				},
			},
		],
	},
})
