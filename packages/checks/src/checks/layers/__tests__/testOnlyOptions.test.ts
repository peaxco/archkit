import { expect, it } from 'vitest'

import { BACKEND, createProject, summary } from '../../../testing/createProject.ts'
import { layers } from '../layers.ts'

const CLIENT = 'src/lib/pay/createClient.ts'
const APP = 'src/app/start.ts'
const TEST = 'src/lib/pay/__tests__/createClient.test.ts'

const OPTIONS = 'type Options = {\n\tkey: string\n\tfetch?: Fetch\n}'
const DECLARED = `${OPTIONS}\nexport function createClient({ key, fetch }: Options) { return { key, fetch } }`
const IMPORT = "import { createClient } from '@/lib/pay/index.ts'\n"

const check = (
	app: string,
	{ client = DECLARED, test = "createClient({ key: 'a', fetch: fake })", other = '' } = {},
) => {
	const project = createProject(BACKEND, {
		'tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
		[CLIENT]: client,
		'src/lib/pay/index.ts': "export { createClient } from './createClient.ts'",
		[APP]: `${IMPORT}${app}`,
		'src/app/other.ts': other,
		[TEST]: `import { createClient } from '../createClient.ts'\n${test}`,
	})
	return summary(layers(project)).filter(one => one.startsWith('layers/only-tests-pass-it'))
}

it.each([
	['a whole module', "import * as pay from '@/lib/pay/index.ts'\npay.createClient({ key: 'a', fetch })"],
	['import()', "const { createClient } = await import('@/lib/pay/index.ts')\ncreateClient({ key: 'a', fetch })"],
	['another name', "export { createClient as makeClient } from '@/lib/pay/index.ts'"],
])('says nothing when another file of the app reaches it through %s', (_name, code) => {
	expect(check("createClient({ key: 'a' })", { other: code })).toEqual([])
	expect(check("createClient({ key: 'a' })", { other: "import * as z from 'zod'\nz.string()" })).toEqual(REPORTED)
})

const REPORTED = [`layers/only-tests-pass-it ${CLIENT}:3`]

it.each([
	['an object', "createClient({ key: 'a' })"],
	['an object with a name', "const settings = { key: 'a' } as const\ncreateClient(settings)"],
	['an object made of others', "const shared = { key: 'a' }\ncreateClient({ ...shared, ...(b ? { key } : {}) })"],
	['every call', "createClient({ key: 'a' })\ncreateClient({ key: 'b' })"],
])('reports an option that only tests pass, with %s in the app', (_name, app) => {
	expect(check(app)).toEqual(REPORTED)
})

it.each([
	['an arrow function', `${OPTIONS}\nexport const createClient = ({ key, fetch }: Options) => ({ key, fetch })`, 3],
	['an interface', 'interface Options {\n\tfetch?: Fetch\n}\nexport function createClient(options: Options) {}', 2],
	['a type in place', 'export function createClient(options: { fetch?: Fetch } = {}) {}', 1],
])('reads the options of %s', (_name, client, line) => {
	expect(check('createClient({ key })', { client })).toEqual([`layers/only-tests-pass-it ${CLIENT}:${line}`])
})

it.each([
	['passes it', "createClient({ key: 'a', fetch })"],
	['passes it in one of its calls', "createClient({ key: 'a' })\ncreateClient({ key: 'a', fetch })"],
	['passes it sometimes', "createClient({ key: 'a', ...(b ? { fetch } : {}) })"],
	['passes an object from elsewhere', 'createClient(readSettings())'],
	['spreads an object from elsewhere', "createClient({ key: 'a', ...settings })"],
	['spreads its arguments', 'createClient(...settings)'],
	['passes a name that is computed', "createClient({ key: 'a', [name]: 1 })"],
	['hands the function on', "createClient({ key: 'a' })\nstart(createClient)"],
	['never calls it', 'const a = 1'],
	['sets it later', "const options: Options = { key: 'a' }\noptions.fetch = fetch\ncreateClient(options)"],
	[
		'lets another function set it',
		"const options = { key: 'a' }\nObject.assign(options, more)\ncreateClient(options)",
	],
])('says nothing when the app %s', (_name, app) => {
	expect(check(app)).toEqual([])
})

it('says nothing about an option that tests do not pass either', () => {
	expect(check("createClient({ key: 'a' })", { test: "createClient({ key: 'a' })" })).toEqual([])
})

it('says nothing about a function whose name two files export', () => {
	const project = createProject(BACKEND, {
		[CLIENT]: DECLARED,
		'src/lib/other/createClient.ts': DECLARED,
		'src/lib/pay/use.ts': "import { createClient } from './createClient.ts'\ncreateClient({ key: 'a' })",
		[TEST]: "import { createClient } from '../createClient.ts'\ncreateClient({ fetch })",
	})
	expect(summary(layers(project)).filter(one => one.includes('only-tests-pass-it'))).toEqual([])
})
