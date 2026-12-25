import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { notReachable } from '../utils/notReachable.ts'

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

/** A name as npm allows it, so that it can't lead out of node_modules. */
const PACKAGE_NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/

const withPackageRules = {
	...shared,
	/** Dependencies whose archkit.rules.json applies here too. */
	rulesFrom: z.array(z.string().regex(PACKAGE_NAME, 'Name a package, such as "@acme/server".')).default([]),
}

/** For a kind that loads no rules. Without this, the message would only say that the field is unknown. */
const noPackageRules = z
	.never({ error: 'Name these packages in the archkit.json of each app or library that uses them.' })
	.optional()

export const PLACES = ['anywhere', 'server', 'browser'] as const
export type Place = (typeof PLACES)[number]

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
		...withPackageRules,
	}),
	z.strictObject({ kind: z.literal('frontend'), ...withPackageRules }),
	/** One app with server and browser code: pages, server functions and routes, with or without a database of its own. */
	z.strictObject({
		kind: z.literal('waku'),
		runtime: z.enum(['cloudflare']),
		database: z.boolean({ error: 'Say whether this app has a database: "database": true or false.' }),
		...withPackageRules,
	}),
	z.strictObject({ kind: z.literal('contracts'), rulesFrom: noPackageRules, ...shared }),
	z.strictObject({
		kind: z.literal('library'),
		/** Who may use it. No default: a frontend that uses a library made for a server would ship its code to everyone. */
		runsIn: z.enum(PLACES, {
			error: 'Say where this library runs: "runsIn": "anywhere", "server" or "browser".',
		}),
		...withPackageRules,
	}),
	z.strictObject({
		kind: z.literal('monorepo'),
		/** Workspaces without an archkit.json of their own, such as an app with another stack. */
		unchecked: z.array(exemption).default([]),
		rulesFrom: noPackageRules,
		...shared,
	}),
])

export type Config = z.infer<typeof configSchema>
export type ProjectKind = Config['kind']

/** A kind whose code answers requests, so it has errors with codes, permission checks and data from callers. */
export function hasServer(kind: ProjectKind): boolean {
	return kind === 'backend' || kind === 'waku'
}

/** Postgres through Drizzle, with migrations in drizzle/. */
export function hasDatabase(config: Config): boolean {
	return (config.kind === 'backend' || config.kind === 'waku') && config.database
}

/** Where the code of a project runs. In a Waku app that depends on the file: layers/browserCode.ts knows. */
export function placeOf(config: Config): Place {
	switch (config.kind) {
		case 'backend':
			return 'server'
		case 'frontend':
			return 'browser'
		case 'library':
			return config.runsIn
		case 'contracts':
		case 'monorepo':
		case 'waku':
			return 'anywhere'
		default:
			return notReachable(config)
	}
}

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
		throw new ConfigError(
			`No ${CONFIG_FILE} in ${root}. Run: archkit init --backend, --frontend, --waku or --monorepo`,
		)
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
