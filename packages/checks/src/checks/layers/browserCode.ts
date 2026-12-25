import { parseFile } from '../../lib/ast.ts'
import { startsWith } from '../../lib/directives.ts'
import { locate } from '../../lib/location.ts'
import { isTestFile, sourceFiles } from '../../lib/project.ts'
import type { Place } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

import { valueImports } from './storyCode.ts'
import { reachable } from './testOnlyFiles.ts'
import type { createResolver } from './resolve.ts'

type Resolve = ReturnType<typeof createResolver>

const BROWSER_FOLDERS: ReadonlySet<string> = new Set(['api', 'components', 'features', 'hooks', 'state'])
const SERVER_FOLDERS: ReadonlySet<string> = new Set(['actions', 'models', 'pages', 'routes', 'upstream'])
/** Outside the domains: files, and folders with a slash at the end. */
const SERVER_CODE = [
	'src/db/',
	'src/env.ts',
	'src/lib/request/',
	'src/lib/upstream/',
	'src/router.ts',
	'src/waku.server.ts',
]

const BROWSER_ENTRY = 'src/waku.client.tsx'

/** All that a Waku app sends to the browser on purpose. */
export function browserCode(project: Project, resolve: Resolve): ReadonlySet<string> {
	const sources = sourceFiles(project).filter(file => !isTestFile(file))
	const has = (file: string, directive: 'use client' | 'use server') =>
		startsWith(parseFile(project.root, file), directive)
	// The browser gets the address of a server function in place of its code, and server code is reported where it comes in.
	// With 'use client' at its top, a file of a server folder is sent to the browser like any other.
	const ends = new Set(
		sources.filter(file => has(file, 'use server') || (isServerCode(file) && !has(file, 'use client'))),
	)
	const imports = new Map([...valueImports(project, resolve)].map(([file, to]) => [file, ends.has(file) ? [] : to]))
	const starts = sources.filter(
		file => !ends.has(file) && (isBrowserFolder(file) || file === BROWSER_ENTRY || has(file, 'use client')),
	)
	return new Set([...reachable(imports, starts)].filter(file => !ends.has(file)))
}

/**
 * Waku builds an app whose browser code imports server code, and says nothing: the code, with its queries and whatever it
 * holds, is then in a file that every visitor can read.
 */
export function checkBrowserCode({ root }: Project, resolve: Resolve, inBrowser: ReadonlySet<string>): Finding[] {
	return [...inBrowser].sort().flatMap(file =>
		parseFile(root, file).imports.flatMap(({ specifier, kind, line }) => {
			const target = kind === 'value' ? resolve(file, specifier) : null
			return target === null || !isServerCode(target) || isRefusedAlready(file, target)
				? []
				: [{ ...sentToBrowser(target), file, line }]
		}),
	)
}

/** Another folder of its own domain, which the order of the layers doesn't allow either. */
function isRefusedAlready(file: string, target: string): boolean {
	const from = locate(file)
	const to = locate(target)
	return (
		from.kind === 'domainFolder' &&
		to.kind === 'domainFolder' &&
		from.domain === to.domain &&
		BROWSER_FOLDERS.has(from.folder)
	)
}

function sentToBrowser(target: string): Pick<Finding, 'rule' | 'message' | 'fix'> {
	return {
		rule: 'layers/server-code-in-browser',
		message: `The browser gets this file, and with it ${target}, which is server code. Waku builds that without a warning.`,
		fix: 'Let a page load the data and pass it down, or call a server function. A constant or a type that both sides need goes to constants/, schemas/ or src/utils.',
	}
}

/** Where a file of a Waku app runs. A page and src/app put server code and components together. */
export function placeInApp(file: string, inBrowser: ReadonlySet<string>): Place | 'both' {
	if (inBrowser.has(file)) {
		return 'browser'
	}
	const location = locate(file)
	const isPage = location.kind === 'domainFolder' && location.folder === 'pages'
	return isPage || file.startsWith('src/app/') || file === 'src/router.ts' ? 'both' : 'server'
}

function isServerCode(file: string): boolean {
	const location = locate(file)
	return location.kind === 'domainFolder'
		? SERVER_FOLDERS.has(location.folder)
		: SERVER_CODE.some(place => file.startsWith(place))
}

function isBrowserFolder(file: string): boolean {
	const location = locate(file)
	return location.kind === 'domainFolder' && BROWSER_FOLDERS.has(location.folder)
}
