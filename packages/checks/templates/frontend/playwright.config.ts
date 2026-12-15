import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
	testMatch: 'src/**/__tests__/*.e2e.ts',
	forbidOnly: true,
	use: { baseURL: 'http://localhost:4173', trace: 'retain-on-failure' },
	projects: [{ name: 'chrome', use: { ...devices['Desktop Chrome'] } }],
	webServer: {
		command: 'vite build --mode test --logLevel error && vite preview --mode test --port 4173 --strictPort',
		port: 4173,
		reuseExistingServer: false,
	},
})
