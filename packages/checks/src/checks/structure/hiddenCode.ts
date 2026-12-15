import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { IGNORED_FOLDERS, isGenerated } from '../../lib/project.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

/** Git, Biome, fallow and archkit skip folders with these names wherever they are, and drizzle with a database. */
const SKIPPED_NAMES: ReadonlySet<string> = new Set([...IGNORED_FOLDERS, 'drizzle'])

const OTHER_CODE = /\.(?:[cm]?jsx?|[cm]ts)$/

/** Code in src/ that a tool would pass over without a word. */
export function checkHiddenCode(project: Project): Finding[] {
	return [...skippedFolders(project).map(skippedFolder), ...project.files.filter(isOtherCode(project)).map(otherCode)]
}

/** Reads the disk, because git doesn't list what it ignores. */
function skippedFolders({ root, config }: Project): string[] {
	const src = path.join(root, 'src')
	if (!existsSync(src)) {
		return []
	}
	const hasDatabase = config.kind === 'backend' && config.database
	const skipped = hasDatabase ? SKIPPED_NAMES : IGNORED_FOLDERS
	const folders = readdirSync(src, { recursive: true, withFileTypes: true })
		.filter(entry => entry.isFile())
		.map(entry => path.relative(root, entry.parentPath).split(path.sep))
		.flatMap(parts => {
			const index = parts.findIndex(part => skipped.has(part))
			return index === -1 ? [] : [parts.slice(0, index + 1).join('/')]
		})
	return [...new Set(folders)].filter(folder => !isGenerated(config, `${folder}/`)).sort()
}

const isOtherCode =
	({ config }: Project) =>
	(file: string): boolean =>
		file.startsWith('src/') && OTHER_CODE.test(file) && !isGenerated(config, file)

function skippedFolder(folder: string): Finding {
	return {
		rule: 'structure/skipped-folder',
		file: folder,
		line: 1,
		message: `Tools skip every folder called "${path.posix.basename(folder)}", so nothing checks the code in it.`,
		fix: 'Give it another name.',
	}
}

function otherCode(file: string): Finding {
	return {
		rule: 'structure/file-type',
		file,
		line: 1,
		message: 'Code in src/ is TypeScript. Our checks read only .ts and .tsx files.',
		fix: 'Rename it to .ts, or .tsx when it has JSX.',
	}
}
