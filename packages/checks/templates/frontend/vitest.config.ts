import react from '@vitejs/plugin-react'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

// Set by scripts/visual.ts, which runs Chrome in Docker so screenshots are equal on every machine.
const wsEndpoint = process.env['VISUAL_BROWSER']

export default defineConfig({
	plugins: [react()],
	resolve: { tsconfigPaths: true },
	test: {
		clearMocks: true,
		restoreMocks: true,
		projects: [
			{
				extends: true,
				test: {
					name: 'unit',
					environment: 'jsdom',
					include: ['src/**/__tests__/*.test.{ts,tsx}'],
					exclude: ['**/*.visual.test.tsx', '**/*.live.test.ts'],
					setupFiles: ['./src/testing/setup.ts'],
				},
			},
			{
				extends: true,
				test: {
					name: 'visual',
					include: ['src/**/__tests__/*.visual.test.tsx'],
					browser: {
						enabled: true,
						headless: true,
						provider: playwright(
							wsEndpoint === undefined
								? {}
								: { connectOptions: { wsEndpoint, exposeNetwork: '<loopback>' } },
						),
						instances: [{ browser: 'chromium' }],
						expect: {
							toMatchScreenshot: {
								resolveScreenshotPath: ({ root, testFileDirectory, testFileName, arg, ext }) =>
									`${root}/${testFileDirectory}/__screenshots__/${testFileName}/${arg}${ext}`,
							},
						},
					},
				},
			},
		],
	},
})
