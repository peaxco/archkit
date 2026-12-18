import { expect, it } from 'vitest'

import { BACKEND, FRONTEND, summary } from '../../../testing/createProject.ts'
import { createTypedProject } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

const USER = 'src/domains/user'
const check = (files: Record<string, string>, config: object = BACKEND) =>
	summary(layers(createTypedProject(config, files)))

const API_KEY = {
	'src/lib/apiKey/index.ts': "export { matchKey } from './matchKey.ts'",
	'src/lib/apiKey/matchKey.ts': "import { hashKey } from './hashKey.ts'\nexport const matchKey = hashKey",
	'src/lib/apiKey/hashKey.ts': 'export const hashKey = 1\nexport type Key = string',
}

it('lets others in through the index.ts, and the folder and its tests use its files', () => {
	const files = {
		...API_KEY,
		'src/app/a.ts': "import { matchKey } from '@/lib/apiKey/index.ts'\nexport const a = matchKey",
		'src/lib/apiKey/__tests__/hashKey.test.ts': "import { hashKey } from '../hashKey.ts'\nhashKey.toFixed()",
	}
	expect(check(files)).toEqual(['passed'])
})

it('keeps everybody else out of the inside, also for a type, a test and a dynamic import', () => {
	const inside = "'@/lib/apiKey/hashKey.ts'"
	const files = {
		...API_KEY,
		'src/app/a.ts': `import type { Key } from ${inside}\nexport const a = (key: Key) => [key, import(${inside})]`,
		'src/app/__tests__/a.test.ts': `import { hashKey } from ${inside}\nhashKey.toFixed()`,
		'src/lib/__tests__/b.test.ts': "import { hashKey } from '../apiKey/hashKey.ts'\nhashKey.toFixed()",
	}
	expect(check(files)).toEqual([
		'layers/folder-internals src/app/__tests__/a.test.ts:1',
		'layers/folder-internals src/app/a.ts:1',
		'layers/folder-internals src/app/a.ts:2',
		'layers/folder-internals src/lib/__tests__/b.test.ts:1',
	])
})

it('counts in a domain for every folder except its public lists', () => {
	const files = {
		[`${USER}/index.ts`]: "import type { userLabel } from './utils/index.ts'\nexport type User = typeof userLabel",
		[`${USER}/utils/index.ts`]: "export { userLabel } from './userLabel.ts'",
		[`${USER}/utils/userLabel.ts`]: 'export const userLabel = 1',
		[`${USER}/actions/index.ts`]: "export { getUser } from './getUser.ts'",
		[`${USER}/actions/getUser.ts`]:
			"import { userLabel } from '../utils/userLabel.ts'\nexport const getUser = userLabel",
		[`${USER}/routes/getUserRoute/index.ts`]:
			"import { getUser } from '../../actions/getUser.ts'\nexport const a = getUser",
	}
	expect(check(files)).toEqual([`layers/folder-internals ${USER}/actions/getUser.ts:1`])
})

it('asks for the outermost index.ts, and lets a folder use the folders inside it through theirs', () => {
	const files = {
		[`${USER}/components/index.ts`]: "export { Card } from './Card.tsx'",
		[`${USER}/components/Card.tsx`]: "import { Item } from './List/Item.tsx'\nexport const Card = Item",
		[`${USER}/components/List/index.ts`]: "export { List } from './List.tsx'",
		[`${USER}/components/List/List.tsx`]: "import { Item } from './Item.tsx'\nexport const List = Item",
		[`${USER}/components/List/Item.tsx`]: 'export const Item = 1',
		[`${USER}/features/Home/index.ts`]:
			"import { List } from '../../components/List/index.ts'\nexport const Home = List",
	}
	expect(check(files, FRONTEND)).toEqual([
		`layers/folder-internals ${USER}/components/Card.tsx:1`,
		`layers/folder-internals ${USER}/features/Home/index.ts:1`,
	])
})

it('treats constants.ts as the constants of the domain', () => {
	const files = {
		[`${USER}/constants.ts`]: "import { getUser } from './actions/getUser.ts'\nexport const a = getUser",
		[`${USER}/actions/getUser.ts`]: 'export const getUser = 1',
		[`${USER}/models/b.ts`]: "import { a } from '../constants.ts'\nexport const b = a",
	}
	expect(check(files)).toEqual([`layers/direction ${USER}/constants.ts:1`])
})

it('shares the schemas that a domain lists, with every folder that may use schemas', () => {
	const shared = "import { userSchema } from '@/domains/user/schemas/index.ts'\nexport const a = userSchema"
	const files = {
		[`${USER}/schemas/index.ts`]: 'export const userSchema = 1',
		[`${USER}/utils/index.ts`]: 'export const userSchema = 1',
		'src/domains/billing/schemas/billSchema.ts': shared,
		'src/domains/billing/routes/getBill/index.ts': shared,
		'src/domains/billing/constants.ts': shared,
		'src/domains/billing/schemas/other.ts': shared.replace('schemas/index', 'utils/index'),
	}
	expect(check(files)).toEqual([
		'layers/cross-domain-code src/domains/billing/constants.ts:1',
		'layers/cross-domain-code src/domains/billing/schemas/other.ts:1',
	])
})

it('lets a domain use its own schemas directly, so that index.ts lists only what other domains may use', () => {
	const files = {
		'src/domains/user/schemas/index.ts': "export { idSchema } from './idSchema.ts'",
		'src/domains/user/schemas/idSchema.ts': 'export const idSchema = 1',
		'src/domains/user/schemas/nameSchema.ts': 'export const nameSchema = 1',
		'src/domains/user/actions/rename.ts':
			"import { nameSchema } from '../schemas/nameSchema.ts'\nexport const rename = nameSchema",
	}
	expect(check(files)).toEqual(['passed'])
})

it('lets the nearest tests into a folder that may have none of its own', () => {
	const test = "import { Header } from '@/domains/user/components/Card/Header.tsx'\nHeader()"
	const files = {
		[`${USER}/components/Card/index.tsx`]: "export { Card } from './Card.tsx'",
		[`${USER}/components/Card/Card.tsx`]: "import { Header } from './Header.tsx'\nexport const Card = Header",
		[`${USER}/components/Card/Header.tsx`]: 'export const Header = () => null',
		[`${USER}/components/__tests__/Header.test.tsx`]: test,
		[`${USER}/__tests__/user.test.tsx`]: test,
		[`${USER}/utils/__tests__/a.test.tsx`]: test,
	}
	expect(check(files, FRONTEND)).toEqual([
		`layers/folder-internals ${USER}/__tests__/user.test.tsx:1`,
		`layers/folder-internals ${USER}/utils/__tests__/a.test.tsx:1`,
	])
})

it('lets everybody past an index.ts that a generator writes', () => {
	const files = {
		'src/generated/index.ts': 'export const a = 1',
		'src/generated/b.ts': 'export const b = 1',
		'src/app/a.ts': "import { b } from '@/generated/b.ts'\nexport const a = b",
	}
	expect(check(files)).toEqual(['passed'])
})
