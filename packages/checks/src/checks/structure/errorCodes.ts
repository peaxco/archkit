import { parseFile, walk } from '../../lib/ast.ts'
import { isTestFile } from '../../lib/project.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

/** One code can be there for a reason of its own. Two are the start of a list. A domain's only code isn't one either. */
const FEWEST = 2

/**
 * Lists of domains' error codes that somebody wrote a second time, outside the domains. A new error is missing there until
 * a client meets it. Inside src/app, some codes of a domain can be a choice, so there it takes all codes of one.
 */
export function checkErrorCodes(root: string, files: readonly string[]): Finding[] {
	const parsed = files.filter(file => /\.tsx?$/.test(file) && !isTestFile(file)).map(file => parseFile(root, file))
	const lists = parsed
		.filter(({ file }) => isInDomain(file))
		.flatMap(definedCodes)
		.filter(codes => codes.length > 0)
	const known = new Set(lists.flat())
	return parsed
		.filter(({ file }) => !isInDomain(file) && !file.startsWith('src/testing/'))
		.flatMap(target =>
			writtenLists(target)
				.filter(({ texts }) => repeats(target.file, texts, lists, known))
				.map(({ texts, line }) => ({
					rule: 'structure/repeated-error-codes',
					file: target.file,
					line,
					message: `${texts.filter(text => known.has(text)).length} error codes of domains are written here a second time, so a new one will be missing.`,
					fix: "Use the codes of the domain's errors, as in userError.codes. src/lib can't import a domain: take the codes as an argument, and let each route pass those of its domain, or let src/app put the lists together.",
				})),
		)
}

function repeats(
	file: string,
	texts: readonly string[],
	lists: readonly (readonly string[])[],
	known: ReadonlySet<string>,
): boolean {
	if (texts.filter(text => known.has(text)).length < FEWEST) {
		return false
	}
	return (
		!file.startsWith('src/app/') ||
		lists.some(codes => codes.length >= FEWEST && codes.every(code => texts.includes(code)))
	)
}

function isInDomain(file: string): boolean {
	return file.startsWith('src/domains/')
}

/** The names given to each defineErrors({...}) of the file. */
function definedCodes({ program }: ParsedFile): string[][] {
	const found: string[][] = []
	walk(program, node => {
		if (
			node.type === 'CallExpression' &&
			node.callee.type === 'Identifier' &&
			node.callee.name === 'defineErrors'
		) {
			const [codes] = node.arguments
			found.push(codes?.type === 'ObjectExpression' ? codes.properties.flatMap(keyOf) : [])
		}
	})
	return found
}

function keyOf(property: Node): string[] {
	if (property.type !== 'Property' || property.computed) {
		return []
	}
	const { key } = property
	if (key.type === 'Identifier') {
		return [key.name]
	}
	return key.type === 'Literal' && typeof key.value === 'string' ? [key.value] : []
}

/** The texts of each list in the file: ['A', 'B']. */
function writtenLists({ program, lineAt }: ParsedFile): { readonly texts: string[]; readonly line: number }[] {
	const found: { texts: string[]; line: number }[] = []
	walk(program, node => {
		if (node.type === 'ArrayExpression') {
			const texts = node.elements.flatMap(element =>
				element?.type === 'Literal' && typeof element.value === 'string' ? [element.value] : [],
			)
			found.push({ texts, line: lineAt(node.start) })
		}
	})
	return found
}
