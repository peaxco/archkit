import { expect, it } from 'vitest'

import { BACKEND, summary } from '../../../testing/createProject.ts'
import { createTypedProject } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

const WITH_RETRY =
	'const withRetry = <Input extends unknown[], Out>(work: (...input: Input) => Out) => (...input: Input): Out => work(...input)'

/** What other files of the project hold. The folder of the domain is written with a capital, as in orderItem. */
const FILES = {
	'src/domains/orderItem/models/findItem.ts': 'export const findItem = (db: Db, id: string) => id',
	'src/domains/orderItem/actions/getItem.ts': 'export const getItem = (actor: Actor, id: string) => id',
	'src/domains/orderItem/utils/price.ts': 'export const price = (cents: number) => cents / 100',
	'src/domains/orderItem/schemas/itemSchema.ts': 'export const itemSchema = { parse: (value: unknown) => value }',
	'src/domains/orderItem/constants/limit.ts': 'export const LIMIT = 10',
	'src/domains/session/actions/index.ts': 'export const endSessions = (actor: Actor) => actor',
	'src/db/connect.ts': 'export const connect = (url: string) => url',
}

const check = (file: string, code: string) =>
	summary(layers(createTypedProject(BACKEND, { ...FILES, [`src/domains/orderItem/actions/${file}.ts`]: code })))

it.each([
	'export async function go(input: string) {}',
	'export const go = async ({ id }: { id: string }) => id',
	'export const go = () => 1',
	'export const go = (actor: string) => actor',
	'export const go = (actor: any) => actor',
	'export const go = (actor?: Actor) => actor',
	'export const go: any = (actor: Actor) => actor',
	`export const go = withRetry(async (services: Services) => 1); ${WITH_RETRY}`,
	'export const go = { now: (id: string) => id }',
	'export const go = { later: { now: (id: string) => id } }',
	'type Node = { readonly next: Node | null; readonly run: () => void }; export const go: Node = { next: null, run: () => {} }',
	'type Deep<T> = { readonly value: T; readonly next: Deep<T[]> | null }; export const go: Deep<string> = { value: "a", next: null }',
	'export const go = /a/u',
	'export const go = Math.random() > 0.5 ? (id: string) => id : null',
	'export class go {}',
	'export { go }; const go = async (id: string) => id',
	'export { hidden as go }; async function hidden(id: string) {}',
	'const parts = { go: (id: string) => id }; export const { go } = parts',
	'const { ...go } = { run: (id: string) => id }; export { go }',
	"export { findItem } from '../models/findItem.ts'",
	"import { findItem } from '../models/findItem.ts'; export { findItem as go }",
	"import * as go from '../models/findItem.ts'; export { go }",
	"export { findItem } from '#src/domains/orderItem/models/findItem.ts'",
	"export { connect } from '#src/db/connect.ts'",
])('refuses without an actor: %s', code => {
	for (const file of ['go', 'index']) {
		expect(check(file, code)).toEqual([`layers/action-without-actor src/domains/orderItem/actions/${file}.ts:1`])
	}
})

it.each([
	'export { go }; const go = async (actor: Actor) => actor',
	'export const go = (who: Actor, id: string) => id',
	"export const go = (actor: Extract<Actor, { kind: 'system' }>) => actor.job",
	`export const go = withRetry(async (actor: Actor) => actor); ${WITH_RETRY}`,
	'export const go = { now: (actor: Actor) => actor, limit: 10 }',
	'export const LIMIT = 10',
	'type Tree = { readonly parent: Tree | null }; export const TREE: Tree = { parent: null }',
	"export const REASONS = ['abuse', 'userRequest'] as const",
	'export type Input = string',
	"export { getItem } from './getItem.ts'",
	"export { LIMIT } from '../constants/limit.ts'",
	"export { price } from '../utils/price.ts'",
	"export { itemSchema } from '#src/domains/orderItem/schemas/itemSchema.ts'",
	"export { endSessions } from '#src/domains/session/actions/index.ts'",
])('accepts in actions: %s', code => {
	expect(check('go', code)).toEqual(['passed'])
})

it('names the line of each export', () => {
	const code = 'export const LIMIT = 10\n\nexport const a = () => 1\nconst b = () => 2\nexport { b }'
	expect(check('go', code)).toEqual([
		'layers/action-without-actor src/domains/orderItem/actions/go.ts:3',
		'layers/action-without-actor src/domains/orderItem/actions/go.ts:5',
	])
})

it('follows an Actor that is declared somewhere else', () => {
	const files = {
		'src/types/actor.ts': "export type { Actor } from './identity.ts'",
		'src/types/identity.ts': "export type Actor = { readonly kind: 'user' }",
		'src/domains/user/actions/a.ts': "export const a = (actor: { readonly kind: 'user' }) => actor",
		'src/domains/user/actions/b.ts': 'export const b = (id: string) => id',
	}
	expect(summary(layers(createTypedProject(BACKEND, files)))).toEqual([
		'layers/action-without-actor src/domains/user/actions/b.ts:1',
	])
})

it('refuses every action when nothing says what an Actor is', () => {
	const files = {
		'src/types/actor.ts': '',
		'src/domains/user/actions/a.ts': 'export const a = (actor: object) => actor',
	}
	expect(summary(layers(createTypedProject(BACKEND, files)))).toEqual([
		'layers/action-without-actor src/domains/user/actions/a.ts:1',
	])
})
