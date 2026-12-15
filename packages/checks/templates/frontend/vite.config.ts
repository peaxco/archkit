import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

import { env } from './src/env.ts'

export default defineConfig(({ mode }) => {
	// A missing variable fails the build, not the first visitor.
	env.schema.parse(loadEnv(mode, process.cwd(), 'VITE_'))
	return { plugins: [react()], resolve: { tsconfigPaths: true } }
})
