import { expect, it } from 'vitest'

import { BACKEND, FRONTEND, summary } from '../../../testing/createProject.ts'
import { createTypedProject } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

const check = (config: object, file: string, code: string) =>
	summary(layers(createTypedProject(config, { [file]: code })))

it('accepts an index.ts with types only', () => {
	const code = `import type { z } from 'zod'\ntype Id = string\nexport type User = { id: Id }\nexport interface A {}`
	expect(check(BACKEND, 'src/domains/user/index.ts', code)).toEqual(['passed'])
})

it.each([
	`export const a = 1`,
	`export type { User } from './schemas/user.ts'`,
	`export * from './actions/index.ts'`,
	`import { z } from 'zod'`,
])('rejects %s in index.ts', code => {
	expect(check(BACKEND, 'src/domains/user/index.ts', code)).toEqual([
		'layers/index-is-types-only src/domains/user/index.ts:1',
	])
})

it('rejects types exported next to public code', () => {
	const code = `export type Input = string\nexport const a = 1`
	expect(check(FRONTEND, 'src/domains/user/features/index.ts', code)).toEqual([
		'layers/public-type-outside-index src/domains/user/features/index.ts:1',
	])
})

it.each([
	`export const a = process.env.FOO`,
	`export const a = process['env'].FOO`,
	`const { env } = process`,
	`import { env } from 'node:process'; export const a = env['A']`,
	`import p from 'process'; export const a = p.env['A']`,
	`import * as p from 'node:process'; export const a = p.env['A']`,
	`export const a = globalThis.process.env['FOO']`,
	`export const a = import.meta.env.VITE_FOO`,
	`import { env } from 'cloudflare:workers'`,
])('rejects %s outside src/env.ts', code => {
	expect(check(BACKEND, 'src/lib/a.ts', code)).toEqual(['layers/environment src/lib/a.ts:1'])
	expect(check(BACKEND, 'src/env.ts', code)).toEqual(['passed'])
})

it('opens transactions only in actions', () => {
	const code = `export const run = (db: Db) => db.transaction(tx => save(tx))`
	expect(check(BACKEND, 'src/domains/user/actions/run.ts', code)).toEqual(['passed'])
	for (const file of ['src/domains/user/models/run.ts', 'src/lib/tx/run.ts', 'src/app/run.ts', 'src/db/run.ts']) {
		expect(check(BACKEND, file, code)).toEqual([`layers/transaction-outside-actions ${file}:1`])
	}
	expect(check(BACKEND, 'src/testing/run.ts', code)).toEqual(['passed'])
})

it('rejects a try in a route, and not in its test or outside the routes', () => {
	const code =
		'export const load = async (read: () => Promise<number>) => {\n\ttry {\n\t\treturn await read()\n\t} catch {\n\t\treturn 0\n\t}\n}'
	expect(check(BACKEND, 'src/domains/user/routes/getUserRoute/load.ts', code)).toContain(
		'layers/route-try-catch src/domains/user/routes/getUserRoute/load.ts:2',
	)
	expect(check(BACKEND, 'src/domains/user/routes/getUserRoute/__tests__/load.test.ts', code)).not.toContainEqual(
		expect.stringContaining('route-try-catch'),
	)
	expect(check(BACKEND, 'src/domains/user/utils/load.ts', code)).not.toContainEqual(
		expect.stringContaining('route-try-catch'),
	)
})
