import { parseFile, walk } from '../../lib/ast.ts'
import type { Node } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

const CONFIG = 'vitest.config.ts'
const LIVE_CONFIG = 'vitest.live.config.ts'
/** The project that verify runs as the unit tests. */
const UNIT = 'unit'

/**
 * A live test calls a real service, so it may only run when a person asks for it. fallow's mutation testing runs every
 * project in vitest.config.ts, thousands of times, so a project of its own in there isn't apart enough.
 */
export function checkLiveTests({ root, files }: Project): Finding[] {
	if (!files.some(file => /^src\/.*\.live\.test\.ts$/.test(file))) {
		return []
	}
	const leavesOut = files.includes(CONFIG) && leavesOutLiveTests(parseFile(root, CONFIG).program)
	return [
		...(leavesOut
			? []
			: [
					finding(
						CONFIG,
						'The unit tests run the live tests too, which call a real service.',
						"Add exclude: ['**/*.live.test.ts'] to the unit project.",
					),
				]),
		...(files.includes(LIVE_CONFIG)
			? []
			: [
					finding(
						LIVE_CONFIG,
						'It is missing, so nothing can run the live tests.',
						'Write it as the rules on tests show, with a script "test:live" that runs it.',
					),
				]),
	]
}

/** Whether the project called unit has such a glob written out in its exclude. Another project's says nothing about it. */
function leavesOutLiveTests(program: Node): boolean {
	let isLeftOut = false
	walk(program, node => {
		if (node.type === 'ObjectExpression' && isUnit(fieldOf(node, 'name'))) {
			const exclude = fieldOf(node, 'exclude')
			isLeftOut ||=
				exclude?.type === 'ArrayExpression' &&
				exclude.elements.some(one => one !== null && (textOf(one) ?? '').includes('.live.test.'))
		}
	})
	return isLeftOut
}

/** 'unit', or { label: 'unit', color: 'green' } */
function isUnit(name: Node | null): boolean {
	const label = name?.type === 'ObjectExpression' ? fieldOf(name, 'label') : name
	return label !== null && textOf(label) === UNIT
}

function fieldOf(object: Extract<Node, { type: 'ObjectExpression' }>, name: string): Node | null {
	const field = object.properties.find(
		property => property.type === 'Property' && property.key.type === 'Identifier' && property.key.name === name,
	)
	return field?.type === 'Property' ? field.value : null
}

function textOf(node: Node): string | null {
	return node.type === 'Literal' && typeof node.value === 'string' ? node.value : null
}

function finding(file: string, message: string, fix: string): Finding {
	return { rule: 'setup/live-tests', file, line: 1, message, fix }
}
