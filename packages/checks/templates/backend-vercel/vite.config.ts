import { defineConfig } from 'vite'

// For yarn build: @/ imports resolve through tsconfig.json's paths.
export default defineConfig({ resolve: { tsconfigPaths: true } })
