import { parseFile } from '../../lib/ast.ts'
import { isStory } from '../../lib/project.ts'
import { createResolver } from '../layers/resolve.ts'
import { reachable } from '../layers/testOnlyFiles.ts'
import type { Project } from '../../lib/project.ts'

import { UNIT_TEST } from './catalog.ts'

const isBrowserTest = (file: string) => file.endsWith('.e2e.ts') || isStory(file)
const CODE_FILE = /\.[cm]?[jt]sx?$/

/**
 * Files of a library that its browser tests import, themselves or through other files, and that no unit test does. Only the
 * unit tests are measured, so for this code "no test runs it" would be wrong. The e2e check runs the .e2e.ts tests, and the
 * library's own script runs its stories. fallow still reports a file that no unit test imports. A story is a browser test
 * itself, also when a unit test borrows it. An app's browser tests open its pages and import none of its code, so in an app
 * this is nothing.
 */
export function browserTested({ root, config, files }: Project): ReadonlySet<string> {
	const browserTests = config.kind === 'library' ? files.filter(isBrowserTest) : []
	if (browserTests.length === 0) {
		return new Set()
	}
	const resolve = createResolver(root)
	const imports = new Map(
		files.filter(file => CODE_FILE.test(file)).map(file => [file, importedValues(root, file, resolve)]),
	)
	const unitTested = reachable(
		imports,
		files.filter(file => UNIT_TEST.test(file)),
	)
	return new Set([...reachable(imports, browserTests)].filter(file => isStory(file) || !unitTested.has(file)))
}

/** An import of only types is gone once the code runs. */
function importedValues(root: string, file: string, resolve: ReturnType<typeof createResolver>): string[] {
	return parseFile(root, file).imports.flatMap(({ specifier, kind }) =>
		kind === 'value' ? (resolve(file, specifier) ?? []) : [],
	)
}
