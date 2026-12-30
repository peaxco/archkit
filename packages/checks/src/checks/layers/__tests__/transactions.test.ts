import { expect, it } from 'vitest'

import { BACKEND, summary, WAKU } from '../../../testing/createProject.ts'
import { createTypedProject } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

const ACTION = 'src/domains/user/actions/run.ts'
const OLD = `layers/outside-its-transaction ${ACTION}:6`
const REQUEST = `layers/request-in-transaction ${ACTION}:6`

/** A client in a file of its own: send() asks another service, and label() only builds a text. */
const MAILER = {
	'src/lib/mailer/index.ts': `export { createMailer, decide, label, send, sendTwice } from './mailer.ts'\nexport type { Mailer } from './mailer.ts'`,
	'src/lib/mailer/mailer.ts': `
		export type Mailer = { send(to: string): Promise<void> }
		export const send = async (to: string): Promise<void> => { await fetch(to) }
		export const createMailer = (): Mailer => ({ send })
		export const sendTwice = async (to: string): Promise<void> => { await send(to); await send(to) }
		export const decide = async (db: Db): Promise<void> => { save(db) }
		export const label = (to: string): string => to
	`,
}

/** The code is line 6, inside the transaction that opened starts. */
const action = (
	code: string,
	opened = 'services.db.transaction(async tx => {',
) => `import { decide, label, send, sendTwice } from '@/lib/mailer/index.ts'
import type { Mailer } from '@/lib/mailer/index.ts'
type All = Services & { readonly records: Db; readonly mailer: Mailer; readonly log: { info(line: string): void }; readonly spare?: Db }
declare const act: (all: { readonly db: Db }) => Promise<void>, find: (db: Db) => Promise<void>, info: (all: { readonly log: object }) => Promise<void>, later: (() => Promise<void>)[]
export async function run(services: All) { const { db: main, db } = services; const again = services.db; await ${opened}
${code}
}) }`

/** Outside src/lib, a fetch is a mistake of its own. */
const withoutOthers = (lines: readonly string[]) => {
	const left = lines.filter(line => !/^layers\/(?:only-tests|request-outside-lib)/.test(line))
	return left.length === 0 ? ['passed'] : left
}

const check = (code: string, opened?: string, config: object = BACKEND) =>
	withoutOthers(summary(layers(createTypedProject(config, { ...MAILER, [ACTION]: action(code, opened) }))))

it.each([
	`await find(services.db)`,
	`await find(services['db'])`,
	`await find(main)`,
	`await find(db)`,
	`await find(again)`,
	`const other = services.db; await find(other)`,
	`await act(services)`,
	`await act({ ...services })`,
	`await act({ db: tx, ...services })`,
	`await act({ db })`,
	`await act({ db: services.db })`,
	`const copy = services; await act(copy)`,
	`const { db: old } = services; await find(old)`,
	`const { log, ...rest } = services; await act(rest)`,
	`await Promise.all([1].map(() => find(services.db)))`,
	`await tx.transaction(async deeper => { await find(deeper); await find(services.db) })`,
	`await find(services.db!)`,
	`await find(services.db as Db)`,
	`const inside = { db: tx }; await act({ ...inside, ...services })`,
	`await services.records.transaction(async other => { await find(other); await find(services.records) })`,
	`return { find: await find(services.db) }`,
])('reports the old connection in %s', code => {
	expect(check(code)).toEqual([OLD])
})

it.each([
	`await find(tx)`,
	`const other = tx; await find(other)`,
	`await act({ ...services, db: tx })`,
	`const inside = { ...services, db: tx }; await act(inside); await find(inside.db)`,
	`await act({ db: tx })`,
	`services.log.info(label('a'))`,
	`const { log } = services; log.info('a')`,
	`await find(services.records)`,
	`await tx.transaction(async deeper => { await find(deeper); await find(tx) })`,
	`await [tx].map((db: Db) => find(db))[0]`,
	`await info(services)`,
	`const inside = { db: tx }; await act({ ...services, ...inside })`,
	`await act({ ...services, 'db': tx })`,
	`const own: Db = own; await find(own)`,
	`return () => find(services.db)`,
	`later.push(() => act(services))`,
])('accepts %s', code => {
	expect(check(code)).toEqual(['passed'])
})

it('leaves to Biome what Biome finds: db by its name, inside db.transaction()', () => {
	const opened = 'db.transaction(async tx => {'
	expect(check('await find(db)', opened)).toEqual(['passed'])
	expect(check('await act({ db })', opened)).toEqual(['passed'])
	expect(check('await find(services.db)', opened)).toEqual([OLD])
	expect(check('await find(main)', opened)).toEqual([OLD])
	expect(check('await find(db!)', 'db!.transaction(async tx => {')).toEqual([OLD])
	expect(check('await find(db)', '(db as Db).transaction(async tx => {')).toEqual([OLD])
})

it.each([
	['what drizzle() returns', 'Db & { readonly $client: object }'],
	['one of two connections', 'Db | (Db & { readonly name: string })'],
	['a connection that can be missing', 'Db | undefined'],
])('knows %s', (_name, type) => {
	const code = `
		declare const find: (db: Db) => Promise<void>
		export const run = (services: { readonly db: ${type} }) => services.db!.transaction(async () => {
			await find(services.db!)
		})
	`
	const found = summary(layers(createTypedProject(BACKEND, { [ACTION]: code })))
	expect(found).toEqual([`layers/outside-its-transaction ${ACTION}:4`])
})

it('knows the connection of a class', () => {
	const code = `
		export class Users {
			constructor(readonly db: Db) {}
			run() { return this.db.transaction(async () => {
				save(this.db)
			}) }
		}
	`
	const found = summary(layers(createTypedProject(BACKEND, { [ACTION]: code })))
	expect(found).toEqual([`layers/outside-its-transaction ${ACTION}:5`])
})

it('knows which connection was opened under another name', () => {
	expect(check('await find(services.db)', 'main.transaction(async function (tx) {')).toEqual([OLD])
	expect(check('await find(services.db)', 'services.records.transaction(async tx => {')).toEqual(['passed'])
})

it.each([
	`await fetch('/a')`,
	`await globalThis.fetch('/a')`,
	`await send('a')`,
	`void send('a')`,
	`await services.mailer.send('a')`,
	`const notify = async () => { await fetch('/a') }; await notify()`,
	`const notify = (): void => { void fetch('/a') }; notify()`,
	`await Promise.all(['a'].map(send))`,
	`await Promise.all(['a'].map(to => send(to)))`,
	`await sendTwice('a')`,
	`const own = []; own.push(() => send('a')); later.push(await send('a').then(() => find))`,
	`return { sent: await send('a') }`,
])('reports the call to another service in %s', code => {
	expect(check(code)).toEqual([REQUEST])
})

it.each([
	`await decide(tx)`,
	`return () => send('a')`,
	`return { notify: () => send('a') }`,
	`later.push(() => send('a'))`,
	`later.push(send)`,
])('accepts %s, which sends nothing before the commit', code => {
	expect(check(code)).toEqual(['passed'])
})

it('accepts a call to another service before and after the transaction, and a function beside it', () => {
	const code = `
		declare const find: (db: Db) => Promise<void>
		const decide = async (tx: Db) => { await find(tx) }
		export async function run(services: Services) {
			await fetch('/before')
			await services.db.transaction(async tx => { await decide(tx) })
			await find(services.db)
			await fetch('/after')
		}
	`
	expect(withoutOthers(summary(layers(createTypedProject(BACKEND, { [ACTION]: code }))))).toEqual(['passed'])
})

it("counts a domain's upstream/ as another service in a Waku app", () => {
	const files = {
		'src/domains/user/upstream/loadUser.ts': `export const loadUser = async (id: string) => ({ id })`,
		[ACTION]: `
			import { loadUser } from '../upstream/loadUser.ts'
			export const run = (services: Services) => services.db.transaction(async () => { await loadUser('1') })
		`,
	}
	expect(summary(layers(createTypedProject(WAKU, files)))).toEqual([`layers/request-in-transaction ${ACTION}:3`])
})

it('leaves the helpers of tests alone', () => {
	const code = `export const run = (services: Services) => services.db.transaction(async () => save(services.db))`
	expect(summary(layers(createTypedProject(BACKEND, { 'src/testing/run.ts': code })))).toEqual(['passed'])
})
