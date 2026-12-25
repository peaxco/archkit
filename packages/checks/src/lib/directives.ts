import { walk } from './ast.ts'
import type { ParsedFile } from './ast.ts'

/** React's words for where code runs. */
type Directive = 'use client' | 'use server'

/** Written at the top, it holds for the whole file. */
export function startsWith({ program }: ParsedFile, directive: Directive): boolean {
	return program.body.some(node => node.type === 'ExpressionStatement' && node.directive === directive)
}

/** Where it is written, also inside a function. */
export function linesOf({ program, lineAt }: ParsedFile, directive: Directive): number[] {
	const lines: number[] = []
	walk(program, node => {
		if (node.type === 'ExpressionStatement' && 'directive' in node && node.directive === directive) {
			lines.push(lineAt(node.start))
		}
	})
	return lines
}
