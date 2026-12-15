import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

const exemption = z.strictObject({
	path: z.string().min(1),
	reason: z.string().min(10, 'Say why this path is exempt'),
})

const generator = z.strictObject({
	command: z.string().min(1),
	paths: z.array(z.string().min(1)).min(1),
})

const shared = {
	$schema: z.string().optional(),
	/** Extra generated paths. `generated/`, `*.gen.ts` and the migrations folder are exempt already. */
	extraGenerated: z.array(exemption).default([]),
	/** Commands that recreate committed files. CI runs them and compares. */
	generators: z.array(generator).default([]),
}

const configSchema = z.discriminatedUnion('kind', [
	z.strictObject({
		kind: z.literal('backend'),
		runtime: z.enum(['node', 'cloudflare', 'vercel']),
		/**
		 * Postgres through Drizzle, with migrations. A stateless service has none. No default: a backend made before this
		 * setting always had a database, and would lose its migration checks without a word.
		 */
		database: z.boolean({ error: 'Say whether this backend has a database: "database": true or false.' }),
		/** Written by older versions of init. The folder is always drizzle/ now, so the setting would only mislead. */
		migrations: z.never({ error: 'Remove "migrations": migrations are always in drizzle/.' }).optional(),
		...shared,
	}),
	z.strictObject({ kind: z.literal('frontend'), ...shared }),
	z.strictObject({ kind: z.literal('contracts'), ...shared }),
	z.strictObject({
		kind: z.literal('monorepo'),
		/** Workspaces without an archkit.json of their own, such as an app with another stack. */
		unchecked: z.array(exemption).default([]),
		...shared,
	}),
])

export type Config = z.infer<typeof configSchema>
export type ProjectKind = Config['kind']

export const CONFIG_FILE = 'archkit.json'

/** Where drizzle-kit writes migrations. drizzle.config.ts, the test setup and the shared configs name it too. */
export const MIGRATIONS = 'drizzle'

export class ConfigError extends Error {}

export function hasConfig(root: string): boolean {
	return existsSync(path.join(root, CONFIG_FILE))
}

export function loadConfig(root: string): Config {
	const file = path.join(root, CONFIG_FILE)
	if (!existsSync(file)) {
		throw new ConfigError(`No ${CONFIG_FILE} in ${root}. Run: archkit init --backend, --frontend or --monorepo`)
	}
	const parsed = configSchema.safeParse(readJson(file))
	if (!parsed.success) {
		throw new ConfigError(`${CONFIG_FILE} is not valid:\n${z.prettifyError(parsed.error)}`)
	}
	return parsed.data
}

function readJson(file: string): unknown {
	try {
		return JSON.parse(readFileSync(file, 'utf8'))
	} catch (error) {
		throw new ConfigError(`${path.basename(file)} is not valid JSON`, { cause: error })
	}
}
