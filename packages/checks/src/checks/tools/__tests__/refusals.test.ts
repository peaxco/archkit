import { expect, it } from 'vitest'

import { BACKEND, createProject } from '../../../testing/createProject.ts'
import { untestedRefusals } from '../refusals.ts'
import type { Mutant } from '../mutationReport.ts'

const ACTION = 'src/domains/user/actions/a.ts'
const ERRORS = "export const userError = defineErrors({ NOT_YOURS: 403, 'NO_SESSION': 401, USER_NOT_FOUND: 404 })"

/** What is reported when this part of the code becomes that, and no test fails. */
function found(code: string, part: string, to: string): number[] {
	const project = createProject(BACKEND, { 'src/domains/user/constants.ts': ERRORS, [ACTION]: code })
	const start = Buffer.byteLength(code.slice(0, code.indexOf(part)))
	const mutant: Mutant = {
		file: ACTION,
		line: 7,
		status: 'survived',
		span: [start, start + Buffer.byteLength(part)],
		change: { to },
		covering_tests: [],
	}
	return untestedRefusals(project, [mutant]).map(({ line }) => line)
}

const refuse = (code: string) => `{ throw commonError('${code}') }`

it.each([
	['!may', `if (!may) ${refuse('FORBIDDEN')}`],
	['caller.id !== id', `if (caller.id !== id) ${refuse('FORBIDDEN')}`],
	['a && b', `if (a && b) ${refuse('FORBIDDEN')}`],
	['a || b', `if (a || b) ${refuse('FORBIDDEN')}`],
	['caller === null', `if (caller === null) ${refuse('UNAUTHENTICATED')}`],
	['!may', "if (!may) throw commonError('FORBIDDEN')"],
	['!may', "if (!may) { log.warn('refused'); throw commonError('FORBIDDEN') }"],
	['!may', "if (!may) { throw userError('NOT_YOURS') }"],
	['!may', "if (!may) { throw userError('NO_SESSION') }"],
	['!may', `const name = 'é – 日本'; if (!may) ${refuse('FORBIDDEN')}`],
])('reports a check of %s that nobody misses: %s', (condition, code) => {
	expect(found(code, condition, 'false')).toEqual([7])
})

it('reports one that refuses in an else', () => {
	const code = `if (may) { save() } else ${refuse('FORBIDDEN')}`
	expect(found(code, 'may', 'true')).toEqual([7])
	expect(found(code, 'may', 'false')).toEqual([])
})

it.each([
	['another answer than a refusal', "if (!user) { throw userError('USER_NOT_FOUND') }", '!user', 'false'],
	['a check that now refuses everybody', `if (!may) ${refuse('FORBIDDEN')}`, '!may', 'true'],
	['a part of the condition', `if (a || b) ${refuse('FORBIDDEN')}`, 'a', 'false'],
	['a refusal inside another if', `if (a) { if (b) ${refuse('FORBIDDEN')} }`, 'a', 'false'],
	['a condition outside an if', "const token = ok ? 'a' : null", 'ok', 'false'],
	['an error whose code is worked out', 'if (!may) { throw commonError(code) }', '!may', 'false'],
	['a branch that throws nothing', 'if (!may) { return null }', '!may', 'false'],
])('leaves alone %s', (_name, code, part, to) => {
	expect(found(code, part, to)).toEqual([])
})
