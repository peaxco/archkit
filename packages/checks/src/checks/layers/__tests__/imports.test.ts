import { mkdirSync, symlinkSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { loadProject } from '../../../lib/project.ts'
import { BACKEND, createFolder, FRONTEND, summary } from '../../../testing/createProject.ts'
import { createTypedProject, TSCONFIG } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

const check = (config: object, files: Record<string, string>) => summary(layers(createTypedProject(config, files)))

const USER = {
	'src/domains/user/index.ts': `export type User = { id: string }`,
	'src/domains/user/models/users.ts': `export const users = 1`,
	'src/domains/user/actions/index.ts': `export { getUser } from './getUser.ts'`,
	'src/domains/user/actions/getUser.ts': `import { users } from '../models/users.ts'\nexport const getUser = () => users`,
	'src/domains/user/routes/index.ts': `export const routes = 1`,
}

it('accepts imports that go down the layers', () => {
	const route = `import { getUser } from '../../actions/index.ts'\nexport const get = getUser`
	expect(check(BACKEND, { ...USER, 'src/domains/user/routes/getUser/index.ts': route })).toEqual(['passed'])
})

it('rejects a route that skips actions and a model that imports an action', () => {
	const files = {
		...USER,
		'src/domains/user/routes/getUser/index.ts': `\nimport { users } from '../../models/users.ts'\nexport const a = users`,
		'src/domains/user/models/other.ts': `import { getUser } from '../actions/index.ts'\nexport const a = getUser`,
	}
	expect(check(BACKEND, files)).toEqual([
		'layers/direction src/domains/user/models/other.ts:1',
		'layers/direction src/domains/user/routes/getUser/index.ts:2',
	])
})

it('lets only actions use the code of another domain, and anyone its types', () => {
	const imports = `import { getUser } from '@/domains/user/actions/index.ts'`
	const files = {
		...USER,
		'src/domains/billing/index.ts': '',
		'src/domains/billing/actions/charge.ts': `${imports}\nexport const charge = () => getUser()`,
		'src/domains/billing/models/a.ts': `${imports}\nexport const a = getUser`,
		'src/domains/billing/models/b.ts': `import type { User } from '@/domains/user/index.ts'\nexport const b = (u: User) => u`,
	}
	expect(check(BACKEND, files)).toEqual(['layers/cross-domain-code src/domains/billing/models/a.ts:1'])
})

it('keeps routes/index.ts for the app', () => {
	const mount = `import { routes } from '@/domains/user/routes/index.ts'\nexport const a = () => routes`
	const files = { ...USER, 'src/app.ts': mount, 'src/domains/billing/actions/a.ts': mount }
	expect(check(BACKEND, files)).toEqual(['layers/routes-are-for-the-app src/domains/billing/actions/a.ts:1'])
})

it('keeps the inside of a feature private and components free of data', () => {
	const files = {
		'src/domains/user/index.ts': '',
		'src/domains/user/api/fetchUser.ts': 'export const fetchUser = 1',
		'src/domains/user/components/Card.tsx': `import { fetchUser } from '../api/fetchUser.ts'\nexport const Card = fetchUser`,
		'src/domains/user/features/Login/index.ts': `export { Login } from './Login.tsx'`,
		'src/domains/user/features/Login/Login.tsx': 'export const Login = 1',
		'src/domains/user/features/Profile/index.ts': `export { Login } from '../Login/Login.tsx'`,
		'src/domains/user/features/Settings/index.ts': `export { Login } from '../Login/index.ts'`,
	}
	expect(check(FRONTEND, files)).toEqual([
		'layers/direction src/domains/user/components/Card.tsx:1',
		'layers/unit-internals src/domains/user/features/Profile/index.ts:1',
	])
})

it('rejects a domain type that comes from types/', () => {
	const files = {
		'src/domains/user/index.ts': `import type { Row } from './types/row.ts'\nexport type User = Row`,
		'src/domains/user/types/row.ts': 'export type Row = { id: string }',
	}
	expect(check(BACKEND, files)).toEqual(['layers/domain-type-in-types-folder src/domains/user/index.ts:1'])
})

it.each([`'../../../api/src/utils/a.ts'`, `'@/../../api/src/utils/a.ts'`])('keeps %s of another app out', target => {
	const code = `import type { A } from ${target}\nexport { a } from ${target}\nexport const b = () => import(${target})`
	expect(check(FRONTEND, { 'src/utils/b.ts': code })).toEqual(
		[1, 2, 3].map(line => `layers/outside-project src/utils/b.ts:${line}`),
	)
})

it('accepts a file of the same project outside src', () => {
	expect(check(FRONTEND, { 'src/utils/b.ts': `import manifest from '../../package.json'` })).toEqual(['passed'])
})

/** Yarn links each workspace into node_modules, under its name. */
const importsFrom = (config: object) => {
	const root = createFolder({
		'archkit.json': '{"kind":"monorepo"}',
		'web/archkit.json': JSON.stringify(FRONTEND),
		'web/tsconfig.json': TSCONFIG,
		'web/src/utils/b.ts': `import { a } from '@demo/other/src/a.ts'\nexport const b = a`,
		'other/package.json': '{"name":"@demo/other"}',
		'other/src/a.ts': 'export const a = 1',
		...config,
	})
	mkdirSync(path.join(root, 'node_modules/@demo'), { recursive: true })
	symlinkSync(path.join(root, 'other'), path.join(root, 'node_modules/@demo/other'))
	return summary(layers(loadProject(path.join(root, 'web'))))
}

it('keeps another app out, also under its package name', () => {
	expect(importsFrom({ 'other/archkit.json': JSON.stringify(BACKEND) })).toEqual([
		'layers/outside-project src/utils/b.ts:1',
	])
})

it('accepts the contracts, and a shared package that archkit does not check', () => {
	expect(importsFrom({ 'other/archkit.json': '{"kind":"contracts"}' })).toEqual(['passed'])
	expect(importsFrom({})).toEqual(['passed'])
})

it('checks an import() whose path is in backquotes like any other import', () => {
	const code = 'export const b = () => import(`../../../api/src/utils/a.ts`)'
	expect(check(FRONTEND, { 'src/utils/b.ts': code })).toEqual(['layers/outside-project src/utils/b.ts:1'])
})

it('rejects an import() whose path is built while the code runs', () => {
	// Split, so that no linter takes it for a template that lost its backquotes.
	const code = ['export const load = (name: string) => import(`./locales/$', '{name}.ts`)'].join('')
	expect(check(FRONTEND, { 'src/utils/load.ts': code })).toEqual(['layers/dynamic-import-path src/utils/load.ts:1'])
})
