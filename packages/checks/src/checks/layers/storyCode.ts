import { parseFile } from '../../lib/ast.ts'
import { isStory } from '../../lib/project.ts'
import type { Project } from '../../lib/project.ts'

import { reachable } from './testOnlyFiles.ts'
import type { createResolver } from './resolve.ts'
import type { Imports } from './testOnlyFiles.ts'

type Resolve = ReturnType<typeof createResolver>

const CODE_FILE = /\.[cm]?[jt]sx?$/
/** Storybook loads it in the browser, around every story. The rest of .storybook/ runs in Node. */
const PREVIEW = /^\.storybook\/preview\.[cm]?[jt]sx?$/

/** The preview of a project with stories. Without them, nothing runs it. */
export function previewsOf(files: readonly string[]): string[] {
	return files.some(isStory) ? files.filter(file => PREVIEW.test(file)) : []
}

/** All that a library's stories run in a browser, they themselves too. In an app they are code like any other. */
export function storyCode(project: Project, resolve: Resolve): ReadonlySet<string> {
	const { config, files } = project
	const stories = config.kind === 'library' ? files.filter(isStory) : []
	return stories.length === 0
		? new Set()
		: reachable(valueImports(project, resolve), [...stories, ...previewsOf(files)])
}

/** What each file imports that is still there when the code runs. An import of only types is gone then. */
export function valueImports({ root, files }: Project, resolve: Resolve): Imports {
	return new Map(
		files
			.filter(file => CODE_FILE.test(file))
			.map(file => [
				file,
				parseFile(root, file).imports.flatMap(({ specifier, kind }) =>
					kind === 'value' ? (resolve(file, specifier) ?? []) : [],
				),
			]),
	)
}
