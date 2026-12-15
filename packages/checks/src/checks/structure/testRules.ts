import type { ProjectKind } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'

const TEST_FILE = /\.(test|spec|e2e)\.tsx?$/
const BACKEND_SUFFIX = /^[^.]+(\.prop)?\.test\.ts$/
const FRONTEND_SUFFIX = /^[^.]+(\.test\.tsx?|\.prop\.test\.ts|\.visual\.test\.tsx|\.e2e\.ts)$/

export function checkTests(files: readonly string[], kind: ProjectKind, units: string): Finding[] {
	return files.flatMap(file => {
		const parts = file.split('/')
		const testsAt = parts.indexOf('__tests__')
		if (testsAt === -1) {
			return TEST_FILE.test(file) ? [testOutsideFolder(file)] : []
		}
		return [...checkFolder(file, parts, testsAt, units), ...checkName(file, parts, testsAt, kind, units)]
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
function checkFolder(file: string, parts: readonly string[], testsAt: number, units: string): Finding[] {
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

/** How deep the folder with the tests may be: src/<folder>, src/domains/<domain>/<folder> or one level more for a unit. */
function placeFor(parent: readonly string[], units: string): Place {
	const [, domains, , folder] = parent
	if (domains !== 'domains') {
		return { depths: [2], fix: `Use ${parent.slice(0, 2).join('/')}/__tests__.` }
	}
	if (folder === units) {
		return { depths: [5], fix: `Each child of ${units}/ has its own __tests__, directly inside it.` }
	}
	const own = parent.slice(0, 4).join('/')
	return { depths: [3, 4], fix: `Use ${own}/__tests__: one per top-level domain folder.` }
}

const SUFFIX_FIX = {
	frontend:
		'Use <behaviour>.test.ts(x), .prop.test.ts, .visual.test.tsx or .e2e.ts. Helpers go in __tests__/support/.',
	other: 'Use <behaviour>.test.ts or .prop.test.ts. Helpers go in __tests__/support/.',
}

function checkName(
	file: string,
	parts: readonly string[],
	testsAt: number,
	kind: ProjectKind,
	units: string,
): Finding[] {
	const inside = parts.slice(testsAt + 1)
	const [first = ''] = inside
	if (first === 'support' || first === '__screenshots__') {
		return []
	}
	const suffix = kind === 'frontend' ? FRONTEND_SUFFIX : BACKEND_SUFFIX
	if (inside.length === 1 && suffix.test(first)) {
		return checkEndToEnd(file, units)
	}
	return [
		{
			rule: 'structure/test-name',
			file,
			line: 1,
			message: `${inside.join('/')} is not a recognised test file.`,
			fix: SUFFIX_FIX[kind === 'frontend' ? 'frontend' : 'other'],
		},
	]
}

function checkEndToEnd(file: string, units: string): Finding[] {
	const isWholeDomainOrApp = /^src\/(app|domains\/[^/]+)\/__tests__\//.test(file)
	if (!file.endsWith('.e2e.ts') || isWholeDomainOrApp) {
		return []
	}
	return [
		{
			rule: 'structure/e2e-place',
			file,
			line: 1,
			message: `End-to-end tests belong to the whole domain, not to one part of ${units}.`,
			fix: 'Move it to src/domains/<domain>/__tests__/, or src/app/__tests__/ when it checks the app itself.',
		},
	]
}
