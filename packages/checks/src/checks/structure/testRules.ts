import type { ProjectKind } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'

const TEST_FILE = /\.(test|spec|e2e)\.tsx?$/

/** The checks look at src/, so a test beside it, such as in tests/, is run and judged by nobody. */
export function checkTestsOutsideSource(files: readonly string[]): Finding[] {
	return files
		.filter(file => !file.startsWith('src/') && TEST_FILE.test(file))
		.map(file => ({
			...testOutsideFolder(file),
			fix: 'Move it to a __tests__ folder in src/, beside the code it tests.',
		}))
}

export function checkTests(files: readonly string[], kind: ProjectKind, units: readonly string[]): Finding[] {
	return files.flatMap(file => {
		const parts = file.split('/')
		const testsAt = parts.indexOf('__tests__')
		if (testsAt === -1) {
			return TEST_FILE.test(file) ? [testOutsideFolder(file)] : []
		}
		// Outside its domains, a library's folders are its own, so the tests are beside the code wherever that is.
		const isFree = kind === 'library' && parts[1] !== 'domains'
		const place = isFree ? [] : checkFolder(file, parts, testsAt, units)
		return [...place, ...checkName(file, parts, testsAt, kind, units)]
	})
}

function testOutsideFolder(file: string): Finding {
	return {
		rule: 'structure/test-outside-tests-folder',
		file,
		line: 1,
		message: 'Tests live only in __tests__ folders.',
		fix: 'Move it to the __tests__ folder of its domain folder, feature or route.',
	}
}

type Place = { readonly depths: readonly number[]; readonly fix: string }

/** The only places a __tests__ folder may be. */
function checkFolder(file: string, parts: readonly string[], testsAt: number, units: readonly string[]): Finding[] {
	const parent = parts.slice(0, testsAt)
	const { depths, fix } = placeFor(parent, units)
	if (depths.includes(parent.length)) {
		return []
	}
	return [
		{
			rule: 'structure/tests-folder-place',
			file,
			line: 1,
			message: `${parent.join('/')} may not have its own __tests__ folder.`,
			fix,
		},
	]
}

/**
 * How deep the folder with the tests may be: src/<folder>, src/lib/<folder>, src/domains/<domain>/<folder> or one level
 * more for a unit.
 */
function placeFor(parent: readonly string[], units: readonly string[]): Place {
	const [, domains, , folder] = parent
	if (domains === 'lib') {
		return { depths: [2, 3], fix: 'Use src/lib/<folder>/__tests__, beside the code it tests.' }
	}
	if (domains !== 'domains') {
		return { depths: [2], fix: `Use ${parent.slice(0, 2).join('/')}/__tests__.` }
	}
	if (folder !== undefined && units.includes(folder)) {
		return { depths: [5], fix: `Each child of ${folder}/ has its own __tests__, directly inside it.` }
	}
	const own = parent.slice(0, 4).join('/')
	return { depths: [3, 4], fix: `Use ${own}/__tests__: one per top-level domain folder.` }
}

/** Where the tests of a folder go: in itself, or for one deeper down, such as components/Card, in the nearest that may. */
export function testsFolderOf(folder: string, units: readonly string[]): string {
	const parts = folder.split('/')
	const depth = Math.max(...placeFor(parts, units).depths)
	return `${parts.slice(0, depth).join('/')}/__tests__`
}

type Names = { readonly suffix: RegExp; readonly fix: string }

const PLAIN: Names = {
	suffix: /^[^.]+(\.prop|\.live)?\.test\.ts$/,
	fix: 'Use <topic>.test.ts, .prop.test.ts or .live.test.ts. Helpers go in __tests__/support/.',
}

const WITH_BROWSER: Names = {
	suffix: /^[^.]+((\.prop|\.live)?\.test\.tsx?|\.e2e\.ts)$/,
	fix: 'Use <topic>.test.ts(x), .prop.test.ts, .live.test.ts or .e2e.ts. Helpers go in __tests__/support/.',
}

const NAMES: Readonly<Record<ProjectKind, Names>> = {
	backend: PLAIN,
	contracts: PLAIN,
	monorepo: PLAIN,
	frontend: {
		suffix: /^[^.]+(\.test\.tsx?|\.(prop|live)\.test\.ts|\.visual\.test\.tsx|\.e2e\.ts)$/,
		fix: 'Use <topic>.test.ts(x), .prop.test.ts, .live.test.ts, .visual.test.tsx or .e2e.ts. Helpers go in __tests__/support/.',
	},
	waku: WITH_BROWSER,
	// A library may also try its code in a real browser.
	library: WITH_BROWSER,
}

function checkName(
	file: string,
	parts: readonly string[],
	testsAt: number,
	kind: ProjectKind,
	units: readonly string[],
): Finding[] {
	const inside = parts.slice(testsAt + 1)
	const [first = ''] = inside
	if (first === '__screenshots__') {
		return []
	}
	if (first === 'support') {
		return TEST_FILE.test(file) ? [testAmongHelpers(file)] : []
	}
	const { suffix, fix } = NAMES[kind]
	if (inside.length === 1 && suffix.test(first)) {
		return kind === 'frontend' || kind === 'waku' ? checkEndToEnd(file, units) : []
	}
	return [
		{
			rule: 'structure/test-name',
			file,
			line: 1,
			message: `${inside.join('/')} is not a recognised test file.`,
			fix,
		},
	]
}

function testAmongHelpers(file: string): Finding {
	return {
		rule: 'structure/test-name',
		file,
		line: 1,
		message: "support/ holds helpers, so the test run doesn't find this test.",
		fix: 'Move it to the __tests__ folder itself. A test that calls a real service is named <topic>.live.test.ts.',
	}
}

function checkEndToEnd(file: string, units: readonly string[]): Finding[] {
	const isWholeDomainOrApp = /^src\/(app|domains\/[^/]+)\/__tests__\//.test(file)
	if (!file.endsWith('.e2e.ts') || isWholeDomainOrApp) {
		return []
	}
	return [
		{
			rule: 'structure/e2e-place',
			file,
			line: 1,
			message: `End-to-end tests belong to the whole domain, not to one part of ${units.join(' or ')}.`,
			fix: 'Move it to src/domains/<domain>/__tests__/, or src/app/__tests__/ when it checks the app itself.',
		},
	]
}
