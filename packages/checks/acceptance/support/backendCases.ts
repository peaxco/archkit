import { readsEnvironment, ruleSwitchedOff, SHARED, STRAY_TEST, UNUSED, USER, unused } from './sharedCases.ts'
import type { BrokenCase } from './sharedCases.ts'

export const BROKEN_BACKEND: readonly BrokenCase[] = [
	...SHARED,
	ruleSwitchedOff(['backend', 'database']),
	readsEnvironment('process.env', 'biome/style/noProcessEnv'),
	{ name: 'a test next to its source', files: STRAY_TEST, expected: ['structure/test-outside-tests-folder', UNUSED] },
	unused(
		'a route that catches an error itself',
		`${USER}/routes/readUser.ts`,
		'export const readUser = async (read: () => Promise<string>) => {\n\ttry {\n\t\treturn await read()\n\t} catch {\n\t\treturn null\n\t}\n}',
		'layers/route-try-catch',
		'structure/loose-unit-file',
	),
	unused(
		'a transaction in a model',
		`${USER}/models/moveUser.ts`,
		"import type { Db } from '@/db/db.ts'\n\nexport const moveUser = (db: Db) => db.transaction(async () => null)",
		'layers/transaction-outside-actions',
	),
	unused(
		'a transaction outside the domains',
		'src/lib/tx/inTransaction.ts',
		"import type { Db } from '@/db/db.ts'\n\nexport const inTransaction = (db: Db) => db.transaction(async () => null)",
		'layers/transaction-outside-actions',
	),
	unused(
		'a query without a model',
		`${USER}/routes/removeUser.ts`,
		"import type { Db } from '@/db/db.ts'\n\nexport const removeUser = (db: Db) => db.execute('delete from \"user\"')",
		'layers/query-outside-models',
		'structure/loose-unit-file',
	),
	unused(
		'a query through a connection with another name',
		'src/lib/purge/purge.ts',
		"import type { Db } from '@/db/db.ts'\n\nexport const purge = (connection: Db) => connection.execute('delete from \"user\"')",
		'layers/query-outside-models',
	),
	unused(
		'a query on a connection of its own',
		'src/lib/purge/purge.ts',
		"import { connect } from '@/db/connect.ts'\n\nexport const purge = (url: string) => connect(url).execute('delete from \"user\"')",
		'layers/query-outside-models',
	),
	unused(
		'the environment taken out of process',
		'src/lib/flags/readFlag.ts',
		"const { env } = process\n\nexport const readFlag = () => env['FLAG']",
		'layers/environment',
	),
	unused(
		'a part of the request that no schema reads',
		'src/lib/paging/readPage.ts',
		"import type { Context } from 'hono'\n\nexport const readPage = (c: Context) => Number(c.req.query('page'))",
		'layers/unchecked-value',
	),
	{
		name: 'SQL through the driver that src/db hands out',
		files: {
			'src/db/openRaw.ts':
				"import postgres from 'postgres'\n\nexport const openRaw = async (url: string) => postgres(url)\n",
			'src/lib/purge/purge.ts': [
				"import { openRaw } from '@/db/openRaw.ts'",
				'',
				'export const purge = async (url: string) => (await openRaw(url))`delete from "user"`',
				'',
			].join('\n'),
		},
		expected: ['fallow/unused-file', 'layers/query-outside-models'],
	},
	unused(
		'a cookie that no schema reads',
		'src/lib/theme/readTheme.ts',
		"import { getCookie } from 'hono/cookie'\nimport type { Context } from 'hono'\n\nexport const readTheme = (c: Context) => getCookie(c, 'theme')",
		'layers/unchecked-value',
	),
	unused(
		'a value of the address that no schema reads',
		'src/lib/paging/readPage.ts',
		"import type { Context } from 'hono'\n\nexport const readPage = (c: Context) => new URL(c.req.url).searchParams.get('page')",
		'layers/unchecked-value',
	),
	unused(
		'a part of the request put into a text',
		'src/lib/paging/readPage.ts',
		"import type { Context } from 'hono'\n\nexport const readPage = (c: Context) => '/pages/' + (c.req.query('page') ?? '')",
		'layers/unchecked-value',
	),
	unused(
		'a header that Hono itself does not read',
		'src/lib/tenant/readTenant.ts',
		"import type { Context } from 'hono'\n\nexport const readTenant = (c: Context) => c.req.raw.headers.get('X-Tenant')",
		'layers/unchecked-value',
	),
	unused(
		'a query in src/db',
		'src/db/purge.ts',
		"import type { Db } from './db.ts'\n\nexport const purge = (db: Db) => db.execute('delete from \"user\"')",
		'layers/query-outside-models',
	),
	unused(
		'a schema that depends on an action',
		`${USER}/schemas/nameSchema.ts`,
		"import { getUser } from '../actions/getUser.ts'\n\nexport const nameSchema = { getUser }",
		'layers/direction',
	),
	unused(
		'reaching into the inside of another domain',
		`${USER}/actions/readSessions.ts`,
		[
			"import { findSessions } from '@/domains/session/models/findSessions.ts'",
			'',
			'export const readSessions = () => ({ findSessions })',
		].join('\n'),
		'fallow/boundary-violation',
	),
]
