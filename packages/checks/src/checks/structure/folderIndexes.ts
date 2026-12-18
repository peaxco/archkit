import { isTestFile } from '../../lib/project.ts'
import type { Finding } from '../../lib/findings.ts'

/**
 * Folders of helpers, where nothing but an index.ts says what is meant for others and what is a detail: utils/, hooks/,
 * config/ and constants/, in a domain or directly in src/, and each folder of src/lib/.
 */
const HELPERS = /^(?:src\/(?:domains\/[^/]+\/)?(?:config|constants|hooks|utils)|src\/lib\/[^/]+)(?=\/)/

/** The layers check then lets nobody outside import another file of the folder. */
export function checkFolderIndexes(files: readonly string[]): Finding[] {
	const code = files.filter(file => /\.tsx?$/.test(file) && !file.endsWith('.d.ts') && !isTestFile(file))
	const folders = new Set(code.flatMap(file => HELPERS.exec(file)?.[0] ?? []))
	const has = new Set(code)
	return [...folders]
		.filter(folder => !has.has(`${folder}/index.ts`) && !belongsInOneFile(folder, code))
		.map(folder => ({
			rule: 'structure/missing-folder-index',
			file: folder,
			line: 1,
			message: `${folder} has no index.ts, so nobody can tell what is meant for use outside it.`,
			fix: `Add ${folder}/index.ts that names only what others use, as in export { x } from './x.ts'.`,
		}))
}

/** The small files check asks to move these constants to constants.ts, and then there is no folder to give an index.ts. */
function belongsInOneFile(folder: string, code: readonly string[]): boolean {
	if (!/^src\/domains\/[^/]+\/constants$/.test(folder)) {
		return false
	}
	return code.includes(`${folder}.ts`) || code.filter(file => file.startsWith(`${folder}/`)).length === 1
}
