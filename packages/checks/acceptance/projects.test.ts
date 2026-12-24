import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, expect, it } from 'vitest'

import {
	AUTHOR,
	addDomain,
	addLibrary,
	commit,
	exampleProject,
	failures,
	generate,
	removeGenerated,
	run,
} from './support/generate.ts'
import type { DomainKind } from './support/generate.ts'

afterEach(removeGenerated)

it.each<[string, DomainKind]>([
	['--backend --database', 'backend-database'],
	['--backend --runtime cloudflare --database', 'backend-database'],
	['--backend --runtime vercel', 'backend'],
	['--backend --runtime vercel --database', 'backend-database'],
	['--frontend', 'frontend'],
])('init %s with one domain passes everything', (flags, domain) => {
	const root = generate(flags)
	addDomain(root, domain)
	commit(root, 'feat(order): add order items')
	expect(failures(root, 'full')).toEqual([])
})

it.each<[string, readonly (readonly [string, DomainKind])[]]>([
	[
		'--monorepo --backend --frontend --database',
		[
			['apps/api', 'backend-database'],
			['apps/web', 'frontend'],
		],
	],
	['--monorepo --backend --runtime vercel', [['apps/api', 'backend']]],
])('init %s with a domain in each app passes everything', (flags, apps) => {
	const root = generate(flags)
	for (const [app, domain] of apps) {
		addDomain(path.join(root, app), domain)
	}
	commit(root, 'feat(order): add order items')
	expect(failures(root, 'full')).toEqual([])
})

it('a new library passes everything', () => {
	expect(failures(generate('--library --runs-in browser'), 'full')).toEqual([])
})

it('a new library in a monorepo passes everything', () => {
	const root = generate('--monorepo --backend')
	addLibrary(root, 'pricing')
	commit(root, 'feat(pricing): start a library')
	expect(failures(root, 'full')).toEqual([])
})

it.each(['backend', 'frontend', 'library'] as const)('the %s example passes everything', kind => {
	expect(failures(exampleProject(kind), 'full')).toEqual([])
})

it('notices that a column was renamed without a migration', () => {
	const root = exampleProject('backend')
	const table = path.join(root, 'src/domains/user/models/userTable.ts')
	writeFileSync(
		table,
		readFileSync(table, 'utf8').replace('disabledReason: text(', "disabledReason: text('reason_off',"),
	)
	expect(failures(root, 'full')).toContain('generated/generator-failed archkit.json')
})

it("brings a project that drifted from archkit's configs back with sync", () => {
	const root = generate('--monorepo --backend --frontend')
	const biome = path.join(root, 'biome.json')
	writeFileSync(biome, readFileSync(biome, 'utf8').replace('"noEnum": "error"', '"noEnum": "off"'))
	writeFileSync(path.join(root, 'commitlint.config.mjs'), 'export default {}\n')
	const tsconfig = path.join(root, 'apps/api/tsconfig.json')
	writeFileSync(tsconfig, readFileSync(tsconfig, 'utf8').replace('"strict": true', '"strict": false'))
	expect(failures(root, 'fast')).toEqual(
		expect.arrayContaining(['setup/biome biome.json', 'setup/copy-differs commitlint.config.mjs']),
	)
	run(root, 'yarn', ['archkit', 'sync'])
	expect(failures(root, 'fast')).toEqual([])
})

/** Only the library has moved to archkit: the root's own gates and the other packages are as the team made them. */
function movingMonorepo() {
	const root = generate('--monorepo --backend')
	const library = addLibrary(root, 'pricing')
	const others = ['apps/api', 'packages/contracts']
	for (const folder of others) {
		rmSync(path.join(root, folder, 'archkit.json'))
	}
	const unchecked = others.map(folder => ({ path: folder, reason: 'It moves to archkit later' }))
	writeFileSync(path.join(root, 'archkit.json'), `${JSON.stringify({ kind: 'monorepo', unchecked })}\n`)
	writeFileSync(path.join(root, 'commitlint.config.mjs'), 'export default {}\n')
	run(root, 'git', ['add', '-A'])
	run(root, 'git', [...AUTHOR, 'commit', '--no-verify', '-qm', 'chore(pricing): move to archkit'])
	run(root, 'git', ['branch', '-f', 'main', 'HEAD'])
	return { root, library }
}

it('keeps one library of a monorepo current, and wants its changed code to be run by a test', () => {
	const { root, library } = movingMonorepo()
	expect(failures(library, 'full')).toEqual([])

	const tsconfig = path.join(library, 'tsconfig.json')
	writeFileSync(
		tsconfig,
		readFileSync(tsconfig, 'utf8').replace('"noImplicitReturns": true', '"noImplicitReturns": false'),
	)
	expect(failures(library, 'fast')).toEqual(['setup/typescript tsconfig.json'])
	run(library, 'yarn', ['run', '-T', 'archkit', 'sync'])
	expect(failures(library, 'fast')).toEqual([])
	run(root, 'git', ['diff', '--exit-code'])

	const manifest = path.join(library, 'package.json')
	writeFileSync(
		manifest,
		readFileSync(manifest, 'utf8').replace('"private"', '"description": "Prices",\n\t"private"'),
	)
	expect(failures(library, 'full')).toEqual([])

	writeFileSync(path.join(library, 'src/clamp.ts'), CLAMP_WITH_LIMITS)
	expect(failures(library, 'full')).toEqual(['mutation/never-run .'])
	// Also beside a change that the tests do run.
	writeFileSync(path.join(library, 'src/clamp.ts'), CLAMP_WITH_LIMITS.replace(SHORT_CLAMP, LONG_CLAMP))
	expect(failures(library, 'full')).toEqual(['mutation/never-run .'])
	const test = path.join(library, 'src/__tests__/clamp.test.ts')
	writeFileSync(test, `${readFileSync(test, 'utf8')}${LIMITS_TEST}`)
	expect(failures(library, 'full')).toEqual([])
})

/** The tests load this file, so fallow finds no gap. But none of them gives a wrong range. */
const CLAMP_WITH_LIMITS = `/** A value kept in a range, also when the range is given the wrong way round. */
export function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), max)
}

clamp.between = (value: number, one: number, other: number): number =>
	one > other ? clamp(value, other, one) : clamp(value, one, other)
`

const SHORT_CLAMP = 'return Math.min(Math.max(value, min), max)'
const LONG_CLAMP = `if (value < min) {
		return min
	}
	return value > max ? max : value`

const LIMITS_TEST = `
it.each([
	[0, 10],
	[10, 0],
])('keeps a value between %i and %i, in either order', (one, other) => {
	expect(clamp.between(-1, one, other)).toBe(0)
	expect(clamp.between(11, one, other)).toBe(10)
})
`

it('wants a test for each permission check, and notices it', () => {
	const root = exampleProject('backend')
	// Only the new action is measured, not the whole example again.
	run(root, 'git', ['branch', '-f', 'main', 'HEAD'])
	const actions = path.join(root, 'src/domains/user/actions')
	const routes = path.join(root, 'src/domains/user/routes')
	const add = (file: string, lines: readonly string[]) => {
		mkdirSync(path.dirname(file), { recursive: true })
		writeFileSync(file, `${lines.join('\n')}\n`)
	}
	add(path.join(actions, 'confirmEmail.ts'), CONFIRM_EMAIL)
	add(path.join(routes, 'confirmEmailRoute/index.ts'), CONFIRM_EMAIL_ROUTE)
	add(path.join(routes, 'confirmEmailRoute/__tests__/confirmEmailRoute.test.ts'), CONFIRM_EMAIL_ROUTE_TEST)
	const list = path.join(routes, 'index.ts')
	writeFileSync(
		list,
		readFileSync(list, 'utf8')
			.replace(
				'import { disable',
				"import { confirmEmailRoute } from './confirmEmailRoute/index.ts'\nimport { disable",
			)
			.replace(
				".route('/', disableUserRoute)",
				".route('/', disableUserRoute)\n	.route('/', confirmEmailRoute)",
			),
	)
	const test = path.join(actions, '__tests__/confirmEmail.test.ts')
	add(test, CONFIRM_EMAIL_TEST)
	expect(failures(root, 'full')).toEqual(['mutation/untested-refusal src/domains/user/actions/confirmEmail.ts'])
	add(test, [...CONFIRM_EMAIL_TEST, ...REFUSED_TEST])
	expect(failures(root, 'full')).toEqual([])
})

const CONFIRM_EMAIL = [
	"import { commonError } from '@/lib/errors/index.ts'",
	"import type { Caller } from '@/types/caller.ts'",
	"import type { Services } from '@/types/services.ts'",
	'',
	"import { userError } from '../constants.ts'",
	"import { lockUser } from '../models/lockUser.ts'",
	"import { saveUser } from '../models/saveUser.ts'",
	"import { mayManageUser } from '../utils/index.ts'",
	"import type { User } from '../index.ts'",
	'',
	'export async function confirmEmail(caller: Caller, { db }: Services, id: string): Promise<User> {',
	'	if (!mayManageUser(caller, id)) {',
	"		throw commonError('FORBIDDEN')",
	'	}',
	'	return db.transaction(async tx => {',
	'		const user = await lockUser(tx, id)',
	'		if (user === null) {',
	"			throw userError('USER_NOT_FOUND')",
	'		}',
	"		const confirmed: User = { status: 'active', id, email: user.email }",
	'		await saveUser(tx, confirmed)',
	'		return confirmed',
	'	})',
	'}',
]

const CONFIRM_EMAIL_ROUTE = [
	"import { Hono } from 'hono'",
	"import { z } from 'zod'",
	'',
	"import { validate } from '@/lib/validation/index.ts'",
	"import type { AppEnv } from '@/types/appEnv.ts'",
	'',
	"import { confirmEmail } from '../../actions/confirmEmail.ts'",
	'',
	'const params = z.object({ id: z.uuid() })',
	'',
	"export const confirmEmailRoute = new Hono<AppEnv>().post('/:id/confirm', validate('param', params), async c => {",
	"	const { id } = c.req.valid('param')",
	"	return c.json(await confirmEmail(c.get('caller'), c.get('services'), id))",
	'})',
]

const CONFIRM_EMAIL_ROUTE_TEST = [
	"import { expect, it } from 'vitest'",
	'',
	"import { createTestApp } from '@/testing/createTestApp.ts'",
	"import { signIn } from '@/testing/signIn.ts'",
	'',
	"import { userTable } from '../../../models/userTable.ts'",
	'',
	"const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'",
	'',
	"it('answers with the confirmed user', async () => {",
	'	const { app, services } = await createTestApp()',
	"	await services.db.insert(userTable).values({ id: ID, email: 'ada@example.com', status: 'pendingConfirmation' })",
	"	const request = { method: 'POST', headers: await signIn(services, ID) }",
	"	const response = await app.request('/user/b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11/confirm', request)",
	"	expect(await response.json()).toEqual({ status: 'active', id: ID, email: 'ada@example.com' })",
	'})',
]

const CONFIRM_EMAIL_TEST = [
	"import { expect, it } from 'vitest'",
	'',
	"import { createTestServices } from '@/testing/createTestServices.ts'",
	'',
	"import { userTable } from '../../models/userTable.ts'",
	"import { confirmEmail } from '../confirmEmail.ts'",
	"import { getUser } from '../getUser.ts'",
	'',
	"const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'",
	"const CALLER = { kind: 'user', userId: ID } as const",
	'',
	'const waitingUser = async () => {',
	'	const services = await createTestServices()',
	"	await services.db.insert(userTable).values({ id: ID, email: 'ada@example.com', status: 'pendingConfirmation' })",
	'	return services',
	'}',
	'',
	"it('makes the user active', async () => {",
	'	const services = await waitingUser()',
	'	const confirmed = await confirmEmail(CALLER, services, ID)',
	"	expect(confirmed).toEqual({ status: 'active', id: ID, email: 'ada@example.com' })",
	'	expect(await getUser(CALLER, services, ID)).toEqual(confirmed)',
	'})',
	'',
	"it('reports a user that does not exist', async () => {",
	'	const attempt = confirmEmail(CALLER, await createTestServices(), ID)',
	"	await expect(attempt).rejects.toMatchObject({ code: 'USER_NOT_FOUND' })",
	'})',
]

const REFUSED_TEST = [
	'',
	"it('refuses to confirm somebody else, and changes nothing', async () => {",
	'	const services = await waitingUser()',
	"	const other = { kind: 'user', userId: 'c41d9a3e-7b2f-4e8a-b5c6-1a9e3d7f2b04' } as const",
	"	await expect(confirmEmail(other, services, ID)).rejects.toMatchObject({ code: 'FORBIDDEN' })",
	"	expect(await getUser(CALLER, services, ID)).toMatchObject({ status: 'pendingConfirmation' })",
	'})',
]
