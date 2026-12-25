import { expect, it } from 'vitest'

import { createFolder } from '../../testing/createProject.ts'
import { ConfigError, loadConfig } from '../config.ts'

const load = (content: string) => () => loadConfig(createFolder({ 'archkit.json': content }))

it.each([
	['{', 'not valid JSON'],
	['{ "kind": "desktop" }', 'not valid'],
	['{ "kind": "backend", "runtime": "node" }', 'Say whether this backend has a database'],
	['{ "kind": "backend", "runtime": "deno", "database": true }', '"node"'],
	['{ "kind": "backend", "runtime": "node", "database": true, "migrations": "drizzle" }', 'Remove "migrations"'],
	['{ "kind": "frontend", "typo": 1 }', 'typo'],
	['{ "kind": "waku", "runtime": "cloudflare" }', 'Say whether this app has a database'],
	['{ "kind": "waku", "runtime": "node", "database": true }', 'runtime'],
	['{ "kind": "library" }', 'Say where this library runs'],
	['{ "kind": "library", "runsIn": "edge" }', 'Say where this library runs'],
	['{ "kind": "monorepo", "rulesFrom": ["@acme/server"] }', 'archkit.json of each app'],
	['{ "kind": "contracts", "rulesFrom": ["@acme/server"] }', 'archkit.json of each app'],
	['{ "kind": "frontend", "rulesFrom": ["../server"] }', 'Name a package'],
	['{ "kind": "frontend", "rulesFrom": ["@acme/../server"] }', 'Name a package'],
	['{ "kind": "frontend", "extraGenerated": [{ "path": "src/x/**", "reason": "because" }] }', 'why this path'],
])('refuses %s', (content, message) => {
	expect(load(content)).toThrow(ConfigError)
	expect(load(content)).toThrow(message)
})
