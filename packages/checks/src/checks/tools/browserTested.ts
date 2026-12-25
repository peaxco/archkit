import { isStory } from '../../lib/project.ts'
import { publicFiles } from '../../lib/publicFiles.ts'
import { createResolver } from '../layers/resolve.ts'
import { previewsOf, valueImports } from '../layers/storyCode.ts'
import { reachable } from '../layers/testOnlyFiles.ts'
import type { Project } from '../../lib/project.ts'
import type { Imports } from '../layers/testOnlyFiles.ts'

import { UNIT_TEST } from './catalog.ts'

const isBrowserTest = (file: string) => file.endsWith('.e2e.ts') || isStory(file)

/**
 * Files of a library that its browser tests import, themselves or through other files, and that no unit test does. Only the
 * unit tests are measured, so for this code "no test runs it" would be wrong. The e2e check runs the .e2e.ts tests, and the
 * library's own script runs its stories. fallow still reports a file that no unit test imports. A story is a browser test
 * itself, also when a unit test borrows it. An app's browser tests open its pages and import none of its code, so in an app
 * this is nothing.
 */
export function browserTested(project: Project): ReadonlySet<string> {
	const { root, config, files } = project
	const browserTests = config.kind === 'library' ? files.filter(isBrowserTest) : []
	if (browserTests.length === 0) {
		return new Set()
	}
	const imports = valueImports(project, createResolver(root))
	const unitTested = reachable(
		imports,
		files.filter(file => UNIT_TEST.test(file)),
	)
	const inBrowser = [...reachable(imports, browserTests), ...aroundStories(project, imports)]
	return new Set(inBrowser.filter(file => isStory(file) || !unitTested.has(file)))
}

/**
 * Public code that Storybook's preview runs around every story, such as a theme's provider. Not what only the preview uses:
 * fallow doesn't report that as untested, so then nothing would.
 */
function aroundStories({ root, files }: Project, imports: Imports): string[] {
	const previews = previewsOf(files)
	if (previews.length === 0) {
		return []
	}
	const published = reachable(imports, [...(publicFiles(root) ?? [])])
	return [...reachable(imports, previews)].filter(file => published.has(file))
}
