import type { ProjectKind } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Checker, TypedFile } from '../../lib/types.ts'

import { findDataSources } from './dataSources.ts'
import { createUseCheck } from './safeUses.ts'

/**
 * Data from outside goes into a schema, or into something declared as unknown. Two lists say what that means: where data
 * comes from (dataSources.ts), and which uses are safe (safeUses.ts). Both hold what people write every day. A rare way
 * around them is left to a review, because each exception for one refuses good code somewhere else.
 */
export function watchValues(checker: Checker, kind: ProjectKind): (typed: TypedFile) => Finding[] {
	const sourcesIn = findDataSources(checker, kind)
	return typed => {
		const sources = sourcesIn(typed)
		const isSafe = createUseCheck(typed, sources)
		return sources
			.filter(source => !isSafe(source))
			.map(({ node, request }) => ({
				rule: 'layers/unchecked-value',
				file: typed.file,
				line: typed.lineOf(node),
				...(request === null ? DATA : input(request)),
			}))
	}
}

type Text = Pick<Finding, 'message' | 'fix'>

const DATA: Text = {
	message: 'This is data from outside, and nothing checks that it has the type expected here.',
	fix: 'Read it with a schema: schema.parse(...). Or declare it as unknown and parse it later.',
}

function input(part: string): Text {
	return {
		message: 'This is what a caller sent, and nothing has checked it.',
		fix: `Add validate("${part}", schema) to the route, and use c.req.valid("${part}"). Or give it straight to schema.parse(...).`,
	}
}
