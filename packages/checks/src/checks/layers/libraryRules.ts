import { isBuiltin } from 'node:module'

import { isForTests } from '../../lib/project.ts'
import type { ParsedFile } from '../../lib/ast.ts'
import type { Place } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'

type Where = {
	readonly runsIn: Place
	/** What the library's stories run in a browser. */
	readonly inStories: ReadonlySet<string>
}

/**
 * A browser has none of Node's modules, and a library that runs anywhere also runs there. Tests run in Node, and so do their
 * helpers, unless a story uses them.
 */
export function checkNodeModules({ file, imports }: ParsedFile, { runsIn, inStories }: Where): Finding[] {
	if (runsIn === 'server' || (isForTests(file) && !inStories.has(file))) {
		return []
	}
	const { why, fix } = isForTests(file) ? IN_STORIES : inLibrary(runsIn)
	return imports
		.filter(({ specifier, kind }) => kind === 'value' && isBuiltin(specifier))
		.map(({ specifier, line }) => ({
			rule: 'layers/server-only-module',
			file,
			line,
			message: `${specifier} exists only on a server, and ${why}.`,
			fix,
		}))
}

const IN_STORIES = {
	why: 'stories use this helper in a browser',
	fix: 'Put what needs Node in a helper of its own, which only unit tests import.',
}

const inLibrary = (runsIn: Place) => ({
	why: `this library says that it runs ${runsIn === 'browser' ? 'in a browser' : 'anywhere'}`,
	fix: 'Take what it gives as an argument. Or set "runsIn": "server" in archkit.json, and no frontend can use the library.',
})
