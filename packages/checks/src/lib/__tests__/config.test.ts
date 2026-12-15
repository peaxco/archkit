import { expect, it } from 'vitest'

import { createFolder } from '../../testing/createProject.ts'
import { ConfigError, loadConfig } from '../config.ts'

const load = (content: string) => () => loadConfig(createFolder({ 'archkit.json': content }))

it('puts migrations in drizzle/ unless told otherwise', () => {
	expect(load('{ "kind": "backend", "runtime": "node" }')()).toMatchObject({ migrations: 'drizzle' })
})

it.each([
	['{', 'not valid JSON'],
	['{ "kind": "desktop" }', 'not valid'],
	['{ "kind": "frontend", "typo": 1 }', 'typo'],
	['{ "kind": "frontend", "extraGenerated": [{ "path": "src/x/**", "reason": "because" }] }', 'why this path'],
])('refuses %s', (content, message) => {
	expect(load(content)).toThrow(ConfigError)
	expect(load(content)).toThrow(message)
})
