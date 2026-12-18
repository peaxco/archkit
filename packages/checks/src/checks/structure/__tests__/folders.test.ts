import { expect, it } from 'vitest'

import { BACKEND, createProject, FRONTEND, summary } from '../../../testing/createProject.ts'
import { structure } from '../structure.ts'

const USER = 'src/domains/user'
const INDEX = { [`${USER}/index.ts`]: '' }

const check = (files: Record<string, string>, config: object = BACKEND) =>
	summary(structure(createProject(config, { ...INDEX, ...files })))

const PINS = `export const PINS = {\n${Array.from({ length: 40 }, (_, index) => `\tn${index}: ${index},`).join('\n')}\n}`
const ERRORS = `import { defineErrors } from '@/lib/errors/index.ts'\n\nexport const userError = defineErrors({})`

it.each([`${USER}/utils`, `${USER}/hooks`, 'src/utils', 'src/hooks', 'src/config', 'src/constants', 'src/lib/apiKey'])(
	'wants an index.ts in %s',
	folder => {
		expect(check({ [`${folder}/a.ts`]: '' }, FRONTEND)).toEqual([`structure/missing-folder-index ${folder}:1`])
		expect(check({ [`${folder}/a.ts`]: '', [`${folder}/index.ts`]: '' }, FRONTEND)).toEqual(['passed'])
	},
)

it('wants no index.ts where each file is its own thing, for tests alone, or for declarations', () => {
	const files = {
		[`${USER}/models/findUser.ts`]: '',
		[`${USER}/schemas/userSchema.ts`]: '',
		[`${USER}/types/row.ts`]: '',
		[`${USER}/utils/__tests__/a.test.ts`]: '',
		'src/lib/worker/env.d.ts': '',
		'src/lib/once.ts': '',
		'src/db/connect.ts': '',
	}
	expect(check(files)).toEqual(['passed'])
})

it('accepts constants in one file, and in a folder with errors and topics of their own', () => {
	expect(check({ [`${USER}/constants.ts`]: ERRORS })).toEqual(['passed'])
	const folder = {
		[`${USER}/constants/index.ts`]: "export { userError } from './errors.ts'\nexport const MAX = 1",
		[`${USER}/constants/errors.ts`]: ERRORS,
		[`${USER}/constants/aaveMarket.ts`]: 'export const CHAIN = 1\nexport const POOL = 2',
		[`${USER}/constants/aavePins.ts`]: PINS,
	}
	expect(check(folder)).toEqual(['passed'])
})

it('refuses a constants folder with one file, and both a file and a folder', () => {
	expect(check({ [`${USER}/constants/index.ts`]: 'export const MAX = 1' })).toEqual([
		`structure/constants-place ${USER}/constants/index.ts:1`,
	])
	expect(check({ [`${USER}/constants/userError.ts`]: ERRORS })).toEqual([
		`structure/constants-place ${USER}/constants/userError.ts:1`,
	])
	const both = { [`${USER}/constants.ts`]: '', [`${USER}/constants/index.ts`]: '' }
	expect(check(both)).toEqual([`structure/constants-place ${USER}/constants.ts:1`])
})

it('refuses a file for one small constant, and errors outside errors.ts', () => {
	const files = {
		[`${USER}/constants/index.ts`]: '',
		[`${USER}/constants/MAX_ATTEMPTS.ts`]: 'export const MAX_ATTEMPTS = 8',
		[`${USER}/constants/userError.ts`]: ERRORS,
	}
	expect(check(files)).toEqual([
		`structure/small-constants-file ${USER}/constants/MAX_ATTEMPTS.ts:1`,
		`structure/errors-file ${USER}/constants/userError.ts:3`,
	])
})

it('refuses a file per type, from three small ones on', () => {
	const type = (name: string) => ({ [`${USER}/types/${name}.ts`]: `export type ${name} = string` })
	expect(check({ ...type('a'), ...type('b') })).toEqual(['passed'])
	expect(check({ ...type('a'), ...type('b'), ...type('c') })).toEqual([`structure/small-type-files ${USER}/types:1`])
	const topic = { [`${USER}/types/c.ts`]: 'export type C = string\nexport type D = string' }
	expect(check({ ...type('a'), ...type('b'), ...topic })).toEqual(['passed'])
})

const route = (name: string, code: string) => ({
	[`${USER}/routes/${name}/index.ts`]: `${code}\nexport const ${name} = 1`,
	[`${USER}/routes/${name}/__tests__/${name}.test.ts`]: '',
})
const FORWARD = `${USER}/routes/forward.ts`
const LOOSE = [`structure/loose-unit-file ${FORWARD}:1`]

it('accepts code beside the routes that two of them import, also through another shared file', () => {
	const files = {
		...route('a', "import { forward } from '../forward.ts'"),
		...route('b', "import { forward } from '@/domains/user/routes/forward.ts'"),
		[FORWARD]: "import { answer } from './answer.ts'\nexport const forward = answer\nexport const other = 1",
		[`${USER}/routes/answer.ts`]: 'export const answer = 1',
	}
	expect(check(files)).toEqual(['passed'])
})

it('refuses code beside the routes that one route uses, or that is a route itself', () => {
	const forward = { [FORWARD]: 'export const forward = 1' }
	expect(check(forward)).toEqual(LOOSE)
	const one = {
		...route('a', "import { forward } from '../forward.ts'"),
		[`${USER}/routes/a/part.ts`]: "import { forward } from '../forward.ts'\nexport const part = forward",
	}
	expect(check({ ...one, ...forward })).toEqual(LOOSE)
	const mounted = {
		...one,
		...route('b', "import { forward } from '../forward.ts'"),
		[`${USER}/routes/index.ts`]: "import { forward } from './forward.ts'\nexport const routes = forward",
	}
	expect(check({ ...mounted, ...forward })).toEqual(LOOSE)
})

const small = (folder: string, count: number, code = (name: string) => `export const ${name} = () => 1`) =>
	Object.fromEntries(Array.from({ length: count }, (_, index) => [`${folder}/f${index}.ts`, code(`f${index}`)]))

it.each(['utils', 'schemas', 'models'])('refuses a topic spread over many small files in %s', folder => {
	const index = { [`${USER}/${folder}/index.ts`]: '' }
	expect(check({ ...index, ...small(`${USER}/${folder}`, 5) })).toEqual(['passed'])
	expect(check({ ...index, ...small(`${USER}/${folder}`, 6) })).toEqual([
		`structure/many-small-files ${USER}/${folder}:1`,
	])
})

it('accepts many files that are each a topic, or a thing of their own', () => {
	const topic = (name: string) => `export const ${name} = 1\nexport const ${name}Of = 2`
	const index = { [`${USER}/utils/index.ts`]: '' }
	expect(check({ ...index, ...small(`${USER}/utils`, 9, topic) })).toEqual(['passed'])
	expect(check(small(`${USER}/actions`, 9))).toEqual(['passed'])
})

it('wants the small constants of tests in one file, and leaves the helpers', () => {
	const constant = (name: string) => `export const ${name} = 'https://example.com'`
	expect(check(small('src/testing', 2, constant))).toEqual(['passed'])
	expect(check(small('src/testing', 3, constant))).toEqual(['structure/small-constants-file src/testing:1'])
	expect(check(small('src/testing', 9))).toEqual(['passed'])
	const made = (name: string) => `export const ${name} = setupServer().server`
	expect(check({ ...small('src/testing', 2, constant), 'src/testing/a.ts': made('a') })).toEqual(['passed'])
	const declared = (name: string) => `export function ${name}() {}`
	expect(check(small('src/testing', 9, declared))).toEqual(['passed'])
})
