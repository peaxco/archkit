import { defineConfig, devices } from '@playwright/test'

/** Not 4173: waku build serves on that for a moment, and the tests would take it for the app. */
const PORT = 4280

export default defineConfig({
	testMatch: 'src/**/__tests__/*.e2e.ts',
	fullyParallel: true,
	forbidOnly: true,
	retries: process.env['CI'] ? 1 : 0,
	reporter: [['list'], ['html', { open: 'never' }]],
	use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
	projects: [{ name: 'chrome', use: { ...devices['Desktop Chrome'] } }],
	webServer: {
		command: `waku build && wrangler dev --port ${PORT} --env-file .env.test`,
		port: PORT,
		timeout: 120_000,
		reuseExistingServer: false,
	},
})
