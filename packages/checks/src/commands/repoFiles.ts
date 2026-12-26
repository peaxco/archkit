import { notReachable } from '../utils/notReachable.ts'

import { librariesOf, wakuAppsOf } from './layout.ts'
import type { Layout, Runtime } from './layout.ts'

const EDITOR = (language: string) => `\t"[${language}]": {\n\t\t"editor.defaultFormatter": "biomejs.biome"\n\t},\n`

/** In a monorepo Playwright is at the top, and "yarn playwright" works only inside the app that asks for it. */
const BROWSER_STEP = `            - name: Install Chrome for end-to-end tests
              run: node node_modules/playwright/cli.js install --with-deps chromium
`

/** A new library has no end-to-end tests, and no Playwright until it gets the first one. */
const BROWSER_STEP_IF_USED = `            - name: Install Chrome for end-to-end tests
              run: if [ -f node_modules/playwright/cli.js ]; then node node_modules/playwright/cli.js install --with-deps chromium; fi
`

const BROWSER_IGNORES = 'test-results/\nplaywright-report/\n'

/** Where the repository's own files name an app: a runtime's local files, a frontend's browser tests and file types. */
const APP_LINES: Readonly<Record<LineKey, string>> = {
	ignores: '# {{appIgnores}}\n',
	browserStep: '            # {{browserStep}}\n',
	reactEditors: '\t// {{reactEditors}}\n',
	cssEditor: '\t// {{cssEditor}}\n',
	extensions: '{{lintedExtensions}}',
}
const LINE_KEYS = ['ignores', 'browserStep', 'reactEditors', 'cssEditor', 'extensions'] as const
type LineKey = (typeof LINE_KEYS)[number]

type RepoApp = Runtime | 'frontend' | 'browserLibrary'

const LINES_OF: Readonly<Record<RepoApp, Partial<Record<LineKey, string>>>> = {
	node: {},
	cloudflare: { ignores: '.wrangler/\n.dev.vars*\n', extensions: ',jsonc' },
	vercel: { ignores: '.vercel/\n' },
	frontend: {
		ignores: BROWSER_IGNORES,
		browserStep: BROWSER_STEP,
		reactEditors: EDITOR('typescriptreact') + EDITOR('javascriptreact'),
		cssEditor: EDITOR('css'),
		extensions: ',tsx,css',
	},
	browserLibrary: { ignores: BROWSER_IGNORES, browserStep: BROWSER_STEP_IF_USED },
}

function repoApps(layout: Layout): RepoApp[] {
	switch (layout.kind) {
		case 'backend':
			return [layout.backend.runtime]
		case 'frontend':
			return ['frontend']
		case 'waku':
			return ['cloudflare', 'frontend']
		case 'library':
			return browserLibrary(layout)
		case 'monorepo':
			return monorepoApps(layout)
		default:
			return notReachable(layout)
	}
}

/** Each once: a backend and a Waku app may both run on Cloudflare. */
function monorepoApps(layout: Extract<Layout, { kind: 'monorepo' }>): RepoApp[] {
	const waku: RepoApp[] = layout.wakuApps.size > 0 ? ['cloudflare', 'frontend'] : []
	const hasFrontend = layout.frontend || waku.length > 0
	return [
		...new Set([
			...(layout.backend === null ? [] : [layout.backend.runtime]),
			...waku,
			// A frontend's lines do for the libraries beside it too.
			...(hasFrontend ? ['frontend' as const] : browserLibrary(layout)),
		]),
	]
}

function browserLibrary(layout: Layout): 'browserLibrary'[] {
	return [...librariesOf(layout).values()].some(({ runsIn }) => runsIn === 'browser') ? ['browserLibrary'] : []
}

/** What the repository's own files say, from the apps it has. */
export function repoFiles(layout: Layout): Readonly<Record<string, string>> {
	const apps = repoApps(layout)
	return {
		'# {{drizzle}}\n': hasDatabase(layout) ? 'drizzle\n' : '',
		...Object.fromEntries(
			LINE_KEYS.map(key => [APP_LINES[key], apps.map(app => LINES_OF[app][key] ?? '').join('')]),
		),
	}
}

function hasDatabase(layout: Layout): boolean {
	const backend = layout.kind === 'backend' || layout.kind === 'monorepo' ? layout.backend : null
	return backend?.database === true || [...wakuAppsOf(layout).values()].some(({ database }) => database)
}

/** What building and testing a Waku app leaves in its folder, as lines for .gitignore. */
export const WAKU_IGNORES: readonly string[] = `dist/\n.fallow/\n${LINES_OF.cloudflare.ignores}${BROWSER_IGNORES}`
	.trim()
	.split('\n')
