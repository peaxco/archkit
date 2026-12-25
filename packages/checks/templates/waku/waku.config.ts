import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'waku/config'

export default defineConfig({
	vite: {
		resolve: { tsconfigPaths: true },
		environments: {
			rsc: {
				optimizeDeps: { include: ['hono/tiny'] },
				build: { rolldownOptions: { platform: 'neutral' } },
			},
			ssr: {
				optimizeDeps: { include: ['waku > rsc-html-stream/server'] },
				build: { rolldownOptions: { platform: 'neutral' } },
			},
		},
		plugins: [
			react(),
			cloudflare({ viteEnvironment: { name: 'rsc', childEnvironments: ['ssr'] }, inspectorPort: false }),
		],
	},
})
