import { expect, it } from 'vitest'

import { BACKEND, FRONTEND, WAKU } from '../../../testing/createProject.ts'
import { createTypedProject } from '../../../testing/createTypedProject.ts'
import { structure } from '../structure.ts'

const RULE = 'structure/error-code-with-two-statuses'
const IMPORT = "import { defineErrors } from '@/lib/errors/index.ts'"
const PAY = 'src/domains/pay/constants.ts'
const USER = 'src/domains/user/constants.ts'

const FILES = {
	'src/lib/errors/index.ts': `export { commonError } from './commonError.ts'\nexport { defineErrors } from './defineErrors.ts'`,
	'src/lib/errors/defineErrors.ts':
		'export function defineErrors<const Statuses extends Readonly<Record<string, number>>>(statuses: Statuses) { return Object.keys(statuses) }',
	'src/lib/errors/commonError.ts': `import { commonErrors } from '@acme/contracts/commonErrors.ts'
		import { defineErrors } from './defineErrors.ts'
		export const commonError = defineErrors(commonErrors)`,
	'node_modules/@acme/contracts/commonErrors.ts': 'export const commonErrors = { NOT_FOUND: 404 } as const',
	'src/domains/pay/index.ts': '',
	'src/domains/user/index.ts': '',
}

const check = (files: Record<string, string>, config: object = BACKEND) => {
	const result = structure(createTypedProject(config, { ...FILES, ...files }))
	const findings = result.status === 'failed' ? result.findings.filter(({ rule }) => rule === RULE) : []
	return { lines: findings.map(({ file, line }) => `${file}:${line}`), findings }
}

const list = (codes: string) => `${IMPORT}\nexport const error = defineErrors({\n\t${codes}\n})`

it('reports a code that has another status in another domain, on the later file', () => {
	const files = { [USER]: list('EXPIRED: 409'), [PAY]: list('EXPIRED: 410') }
	const { lines, findings } = check(files)
	expect(lines).toEqual([`${USER}:3`])
	expect(findings[0]?.message).toContain(`EXPIRED is 409 here and 410 in ${PAY}`)
	expect(check(files, WAKU).lines).toEqual([`${USER}:3`])
	expect(check(files, FRONTEND).lines).toEqual([])
})

it('counts what all domains share as right, also when it comes from another package', () => {
	expect(check({ [PAY]: list('NOT_FOUND: 410') }).lines).toEqual([`${PAY}:3`])
	const upstream = { 'src/lib/upstream/upstreamError.ts': list('FAILED: 502'), [PAY]: list('FAILED: 503') }
	expect(check(upstream).lines).toEqual([`${PAY}:3`])
})

it('compares every place with the first', () => {
	const files = {
		[PAY]: list('EXPIRED: 410'),
		[USER]: list('EXPIRED: 409'),
		'src/domains/zoo/constants.ts': list('EXPIRED: 409'),
	}
	expect(check(files).lines).toEqual([`${USER}:3`, `src/domains/zoo/constants.ts:3`])
})

it('reads a list that takes over another one, and points to the call when the code is written elsewhere', () => {
	const shared = { 'src/utils/errors.ts': 'export const more = { EXPIRED: 410 } as const' }
	const taken = `import { more } from '@/utils/errors.ts'\n${IMPORT}\n\nexport const error = defineErrors({ ...more, OTHER: 400 })`
	expect(check({ ...shared, [PAY]: list('EXPIRED: 409'), [USER]: taken }).lines).toEqual([`${USER}:4`])
})

it('reads a status that has a name, and two lists of one file', () => {
	const files = {
		[PAY]: `${IMPORT}\nconst GONE = 410\nexport const a = defineErrors({ OLD: GONE })\nexport const b = defineErrors({ 'OLD': 409 })`,
	}
	expect(check(files).lines).toEqual([`${PAY}:4`])
})

it.each([
	[
		'the same code with the same status',
		{ [USER]: list('EXPIRED: 409'), [PAY]: list('EXPIRED: 409, NOT_FOUND: 404') },
	],
	['a status that nobody knows yet', { [USER]: list('EXPIRED: 409'), [PAY]: list('EXPIRED: Number(410)') }],
	['tests', { [USER]: list('EXPIRED: 409'), 'src/domains/user/__tests__/a.test.ts': list('EXPIRED: 410') }],
	['the helpers of tests', { [USER]: list('EXPIRED: 409'), 'src/testing/errors.ts': list('EXPIRED: 410') }],
])('accepts %s', (_name, files) => {
	expect(check(files).lines).toEqual([])
})
