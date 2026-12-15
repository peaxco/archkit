import { expect, it } from 'vitest'

import { BACKEND, createProject, FRONTEND, summary } from '../../../testing/createProject.ts'
import { structure } from '../structure.ts'

const USER = 'src/domains/user'

const check = (files: Record<string, string>, config: object = FRONTEND) =>
	summary(structure(createProject(config, { [`${USER}/index.ts`]: '', ...files })))

it.each([
	['components/UserCard.tsx', 'export function UserCard() {}'],
	['components/UserCard.tsx', 'export type UserCardProps = { id: string }\nexport function UserCard() {}'],
	['components/UserCard.tsx', 'export interface Shown {}\nexport const UserCard = () => 1'],
	['components/UserCard.tsx', 'const UserCard = () => 1\nexport { UserCard }'],
	['components/UserCard.tsx', 'type Props = { id: string }\nexport function UserCard() {}\nexport { Props }'],
	['components/UserCard.tsx', "export function UserCard() {}\nexport type { User } from '../index.ts'"],
	['components/UserCard.tsx', "export function UserCard() {}\nexport { type User } from '../index.ts'"],
	['components/UserCard.tsx', "export function UserCard() {}\nexport type * from '../types/user.ts'"],
	['components/MyList.tsx', 'function Item() {}\nexport function MyList() {}\nMyList.Item = Item'],
	[
		'components/MyList.tsx',
		'const List = () => 1\nconst Item = () => 2\nexport const MyList = Object.assign(List, { Item })',
	],
	[
		'schemas/userSchema.ts',
		'export const userSchema = { parse: (value: unknown) => value }\nexport type User = string',
	],
	['schemas/User.ts', 'export const User = { parse: (value: unknown) => value }\nexport type User = string'],
	['constants/MAX_ATTEMPTS.ts', 'export const MAX_ATTEMPTS = 3'],
	['constants/maxAttempts.ts', 'export const MAX_ATTEMPTS = 3'],
	['constants/limits.ts', 'export const LIMITS = { name: 40, users: 10 } as const'],
	['state/Store.ts', 'export class Store {}'],
	['utils/sum.ts', 'const sum = (a: number, b: number) => a + b'],
	['utils/sum.ts', 'export default function sum() {}'],
	['components/__tests__/UserCard.test.tsx', 'export const a = 1\nexport const b = 2'],
])('accepts %s: %s', (file, code) => {
	expect(check({ [`${USER}/${file}`]: code })).toEqual(['passed'])
})

it("accepts a folder's index.ts that builds or hands on the value of its own folder", () => {
	const parts = {
		[`${USER}/components/MyList/List.tsx`]: 'export function List() {}',
		[`${USER}/components/MyList/Item.tsx`]: 'export function Item() {}',
	}
	const composed =
		"import { Item } from './Item.tsx'\nimport { List } from './List.tsx'\nexport const MyList = Object.assign(List, { Item })"
	expect(check({ ...parts, [`${USER}/components/MyList/index.ts`]: composed })).toEqual(['passed'])
	expect(check({ ...parts, [`${USER}/components/List/index.ts`]: "export { List } from './List.tsx'" })).toEqual([
		'passed',
	])
})

it('leaves out the lists of a domain, its types, the entry of a Worker and declarations', () => {
	const files = {
		[`${USER}/index.ts`]: 'export type User = { id: string }',
		[`${USER}/actions/index.ts`]: "export { a } from './a.ts'\nexport { b } from './b.ts'",
		[`${USER}/routes/index.ts`]: 'export const userRoutes = 1\nexport const other = 2',
		'src/server.ts': 'export default {}\nexport class Counter {}',
		'src/env.d.ts': 'export declare const a: string\nexport declare function b(): void',
	}
	expect(check(files, BACKEND)).toEqual(['passed'])
	expect(
		check({ [`${USER}/features/index.ts`]: "export { A } from './A/index.ts'\nexport { B } from './B/index.ts'" }),
	).toEqual(['passed'])
})

it.each([
	[
		'components/UserCard.tsx',
		'export function UserCard() {}\nexport function UserAvatar() {}',
		['more-than-one-export:2'],
	],
	['utils/a.ts', 'export const a = 1, b = 2', ['more-than-one-export:1']],
	['utils/a.ts', 'const parts = { a: 1, b: 2 }\nexport const { a, b } = parts', ['more-than-one-export:2']],
	['utils/a.ts', 'export const a = 1\nconst inner = 2\nexport { inner as other }', ['more-than-one-export:3']],
	['state/Store.ts', 'export class Store {}\nexport function createStore() {}', ['more-than-one-export:2']],
	['utils/format.ts', 'export const formatDate = (at: Date) => at', ['export-name:1']],
	[
		'utils/format.ts',
		'export const formatDate = (at: Date) => at\nexport const formatTime = (at: Date) => at',
		['export-name:1', 'more-than-one-export:2'],
	],
	['components/MyList/index.ts', 'export const List = () => 1', ['export-name:1']],
	[
		'utils/notReachable.ts',
		"export { notReachable } from '../../../lib/notReachable.ts'",
		['export-from-elsewhere:1'],
	],
	['utils/x.ts', "import { x } from '../../../lib/x.ts'\nexport { x }", ['export-from-elsewhere:2']],
	['utils/utils.ts', "export * as utils from '../../../lib/x.ts'", ['export-from-elsewhere:1']],
	['utils/notReachable.ts', "export * from '../../../lib/notReachable.ts'", ['export-all:1']],
	[
		'components/List/index.ts',
		"export * from './List.tsx'\nexport * from './Item.tsx'",
		['export-all:1', 'export-all:2'],
	],
	['components/MyList/index.ts', "export { MyList } from '../Other/MyList.tsx'", ['export-from-elsewhere:1']],
	[
		'components/List/index.ts',
		"export { List } from './List.tsx'\nexport { Item } from './Item.tsx'",
		['more-than-one-export:2'],
	],
])('refuses %s: %s', (file, code, expected) => {
	expect(check({ [`${USER}/${file}`]: code })).toEqual(
		expected.map(found => {
			const [rule, line] = found.split(':')
			return `structure/${rule} ${USER}/${file}:${line}`
		}),
	)
})

it('says which value to move and how to keep it', () => {
	const result = structure(
		createProject(FRONTEND, {
			[`${USER}/index.ts`]: '',
			[`${USER}/components/UserCard.tsx`]: 'export function UserCard() {}\nexport function UserAvatar() {}',
		}),
	)
	expect(result.status === 'failed' && result.findings[0]).toMatchObject({
		message: 'UserAvatar is exported besides UserCard.',
		fix: expect.stringContaining('UserCard.Item = Item'),
	})
})

it('checks files outside domains too', () => {
	expect(check({ 'src/testing/server.ts': 'export const API_URL = "x"\nexport const server = 1' })).toEqual([
		'structure/more-than-one-export src/testing/server.ts:1',
	])
})
