import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import type { ProjectKind } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'

import { envVariables } from './envVariables.ts'

const SCHEMA_FILE = 'src/env.ts'
const EXAMPLE_FILE = '.env.example'
const SCHEMA = 'envSchema'

/** What the browser of a Waku app may know. Not every app has some. */
const PUBLIC_SCHEMA_FILE = 'src/publicEnv.ts'

/** .env.example must list exactly the variables of envSchema in src/env.ts, and of a Waku app's src/publicEnv.ts. */
export function checkEnvironmentExample(root: string, kind: ProjectKind): Finding[] {
	if (!existsSync(path.join(root, SCHEMA_FILE))) {
		return [
			finding(
				SCHEMA_FILE,
				'There is no src/env.ts.',
				'Create it with an envSchema (Zod) and export the parsed env.',
			),
		]
	}
	// In another kind of project, a file of this name is the project's own.
	const hasPublic = kind === 'waku' && existsSync(path.join(root, PUBLIC_SCHEMA_FILE))
	const files = hasPublic ? [SCHEMA_FILE, PUBLIC_SCHEMA_FILE] : [SCHEMA_FILE]
	const read = files.map(file => ({ file, variables: envVariables(root, file, SCHEMA) }))
	const unread = read.filter(({ variables }) => variables === null)
	if (unread.length > 0) {
		return unread.map(({ file }) =>
			finding(
				file,
				"The variables of envSchema can't be read.",
				'Define "const envSchema = z.object({...})" in this file, and run yarn install if packages are missing.',
			),
		)
	}
	return compareWithExample(
		root,
		read.flatMap(({ variables }) => variables ?? []),
	)
}

function compareWithExample(root: string, declared: readonly string[]): Finding[] {
	const examplePath = path.join(root, EXAMPLE_FILE)
	const example = existsSync(examplePath) ? exampleKeys(readFileSync(examplePath, 'utf8')) : []
	return [
		...declared
			.filter(key => !example.includes(key))
			.map(key =>
				finding(EXAMPLE_FILE, `${key} is missing.`, `Add ${key}= with a safe example value or a comment.`),
			),
		...example
			.filter(key => !declared.includes(key))
			.map(key =>
				finding(EXAMPLE_FILE, `${key} is not in envSchema.`, `Remove it, or add it to ${SCHEMA_FILE}.`),
			),
	]
}

function exampleKeys(content: string): string[] {
	return [...content.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].flatMap(match => match[1] ?? [])
}

function finding(file: string, message: string, fix: string): Finding {
	return { rule: 'setup/environment', file, line: 1, message, fix }
}
