import { defineConfig } from 'drizzle-kit'

export default defineConfig({
	dialect: 'postgresql',
	schema: './src/domains/*/models/*Table.ts',
	out: './drizzle',
	casing: 'snake_case',
	dbCredentials: { url: process.env['DATABASE_URL'] ?? '' },
})
