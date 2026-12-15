import { expect, it } from 'vitest'

import { BACKEND, summary } from '../../../testing/createProject.ts'
import { createTypedProject } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

const check = (config: object, file: string, code: string) =>
	summary(layers(createTypedProject(config, { [file]: code })))

it.each([
	`services.db.execute(text)`,
	`db.query.userTable.findMany()`,
	`tx.insert(table)`,
	`c.get('services').db.select()`,
	`connect(text).execute(text)`,
	`(({ execute }: Db) => execute(text))(services.db)`,
	`((connection: Services['db']) => connection.execute(text))(services.db)`,
	`((deps: { readonly connection: Db }) => deps.connection.execute(text))({ connection: services.db })`,
	`(({ connection }: { readonly connection: Db }) => connection.execute(text))({ connection: services.db })`,
	`services['db']['delete'](table)`,
	`((other: Db) => other.execute(text))(services.db)`,
	`(({ db: other }: Services) => other.update(table))(services)`,
	`(() => { const other = services.db; return other.execute(text) })()`,
	`raw.unsafe(text)`,
	`(({ unsafe }: typeof raw) => unsafe(text))(raw)`,
	'raw`select 1`',
	'(raw)`select 1`',
	'(await Promise.resolve(raw))`select 1`',
])('keeps the query %s in models', code => {
	const source = `declare const connect: (url: string) => Db; export const run = async (actor: Actor) => ${code}`
	for (const file of [
		'src/domains/user/actions/run.ts',
		'src/domains/user/utils/run.ts',
		'src/app/run.ts',
		'src/db/run.ts',
	]) {
		expect(check(BACKEND, file, source)).toEqual([`layers/query-outside-models ${file}:1`])
	}
	for (const file of ['src/domains/user/models/run.ts', 'src/testing/run.ts']) {
		expect(check(BACKEND, file, source)).toEqual(['passed'])
	}
})

it('knows the connection of a transaction under any name', () => {
	const code = `export const run = (actor: Actor, db: Db) => db.transaction(async other => { await other.execute(text) })`
	expect(check(BACKEND, 'src/domains/user/actions/run.ts', code)).toEqual([
		'layers/query-outside-models src/domains/user/actions/run.ts:1',
	])
})

it.each([`cache.delete(key)`, `new Map().delete(key)`, `save(db)`, `postgres(text).end()`])(
	'accepts %s, which queries nothing',
	code => {
		expect(check(BACKEND, 'src/lib/a.ts', `export const run = () => ${code}`)).toEqual(['passed'])
	},
)

it('opens a transaction of the driver only in actions', () => {
	const code = `export const run = (actor: Actor) => raw.begin(sql => save(sql))`
	expect(check(BACKEND, 'src/lib/a.ts', code)).toEqual(['layers/transaction-outside-actions src/lib/a.ts:1'])
})
