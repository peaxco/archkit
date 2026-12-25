import { EVERYTHING } from '../../lib/ast.ts'
import type { ImportedModule, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

/** What Waku gives the server: the request, the answer, the pages and the environment. */
const SERVER_MODULE = /^waku\/(?:adapters\/.+|internals|minimal\/server|router\/server|server)$/
/** "waku" itself has these beside what the browser uses too, such as Link. */
const SERVER_NAMES: ReadonlySet<string> = new Set(['createPages', 'fsRouter', 'getEnv', EVERYTHING])

/** Files, and folders with a slash at the end. */
const HOMES = ['src/app/', 'src/env.ts', 'src/router.ts', 'src/testing/', 'src/waku.server.ts']

/**
 * src/app hands each request to the rest of the code. A static page is made while the app is built, when there is no
 * request: Waku then gives it an empty one without a word, and everybody gets the page of somebody who isn't signed in.
 * What src/app hands out isn't there during a build, so such a page fails it.
 */
export function checkWakuApi({ file, imports }: ParsedFile): Finding[] {
	if (HOMES.some(home => file.startsWith(home))) {
		return []
	}
	return imports.filter(isForServer).map(({ specifier, line }) => ({
		rule: 'layers/waku-outside-app',
		file,
		line,
		message: `Only src/app deals with ${specifier === 'waku' ? "Waku's server" : specifier}, so this code can't be tested without Waku, and a static page could read a request that isn't there.`,
		fix: 'Use what src/app puts into src/lib/request for each request. Read variables in src/env.ts, and list pages in src/router.ts.',
	}))
}

function isForServer({ specifier, kind, names }: ImportedModule): boolean {
	if (kind === 'type') {
		return false
	}
	return SERVER_MODULE.test(specifier) || (specifier === 'waku' && names.some(name => SERVER_NAMES.has(name)))
}
