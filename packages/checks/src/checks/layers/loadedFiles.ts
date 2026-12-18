import path from 'node:path'

import { walk } from '../../lib/ast.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'

/**
 * Files of the project that a file starts or loads without an import: new URL('./sum.worker.ts', import.meta.url), as for
 * a worker, and import.meta.glob('./pages/*.tsx').
 */
export function loadedFiles({ file, program }: ParsedFile, files: readonly string[]): string[] {
	const folder = path.posix.dirname(file)
	const found: string[] = []
	walk(program, node => {
		const url = workerUrl(node)
		if (url !== null) {
			found.push(path.posix.join(folder, url))
		}
		const globs = globsOf(node).map(glob => atRoot(glob, folder))
		const isLeftOut = (one: string) =>
			globs.some(glob => glob.startsWith('!') && path.matchesGlob(one, glob.slice(1)))
		for (const glob of globs.filter(one => !one.startsWith('!'))) {
			found.push(...files.filter(one => path.matchesGlob(one, glob) && !isLeftOut(one)))
		}
	})
	return found.filter(one => files.includes(one))
}

function workerUrl(node: Node): string | null {
	if (node.type !== 'NewExpression' || node.callee.type !== 'Identifier' || node.callee.name !== 'URL') {
		return null
	}
	const [target, base] = node.arguments
	const isBesideFile =
		base?.type === 'MemberExpression' && isImportMeta(base.object) && nameOf(base.property) === 'url'
	return isBesideFile && target !== undefined ? textOf(target) : null
}

function globsOf(node: Node): string[] {
	if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') {
		return []
	}
	const { object, property } = node.callee
	const [globs] = node.arguments
	if (!isImportMeta(object) || nameOf(property) !== 'glob' || globs === undefined) {
		return []
	}
	const all = globs.type === 'ArrayExpression' ? globs.elements : [globs]
	return all.flatMap(one => (one === null ? [] : (textOf(one) ?? [])))
}

/** Vite reads /src/... from the root, @/... as the alias, and anything else from the file's folder. */
function atRoot(glob: string, folder: string): string {
	const isLeftOut = glob.startsWith('!')
	const plain = isLeftOut ? glob.slice(1) : glob
	const full = plain.startsWith('/')
		? plain.slice(1)
		: plain.startsWith('@/')
			? `src/${plain.slice(2)}`
			: path.posix.join(folder, plain)
	return isLeftOut ? `!${full}` : full
}

function isImportMeta(node: Node): boolean {
	return node.type === 'MetaProperty' && node.meta.name === 'import'
}

function nameOf(node: Node): string | null {
	return node.type === 'Identifier' ? node.name : null
}

function textOf(node: Node): string | null {
	if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
		return node.quasis[0]?.value.cooked ?? null
	}
	return node.type === 'Literal' && typeof node.value === 'string' ? node.value : null
}
