import path from 'node:path'

import { locate } from '../../lib/location.ts'
import { testsFolderOf } from '../structure/testRules.ts'
import type { ImportedModule } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

/**
 * Their index.ts lists what the app or other domains may use, so the domain itself doesn't go through it. checkImport
 * keeps the inside of each feature and route private.
 */
const PUBLIC_LISTS: ReadonlySet<string> = new Set(['actions', 'features', 'pages', 'routes', 'schemas'])

type Edge = { readonly file: string; readonly target: string; readonly imported: ImportedModule }

type Check = (edge: Edge) => Finding[]

type Options = {
	/** The folders of a domain whose children have tests of their own, as in structure/folders.ts. */
	readonly units: readonly string[]
	/**
	 * Files that package.json makes public. Such an index.ts says what other packages may use, and to export a detail there
	 * for the code beside it would publish it, so that code doesn't go through it.
	 */
	readonly published: ReadonlySet<string>
}

/**
 * A folder with an index.ts is used through it, also by tests of other folders. Files of the folder, its own __tests__
 * too, import each other directly: through the index.ts they would import themselves.
 */
export function createFolderIndexCheck(files: readonly string[], { units, published }: Options): Check {
	const indexes = new Map(
		files
			.filter(file => /\/index\.tsx?$/.test(file) && !published.has(file))
			.map(file => [path.posix.dirname(file), file]),
	)
	return edge => {
		const index = foldersAround(edge)
			.filter(folder => !edge.file.startsWith(`${testsFolderOf(folder, units)}/`))
			.map(folder => indexes.get(folder))
			.find(found => found !== undefined)
		return index === undefined || index === edge.target || !isChecked(edge) ? [] : [reachesInside(edge, index)]
	}
}

/** The folders that hold the target and not the importer, outermost first. src and a domain itself are none of them. */
function foldersAround({ file, target }: Edge): string[] {
	const parts = path.posix.dirname(target).split('/')
	const first = parts[1] === 'domains' ? 4 : 2
	return parts
		.map((_part, index) => parts.slice(0, index + 1).join('/'))
		.slice(first - 1)
		.filter(folder => !file.startsWith(`${folder}/`))
}

/** Between domains, and from the app into one, fallow's boundaries already say which files are public. */
function isChecked({ file, target }: Edge): boolean {
	const to = locate(target)
	if (to.kind === 'outside') {
		return true
	}
	const from = locate(file)
	return from.kind !== 'outside' && from.domain === to.domain && !isPublicList(to)
}

function isPublicList(to: ReturnType<typeof locate>): boolean {
	return to.kind === 'domainFolder' && PUBLIC_LISTS.has(to.folder)
}

function reachesInside({ file, target, imported }: Edge, index: string): Finding {
	const folder = path.posix.dirname(index)
	return {
		rule: 'layers/folder-internals',
		file,
		line: imported.line,
		message: `${target.slice(folder.length + 1)} is inside ${folder}, and only its index.ts is for use outside it.`,
		fix: `Import from ${index}. What is missing there is a detail of the folder, or has to be exported there first.`,
	}
}
