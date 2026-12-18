import { deepMerge, sharedTsconfig, toJsonText } from '../../src/lib/sharedConfigs.ts'

import { UNUSED, USER, unused } from './brokenCase.ts'
import type { BrokenCase } from './brokenCase.ts'

const TEXT = 'The key is missing, or the service does not know it.'

export const SHARED: readonly BrokenCase[] = [
	{
		name: 'a sentence that three files write out',
		files: Object.fromEntries(
			['one', 'two', 'three'].map(name => [
				`${USER}/utils/${name}.ts`,
				`export const ${name} = { ${name}Text: '${TEXT}' }\n`,
			]),
		),
		expected: ['structure/repeated-text', UNUSED],
	},
	{
		name: 'a line of CODEOWNERS that matches no file',
		files: { '.github/CODEOWNERS': '/src/gone.ts @team\n' },
		expected: ['setup/code-owners'],
	},
	unused(
		'a boolean field that can grow a third value',
		`${USER}/types/row.ts`,
		'export type Row = { readonly isHighlighted: boolean }',
		'biome/plugin',
	),
	unused(
		'a boolean in a schema that can grow a third value',
		`${USER}/schemas/rowSchema.ts`,
		"import { z } from 'zod'\n\nexport const rowSchema = z.object({ isHighlighted: z.boolean().default(false) })",
		'biome/plugin',
	),
	unused(
		'a boolean beside the reason for it',
		`${USER}/types/row.ts`,
		'export type Row = { readonly unavailable?: boolean; readonly unavailableReason?: string }',
		'biome/plugin',
	),
	unused(
		'reaching past the index.ts of a folder',
		`${USER}/schemas/end.ts`,
		"import { notReachable } from '@/utils/notReachable.ts'\n\nexport const end = { notReachable }",
		'layers/folder-internals',
	),
	{
		name: 'a folder of helpers without an index.ts',
		files: { 'src/lib/clock/now.ts': 'export const now = () => new Date()\n' },
		expected: ['structure/missing-folder-index', UNUSED],
	},
	{
		name: 'constants in a file and in a folder',
		files: { [`${USER}/constants/limits.ts`]: 'export const LIMITS = { name: 40 }\n' },
		expected: ['structure/constants-place', UNUSED],
	},
	unused(
		'a schema copied from another domain',
		'src/domains/report/schemas/userSchema.ts',
		"import { z } from 'zod'\n\nexport const userSchema = z.object({ id: z.uuid() })",
		'structure/copied-schema',
	),
	{
		name: 'the same function in two files',
		files: Object.fromEntries(
			['first', 'second'].map(name => [
				`${USER}/utils/${name}.ts`,
				`const clean = (text: string) => text.replace(/[.*+?^()|]/g, '-').toLowerCase()\n\nexport const ${name} = (text: string) => \`${name} \${clean(text)}\`\n`,
			]),
		),
		expected: ['structure/repeated-code', UNUSED],
	},
	{
		name: 'a topic spread over many small files',
		files: Object.fromEntries(
			['one', 'two', 'three', 'four', 'five', 'six'].map((name, index) => [
				`${USER}/utils/${name}.ts`,
				`export const ${name} = (total: number) => total + ${index}\n`,
			]),
		),
		expected: ['structure/many-small-files', UNUSED],
	},
	unused(
		'a boolean that may be missing',
		`${USER}/types/row.ts`,
		'export type Row = { readonly native?: boolean }',
		'biome/plugin',
	),
	{
		name: 'a package whose type files do not find each other',
		files: {
			'node_modules/broken-types/package.json':
				'{ "name": "broken-types", "type": "module", "types": "index.d.ts" }',
			'node_modules/broken-types/index.d.ts': "export { read } from './missing.js'\n",
			'node_modules/broken-types/index.js': 'export const read = () => 1\n',
			[`${USER}/utils/count.ts`]:
				"import { read } from 'broken-types'\n\nexport const count = (): number => read()\n",
		},
		expected: [
			'layers/untyped-package',
			'biome/correctness/noUndeclaredDependencies',
			'fallow/unlisted-dep',
			UNUSED,
		],
	},
	{
		name: 'a field that only tests read',
		files: {
			'src/domains/report/constants.ts':
				"export const REPORTS = { daily: { title: 'Daily', hint: 'Each day' } }\n",
			'src/domains/report/schemas/title.ts':
				"import { REPORTS } from '../constants.ts'\n\nexport const title = REPORTS.daily.title\n",
			'src/domains/report/__tests__/reports.test.ts':
				"import { expect, it } from 'vitest'\n\nimport { REPORTS } from '../constants.ts'\n\nit('has a hint', () => {\n\texpect(REPORTS.daily.hint).toBe('Each day')\n})\n",
		},
		expected: ['layers/only-tests-read-it', UNUSED],
	},
	{
		name: 'code that only its test uses',
		files: {
			[`${USER}/utils/half.ts`]: 'export const half = (total: number) => total / 2\n',
			[`${USER}/utils/__tests__/half.test.ts`]:
				"import { expect, it } from 'vitest'\n\nimport { half } from '../half.ts'\n\nit('halves', () => {\n\texpect(half(4)).toBe(2)\n})\n",
		},
		expected: ['layers/only-tests-use-it'],
	},
	unused(
		'a switch that silently ignores a new status',
		`${USER}/utils/label.ts`,
		[
			"export function label(status: 'on' | 'off'): string {",
			'	switch (status) {',
			"		case 'on':",
			"			return 'On'",
			'		default:',
			"			return 'Off'",
			'	}',
			'}',
		].join('\n'),
		'biome/plugin',
	),
	unused(
		'a type assertion',
		`${USER}/utils/read.ts`,
		'export const read = (value: unknown) => value as string',
		'biome/nursery/noUnsafeTypeAssertion',
	),
	unused(
		'any',
		`${USER}/utils/read.ts`,
		'export const read = (value: any): unknown => value',
		'biome/suspicious/noExplicitAny',
	),
	unused(
		'an enum',
		`${USER}/types/color.ts`,
		"export enum Color {\n	Red = 'red',\n}",
		'biome/style/noEnum',
		'types/TS1294',
	),
	unused(
		'a suppression without a reason',
		`${USER}/utils/read.ts`,
		'// biome-ignore lint/suspicious/noExplicitAny:\nexport const read = (value: any): unknown => value',
		'biome/suspicious/noExplicitAny',
		'biome/suppressions/parse',
	),
	unused(
		'console',
		`${USER}/utils/say.ts`,
		"export const say = () => console.log('hi')",
		'biome/suspicious/noConsole',
	),
	unused(
		'a file that is too long',
		`${USER}/schemas/numbers.ts`,
		['export const NUMBERS = {', ...Array.from({ length: 301 }, (_, index) => `\tn${index}: ${index},`), '}'].join(
			'\n',
		),
		'biome/style/noExcessiveLinesPerFile',
	),
	unused(
		'a domain nobody declared as a dependency',
		'src/domains/report/schemas/count.ts',
		"import type { User } from '@/domains/user/index.ts'\n\nexport const count = (users: readonly User[]) => users.length",
		'fallow/boundary-violation',
	),
	unused(
		'a file that only passes a value on',
		`${USER}/utils/notReachable.ts`,
		"export { notReachable } from '@/utils/index.ts'",
		'structure/export-from-elsewhere',
	),
	{
		name: 'code in the types-only index.ts',
		files: { 'src/domains/report/index.ts': 'export const LIMIT = 10\n' },
		expected: ['layers/index-is-types-only', UNUSED],
	},
	{
		name: 'a part of strict switched off',
		files: {
			'tsconfig.json': toJsonText(
				deepMerge(sharedTsconfig('configs/tsconfig.react.json'), {
					compilerOptions: { paths: { '@/*': ['./src/*'] }, noImplicitAny: false },
					include: ['src', 'scripts', '*.config.ts'],
				}),
			),
		},
		expected: ['setup/typescript'],
	},
	unused(
		'a file that switches its type check off',
		`${USER}/schemas/limit.ts`,
		"// @ts-nocheck\nexport const LIMIT: number = 'ten'",
		'setup/typescript',
	),
	unused(
		'a type error hidden without a reason',
		`${USER}/schemas/limit.ts`,
		"// @ts-expect-error\nexport const LIMIT: number = 'ten'",
		'setup/typescript',
	),
	unused(
		'JSON that nothing checks',
		`${USER}/utils/read.ts`,
		'export const read = (text: string): string[] => JSON.parse(text)',
		'layers/unchecked-value',
	),
	unused(
		'a file type that our checks do not read',
		`${USER}/schemas/limit.mts`,
		'export const LIMIT = 10',
		'structure/file-type',
	),
	{
		name: 'a folder that tools skip',
		files: { 'src/lib/dist/limit.ts': 'export const LIMIT = 10\n' },
		expected: ['structure/skipped-folder'],
	},
	{
		name: 'a commit hook that ignores failures',
		files: { '.husky/pre-commit': 'yarn archkit verify --fast || true\n' },
		expected: ['setup/gate-missing'],
	},
	unused(
		'a folder that is not part of the structure',
		`${USER}/helpers/trim.ts`,
		'export const trim = (text: string) => text.trim()',
		'structure/unknown-domain-folder',
	),
	unused(
		'an import() whose path is built while the code runs',
		`${USER}/utils/load.ts`,
		// Split, so that no linter takes it for a template that lost its backquotes.
		['export const load = (name: string) => import(`./$', '{name}.ts`)'].join(''),
		'layers/dynamic-import-path',
	),
	{
		name: 'tests that no bug can make fail',
		files: {
			[`${USER}/schemas/__tests__/nothing.test.ts`]: [
				"import { expect, it, vi } from 'vitest'",
				'',
				"import { userSchema } from '../userSchema.ts'",
				'',
				"vi.mock(import('../userSchema.ts'))",
				'',
				"it('reads a user', () => {",
				'	userSchema.safeParse(null)',
				'	expect(true).toBe(true)',
				'})',
				'',
				"it.skipIf(true)('refuses a text', () => {",
				"	expect(userSchema.safeParse('a').success).toBe(false)",
				'})',
				'',
			].join('\n'),
		},
		expected: ['structure/always-skipped', 'structure/checks-a-constant', 'structure/fakes-own-code'],
	},
]
